-- v0.5: importação de extratos (CSV/OFX) com revisão, idempotência e desfazer.

alter table public.transactions
  add column import_batch_id uuid,
  add column import_key text;

-- Idempotência: a mesma linha de extrato não entra duas vezes na mesma conta/cartão (enquanto não estiver excluída).
create unique index transactions_import_key_uq
  on public.transactions ((coalesce(account_id, card_id)), import_key)
  where import_key is not null and deleted_at is null;

create table public.import_batches (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  owner_id      uuid not null references auth.users(id),
  source        text not null check (source in ('csv','ofx')),
  file_name     text not null check (char_length(file_name) <= 200),
  file_sha256   text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  account_id    uuid,
  card_id       uuid,
  total_rows    int not null check (total_rows >= 0),
  imported      int not null check (imported >= 0),
  duplicates    int not null check (duplicates >= 0),
  created_at    timestamptz not null default now(),
  undone_at     timestamptz,
  check ((account_id is null) <> (card_id is null)),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id)
);
create index import_batches_owner_idx on public.import_batches(owner_id, created_at desc);
alter table public.transactions add constraint transactions_import_batch_fk foreign key (import_batch_id) references public.import_batches(id);

alter table public.import_batches enable row level security;
alter table public.import_batches force row level security;
-- Histórico de importação é pessoal: nem o titular do núcleo lê o do parceiro.
create policy import_batches_select on public.import_batches for select to authenticated using (owner_id = auth.uid());
revoke all on public.import_batches from public, anon, authenticated;
grant select on public.import_batches to authenticated;

-- Importa em uma única transação. Linhas cuja chave já existe são ignoradas (contadas em `duplicates`).
-- p: { household_id, source, file_name, file_sha256, account_id | card_id, scope, privacy, split_bps,
--      items: [{ kind, amount, occurred_on, description, category_id, key }] }
create function public.import_transactions(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  hid uuid := (p->>'household_id')::uuid; sc text := p->>'scope'; pv text := coalesce(p->>'privacy','detail');
  has_acc boolean := nullif(p->>'account_id','') is not null; has_card boolean := nullif(p->>'card_id','') is not null;
  acc public.accounts; crd public.credit_cards; src_acc uuid; src_card uuid; payer uuid;
  it jsonb; n_items int; batch uuid := gen_random_uuid(); n_imp int := 0; n_dup int := 0; tid uuid;
  k text; v int; total int; n int;
begin
  if not public.is_member(hid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if has_acc = has_card then raise exception 'informe uma conta ou um cartão'; end if;
  if sc not in ('personal','family') then raise exception 'escopo inválido'; end if;
  if sc = 'family' then pv := 'detail'; end if;
  if pv not in ('detail','totals_only','hidden') then raise exception 'privacidade inválida'; end if;
  if jsonb_typeof(p->'items') <> 'array' then raise exception 'itens inválidos'; end if;
  n_items := jsonb_array_length(p->'items');
  if n_items = 0 or n_items > 1000 then raise exception 'envie de 1 a 1000 linhas'; end if;
  if p->>'source' not in ('csv','ofx') then raise exception 'origem inválida'; end if;

  if has_acc then
    select * into acc from public.accounts where id = (p->>'account_id')::uuid and household_id = hid and archived_at is null;
    if not found or acc.owner_id <> auth.uid() then raise exception 'use uma conta sua' using errcode = '42501'; end if;
    payer := acc.owner_id; src_acc := acc.id;
  else
    select * into crd from public.credit_cards where id = (p->>'card_id')::uuid and household_id = hid and archived_at is null;
    if not found or crd.owner_id <> auth.uid() then raise exception 'use um cartão seu' using errcode = '42501'; end if;
    payer := crd.owner_id; src_card := crd.id;
  end if;
  if sc = 'family' and (p->'split_bps' is null or jsonb_typeof(p->'split_bps') <> 'object') then raise exception 'divisão obrigatória'; end if;

  insert into public.import_batches(id, household_id, owner_id, source, file_name, file_sha256, account_id, card_id, total_rows, imported, duplicates)
  values (batch, hid, auth.uid(), p->>'source', left(coalesce(p->>'file_name','arquivo'), 200), p->>'file_sha256', src_acc, src_card, n_items, 0, 0);

  for it in select * from jsonb_array_elements(p->'items') loop
    if it->>'kind' not in ('expense','income') then raise exception 'tipo inválido'; end if;
    if src_card is not null and it->>'kind' <> 'expense' then raise exception 'cartão só aceita despesas'; end if;
    if coalesce(nullif(it->>'key',''),'') = '' or char_length(it->>'key') > 300 then raise exception 'chave inválida'; end if;
    insert into public.transactions(household_id, kind, amount, occurred_on, description, category_id, purchased_by, paid_by,
                                    beneficiary, scope, account_id, card_id, privacy, created_by, origin, import_batch_id, import_key)
    values (hid, it->>'kind', (it->>'amount')::bigint, (it->>'occurred_on')::date, btrim(it->>'description'),
            nullif(it->>'category_id','')::uuid, auth.uid(), payer, case when sc = 'personal' then auth.uid() end, sc,
            src_acc, src_card, pv, auth.uid(), 'import', batch, it->>'key')
    on conflict ((coalesce(account_id, card_id)), import_key) where import_key is not null and deleted_at is null do nothing
    returning id into tid;
    if tid is null then n_dup := n_dup + 1; continue; end if;
    n_imp := n_imp + 1;
    if sc = 'family' then
      total := 0; n := 0;
      for k, v in select key, value::int from jsonb_each_text(p->'split_bps') loop
        if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = k::uuid and m.status = 'active') then
          raise exception 'membro inválido na divisão';
        end if;
        insert into public.transaction_splits(transaction_id, member_id, share_bps) values (tid, k::uuid, v);
        total := total + v; n := n + 1;
      end loop;
      if total <> 10000 or n = 0 then raise exception 'a divisão deve somar 100%%'; end if;
    end if;
    tid := null;
  end loop;

  if n_imp = 0 then
    delete from public.import_batches where id = batch;  -- nada entrou: não deixa lote vazio
    return jsonb_build_object('batch_id', null, 'imported', 0, 'duplicates', n_dup);
  end if;
  update public.import_batches set imported = n_imp, duplicates = n_dup where id = batch;
  return jsonb_build_object('batch_id', batch, 'imported', n_imp, 'duplicates', n_dup);
end $$;

-- Desfaz o lote inteiro (exclusão lógica; as linhas podem ser importadas de novo depois).
create function public.undo_import(p_batch uuid) returns int
language plpgsql security definer set search_path = public as $$
declare b public.import_batches; n int;
begin
  select * into b from public.import_batches where id = p_batch and owner_id = auth.uid() and undone_at is null;
  if not found then raise exception 'lote não encontrado' using errcode = '42501'; end if;
  update public.transactions set deleted_at = now() where import_batch_id = b.id and deleted_at is null;
  get diagnostics n = row_count;
  update public.import_batches set undone_at = now() where id = b.id;
  return n;
end $$;

revoke all on function public.import_transactions(jsonb), public.undo_import(uuid) from public, anon;
grant execute on function public.import_transactions(jsonb), public.undo_import(uuid) to authenticated;
