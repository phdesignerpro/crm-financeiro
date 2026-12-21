-- v0.7: leitura de notas fiscais por foto (IA) com controle de custo e conciliação.

-- Controle de uso de IA: cada chamada reserva uma vaga ANTES de chamar o provedor; falhas são devolvidas.
create table public.ai_usage (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  user_id       uuid not null references auth.users(id),
  feature       text not null check (feature in ('receipt')),
  model         text not null check (char_length(model) between 1 and 80),
  status        text not null default 'reserved' check (status in ('reserved','ok','failed')),
  input_tokens  int check (input_tokens >= 0),
  output_tokens int check (output_tokens >= 0),
  created_at    timestamptz not null default now(),
  foreign key (household_id, user_id) references public.household_members(household_id, user_id)
);
create index ai_usage_user_month_idx on public.ai_usage(user_id, feature, created_at desc);
alter table public.ai_usage enable row level security;
alter table public.ai_usage force row level security;
create policy ai_usage_select on public.ai_usage for select to authenticated using (user_id = auth.uid());
revoke all on public.ai_usage from public, anon, authenticated;
grant select on public.ai_usage to authenticated;

-- Notas lidas. Privadas do dono: nem o titular do núcleo as vê. A imagem NÃO é guardada.
create table public.receipts (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  owner_id       uuid not null references auth.users(id),
  image_sha256   text not null check (image_sha256 ~ '^[0-9a-f]{64}$'),
  merchant       text not null check (char_length(btrim(merchant)) between 1 and 120),
  purchased_on   date not null,
  total_amount   bigint not null check (total_amount > 0),
  items          jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 200),
  model          text not null check (char_length(model) <= 80),
  transaction_id uuid not null references public.transactions(id),
  created_at     timestamptz not null default now(),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id)
);
-- A mesma foto não vira duas notas, e um lançamento tem no máximo uma nota.
create unique index receipts_owner_sha_uq on public.receipts(owner_id, image_sha256);
create unique index receipts_transaction_uq on public.receipts(transaction_id);
alter table public.receipts enable row level security;
alter table public.receipts force row level security;
create policy receipts_select on public.receipts for select to authenticated using (owner_id = auth.uid());
revoke all on public.receipts from public, anon, authenticated;
grant select on public.receipts to authenticated;

-- Reserva uma leitura do mês (fuso de São Paulo). Atômica por usuário. `p_limit` é teto do app, nunca acima de 1000.
create function public.reserve_ai_call(p_household uuid, p_feature text, p_model text, p_limit int) returns uuid
language plpgsql security definer set search_path = public as $$
declare used int; rid uuid; month_start timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then raise exception 'limite inválido'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || p_feature));
  select count(*) into used from public.ai_usage where user_id = auth.uid() and feature = p_feature and status <> 'failed' and created_at >= month_start;
  if used >= p_limit then raise exception 'limite mensal de leituras atingido' using errcode = 'P0001'; end if;
  insert into public.ai_usage(household_id, user_id, feature, model) values (p_household, auth.uid(), p_feature, p_model) returning id into rid;
  return rid;
end $$;

create function public.finish_ai_call(p_id uuid, p_ok boolean, p_in int, p_out int) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ai_usage set status = case when p_ok then 'ok' else 'failed' end, input_tokens = greatest(coalesce(p_in,0),0), output_tokens = greatest(coalesce(p_out,0),0)
   where id = p_id and user_id = auth.uid() and status = 'reserved';
  if not found then raise exception 'reserva não encontrada' using errcode = '42501'; end if;
end $$;

-- Grava a nota e a liga a um lançamento: vincula a um existente (mode 'link') ou cria um novo (mode 'create'), tudo atomicamente.
-- p: { household_id, image_sha256, merchant, purchased_on, total, items, model, mode, transaction_id, category_id, transaction }
create function public.save_receipt(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  hid uuid := (p->>'household_id')::uuid; mode text := p->>'mode'; tid uuid; tx public.transactions; rid uuid;
  total bigint := (p->>'total')::bigint; items jsonb := coalesce(p->'items', '[]'::jsonb);
begin
  if not public.is_member(hid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if total is null or total <= 0 then raise exception 'total inválido'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then raise exception 'itens inválidos'; end if;
  if exists (select 1 from public.receipts where owner_id = auth.uid() and image_sha256 = p->>'image_sha256') then raise exception 'nota já registrada'; end if;

  if mode = 'link' then
    select * into tx from public.transactions
     where id = (p->>'transaction_id')::uuid and household_id = hid and deleted_at is null and kind = 'expense'
       and (created_by = auth.uid() or paid_by = auth.uid());
    if not found then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
    if exists (select 1 from public.receipts where transaction_id = tx.id) then raise exception 'lançamento já tem nota'; end if;
    tid := tx.id;
    if tx.category_id is null and nullif(p->>'category_id','') is not null then
      update public.transactions set category_id = (p->>'category_id')::uuid where id = tid;
    end if;
  elsif mode = 'create' then
    if p->'transaction' is null or (p->'transaction'->>'kind') <> 'expense' or (p->'transaction'->>'household_id')::uuid <> hid
       or (p->'transaction'->>'amount')::bigint <> total then raise exception 'lançamento inválido'; end if;
    tid := public.create_transaction(p->'transaction');
    update public.transactions set origin = 'receipt' where id = tid;
  else
    raise exception 'modo inválido';
  end if;

  insert into public.receipts(household_id, owner_id, image_sha256, merchant, purchased_on, total_amount, items, model, transaction_id)
  values (hid, auth.uid(), p->>'image_sha256', btrim(p->>'merchant'), (p->>'purchased_on')::date, total, items, left(coalesce(p->>'model','?'), 80), tid)
  returning id into rid;
  return jsonb_build_object('receipt_id', rid, 'transaction_id', tid);
end $$;

-- Remove só a nota (os dados lidos); o lançamento continua.
create function public.delete_receipt(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.receipts where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'nota não encontrada' using errcode = '42501'; end if;
end $$;

revoke all on function public.reserve_ai_call(uuid, text, text, int), public.finish_ai_call(uuid, boolean, int, int),
  public.save_receipt(jsonb), public.delete_receipt(uuid) from public, anon;
grant execute on function public.reserve_ai_call(uuid, text, text, int), public.finish_ai_call(uuid, boolean, int, int),
  public.save_receipt(jsonb), public.delete_receipt(uuid) to authenticated;
