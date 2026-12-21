-- PH Family Finance v0.2 — Contas, categorias, lançamentos, divisão, privacidade por gasto, transferências.

-- ───────────── Auditoria com visibilidade por dono (histórico de gasto pessoal é privado) ─────────────
alter table public.audit_log add column visible_to uuid;
drop policy audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (household_id is not null and public.is_member(household_id)
         and (visible_to is null or visible_to = auth.uid())
         and (actor_id = auth.uid() or visible_to = auth.uid() or public.is_owner(household_id)));

-- tg_argv[0] = coluna que identifica o dono. Linhas de escopo "family" ficam visíveis ao núcleo.
create function public.audit_private() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb; o jsonb;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  insert into public.audit_log(household_id, actor_id, entity, entity_id, action, before, after, visible_to)
  values ((r->>'household_id')::uuid, auth.uid(), tg_table_name, r->>'id', lower(tg_op), o,
          case when tg_op = 'DELETE' then null else r end,
          case when r->>'scope' = 'family' then null else (r->>tg_argv[0])::uuid end);
  return null;
end $$;

-- ───────────── Nível de compartilhamento ─────────────
-- transactions: padrão "totals" (o outro vê o gasto pessoal mascarado). balances: padrão "none".
create function public.grant_level(p_household uuid, p_grantor uuid, p_grantee uuid, p_scope text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select g.level from public.sharing_grants g
      where g.household_id = p_household and g.grantor_id = p_grantor and g.grantee_id = p_grantee
        and g.scope = p_scope and g.revoked_at is null),
    case when p_scope = 'transactions' then 'totals' else 'none' end);
$$;

-- ───────────── Tabelas ─────────────
create table public.accounts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households(id) on delete cascade,
  owner_id        uuid not null,
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  kind            text not null check (kind in ('checking','digital','wallet')),
  opening_balance bigint not null default 0,
  opening_date    date not null default current_date,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, household_id),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id)
);

create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  parent_id    uuid references public.categories(id) on delete restrict,
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  kind         text not null check (kind in ('expense','income')),
  is_system    boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (id, household_id)
);
create unique index categories_unique_name on public.categories
  (household_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name), kind);

create table public.transactions (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  kind          text not null check (kind in ('expense','income')),
  amount        bigint not null check (amount > 0),
  occurred_on   date not null,
  description   text not null check (char_length(btrim(description)) between 1 and 120),
  category_id   uuid,
  purchased_by  uuid not null,
  paid_by       uuid not null,
  beneficiary   uuid,
  scope         text not null check (scope in ('personal','family')),
  account_id    uuid not null,
  privacy       text not null default 'detail' check (privacy in ('detail','totals_only','hidden')),
  origin        text not null default 'manual' check (origin in ('manual','import','receipt','whatsapp','open_finance','recurrence')),
  created_by    uuid not null references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  check ((scope = 'personal' and beneficiary is not null) or (scope = 'family' and beneficiary is null and privacy = 'detail')),
  foreign key (household_id, purchased_by) references public.household_members(household_id, user_id),
  foreign key (household_id, paid_by)      references public.household_members(household_id, user_id),
  foreign key (household_id, beneficiary)  references public.household_members(household_id, user_id),
  foreign key (account_id, household_id)   references public.accounts(id, household_id),
  foreign key (category_id, household_id)  references public.categories(id, household_id)
);
create index transactions_household_date_idx on public.transactions(household_id, occurred_on desc) where deleted_at is null;
create index transactions_account_idx on public.transactions(account_id) where deleted_at is null;

create table public.transaction_splits (
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  member_id      uuid not null,
  share_bps      integer not null check (share_bps between 0 and 10000),
  primary key (transaction_id, member_id)
);

create table public.transfers (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.households(id) on delete cascade,
  kind            text not null check (kind in ('own','reimbursement','settlement')),
  amount          bigint not null check (amount > 0),
  occurred_on     date not null,
  from_account_id uuid not null,
  from_member     uuid not null,
  to_account_id   uuid,
  to_member       uuid not null,
  note            text check (char_length(note) <= 120),
  created_by      uuid not null references auth.users(id),
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  check (to_account_id is null or to_account_id <> from_account_id),
  check ((kind = 'own' and from_member = to_member and to_account_id is not null) or (kind <> 'own' and from_member <> to_member)),
  foreign key (from_account_id, household_id) references public.accounts(id, household_id),
  foreign key (to_account_id, household_id)   references public.accounts(id, household_id),
  foreign key (household_id, from_member) references public.household_members(household_id, user_id),
  foreign key (household_id, to_member)   references public.household_members(household_id, user_id)
);

create trigger accounts_touch     before update on public.accounts     for each row execute function public.touch_updated_at();
create trigger transactions_touch before update on public.transactions for each row execute function public.touch_updated_at();
create trigger categories_audit   after insert or update or delete on public.categories   for each row execute function public.audit_row();
create trigger accounts_audit     after insert or update or delete on public.accounts     for each row execute function public.audit_private('owner_id');
create trigger transactions_audit after insert or update or delete on public.transactions for each row execute function public.audit_private('beneficiary');
create trigger transfers_audit    after insert or update or delete on public.transfers    for each row execute function public.audit_private('from_member');

-- ───────────── Categorias padrão ─────────────
create function public.seed_default_categories(p_household uuid) returns void
language plpgsql security definer set search_path = public as $$
declare spec jsonb; k text; kid uuid; sub text;
begin
  spec := '{
   "expense": {"Moradia":["Aluguel","Condomínio","Energia","Água","Internet","Manutenção"],
     "Mercado":[],"Restaurantes":[],"Transporte":["Combustível","Aplicativos","IPVA e seguro"],
     "Saúde":["Plano","Farmácia","Consultas"],"Educação":[],"Lazer":[],"Assinaturas":[],
     "Cuidados pessoais":[],"Presentes":[],"Casa":[],"Viagens":[],"Outros":[]},
   "income": {"Salário":[],"Freelance":[],"Rendimentos":[],"Outras receitas":[]}}'::jsonb;
  for k in select jsonb_object_keys(spec) loop
    for sub in select jsonb_object_keys(spec->k) loop
      insert into public.categories(household_id, name, kind, is_system) values (p_household, sub, k, true) returning id into kid;
      insert into public.categories(household_id, parent_id, name, kind, is_system)
        select p_household, kid, c, k, true from jsonb_array_elements_text(spec->k->sub) c;
    end loop;
  end loop;
end $$;

create or replace function public.create_household(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado' using errcode = '28000'; end if;
  insert into public.households(name, created_by) values (btrim(p_name), auth.uid()) returning id into hid;
  insert into public.household_members(household_id, user_id, role) values (hid, auth.uid(), 'owner');
  perform public.seed_default_categories(hid);
  return hid;
end $$;

do $$ declare h record; begin
  for h in select id from public.households where not exists (select 1 from public.categories c where c.household_id = households.id) loop
    perform public.seed_default_categories(h.id);
  end loop;
end $$;

-- ───────────── RPCs de escrita ─────────────
create function public.create_account(p_household uuid, p_name text, p_kind text, p_opening bigint, p_opening_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  insert into public.accounts(household_id, owner_id, name, kind, opening_balance, opening_date)
  values (p_household, auth.uid(), btrim(p_name), p_kind, coalesce(p_opening, 0), coalesce(p_opening_date, current_date))
  returning id into aid;
  return aid;
end $$;

-- p: {household_id, kind, amount, occurred_on, description, category_id, account_id, purchased_by, scope, privacy, split_bps:{member:bps}}
create function public.create_transaction(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare hid uuid := (p->>'household_id')::uuid; acc public.accounts; tid uuid;
        sc text := p->>'scope'; pv text := coalesce(p->>'privacy', 'detail'); k text; v int; total int := 0; n int := 0;
begin
  if not public.is_member(hid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  select * into acc from public.accounts where id = (p->>'account_id')::uuid and household_id = hid and archived_at is null;
  if not found or acc.owner_id <> auth.uid() then raise exception 'use uma conta sua' using errcode = '42501'; end if;
  if sc not in ('personal','family') then raise exception 'escopo inválido'; end if;
  if sc = 'family' then pv := 'detail'; end if;

  insert into public.transactions(household_id, kind, amount, occurred_on, description, category_id, purchased_by, paid_by,
                                  beneficiary, scope, account_id, privacy, created_by)
  values (hid, p->>'kind', (p->>'amount')::bigint, (p->>'occurred_on')::date, btrim(p->>'description'),
          nullif(p->>'category_id','')::uuid, coalesce(nullif(p->>'purchased_by','')::uuid, auth.uid()), acc.owner_id,
          case when sc = 'personal' then auth.uid() end, sc, acc.id, pv, auth.uid())
  returning id into tid;

  if sc = 'family' then
    if p->'split_bps' is null or jsonb_typeof(p->'split_bps') <> 'object' then raise exception 'divisão obrigatória'; end if;
    for k, v in select key, value::int from jsonb_each_text(p->'split_bps') loop
      if not exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = k::uuid and m.status = 'active') then
        raise exception 'membro inválido na divisão';
      end if;
      insert into public.transaction_splits(transaction_id, member_id, share_bps) values (tid, k::uuid, v);
      total := total + v; n := n + 1;
    end loop;
    if total <> 10000 or n = 0 then raise exception 'a divisão deve somar 100%%'; end if;
  end if;
  return tid;
end $$;

create function public.set_transaction_privacy(p_id uuid, p_privacy text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.transactions set privacy = p_privacy
   where id = p_id and scope = 'personal' and beneficiary = auth.uid() and deleted_at is null;
  if not found then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
end $$;

create function public.delete_transaction(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.transactions set deleted_at = now()
   where id = p_id and deleted_at is null and (created_by = auth.uid() or beneficiary = auth.uid()) and public.is_member(household_id);
  if not found then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
end $$;

-- Transferência entre contas próprias (kind own) ou reembolso/acerto para o outro membro.
create function public.create_transfer(p_household uuid, p_kind text, p_amount bigint, p_date date, p_from uuid, p_to_account uuid, p_to_member uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fa public.accounts; ta public.accounts; tid uuid; tm uuid;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  select * into fa from public.accounts where id = p_from and household_id = p_household and owner_id = auth.uid();
  if not found then raise exception 'conta de origem deve ser sua' using errcode = '42501'; end if;
  if p_to_account is not null then
    select * into ta from public.accounts where id = p_to_account and household_id = p_household
      and (owner_id = auth.uid() or public.grant_level(p_household, owner_id, auth.uid(), 'balances') in ('totals','detail'));
    if not found then raise exception 'conta de destino inválida' using errcode = '42501'; end if;
  end if;
  tm := case when p_kind = 'own' then auth.uid() else coalesce(ta.owner_id, p_to_member) end;
  insert into public.transfers(household_id, kind, amount, occurred_on, from_account_id, from_member, to_account_id, to_member, note, created_by)
  values (p_household, p_kind, p_amount, p_date, fa.id, auth.uid(), p_to_account, tm, nullif(btrim(p_note), ''), auth.uid())
  returning id into tid;
  return tid;
end $$;

create function public.set_sharing(p_household uuid, p_grantee uuid, p_scope text, p_level text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_member(p_household) and exists (select 1 from public.household_members m where m.household_id = p_household and m.user_id = p_grantee and m.status = 'active')) then
    raise exception 'acesso negado' using errcode = '42501';
  end if;
  insert into public.sharing_grants(household_id, grantor_id, grantee_id, scope, level)
  values (p_household, auth.uid(), p_grantee, p_scope, p_level)
  on conflict (household_id, grantor_id, grantee_id, scope) do update set level = excluded.level, revoked_at = null;
end $$;

-- ───────────── Leituras seguras ─────────────
-- Devolve o que o chamador pode ver, já mascarado. Linhas "hidden" de terceiros nunca saem daqui.
create function public.visible_transactions(p_household uuid, p_from date, p_to date)
returns table(id uuid, kind text, amount bigint, occurred_on date, description text, category_id uuid,
              purchased_by uuid, paid_by uuid, beneficiary uuid, scope text, account_id uuid, privacy text, masked boolean, shares jsonb)
language sql stable security definer set search_path = public as $$
  select x.id, x.kind, x.amount, x.occurred_on,
         case when x.mk then null else x.description end,
         case when x.mk then null else x.category_id end,
         case when x.mk then null else x.purchased_by end,
         x.paid_by, x.beneficiary, x.scope,
         case when x.mk then null else x.account_id end,
         x.privacy, x.mk,
         (select coalesce(jsonb_object_agg(s.member_id, s.share_bps), '{}'::jsonb) from public.transaction_splits s where s.transaction_id = x.id)
  from (
    select t.*, (t.scope = 'personal' and t.beneficiary <> auth.uid()
                 and (t.privacy = 'totals_only' or public.grant_level(t.household_id, t.beneficiary, auth.uid(), 'transactions') <> 'detail')) as mk
    from public.transactions t
    where t.household_id = p_household and public.is_member(p_household) and t.deleted_at is null
      and t.occurred_on between p_from and p_to
      and not (t.scope = 'personal' and t.beneficiary <> auth.uid() and t.privacy = 'hidden')
  ) x
  order by x.occurred_on desc, x.created_at desc;
$$;

create function public.account_balances(p_household uuid) returns table(account_id uuid, balance bigint)
language sql stable security definer set search_path = public as $$
  select a.id,
    a.opening_balance
    + coalesce((select sum(case t.kind when 'income' then t.amount else -t.amount end) from public.transactions t
                 where t.account_id = a.id and t.deleted_at is null and t.occurred_on >= a.opening_date
                   and t.occurred_on <= (now() at time zone 'America/Sao_Paulo')::date), 0)
    + coalesce((select sum(f.amount) from public.transfers f where f.to_account_id = a.id and f.deleted_at is null and f.occurred_on >= a.opening_date), 0)
    - coalesce((select sum(f.amount) from public.transfers f where f.from_account_id = a.id and f.deleted_at is null and f.occurred_on >= a.opening_date), 0)
  from public.accounts a
  where a.household_id = p_household and public.is_member(p_household) and a.archived_at is null
    and (a.owner_id = auth.uid() or public.grant_level(p_household, a.owner_id, auth.uid(), 'balances') in ('totals','detail'));
$$;

-- ───────────── RLS e privilégios ─────────────
alter table public.accounts           enable row level security;  alter table public.accounts           force row level security;
alter table public.categories         enable row level security;  alter table public.categories         force row level security;
alter table public.transactions       enable row level security;  alter table public.transactions       force row level security;
alter table public.transaction_splits enable row level security;  alter table public.transaction_splits force row level security;
alter table public.transfers          enable row level security;  alter table public.transfers          force row level security;

create policy accounts_select on public.accounts for select to authenticated
  using (public.is_member(household_id) and (owner_id = auth.uid()
         or public.grant_level(household_id, owner_id, auth.uid(), 'balances') in ('totals','detail')));
create policy categories_select on public.categories for select to authenticated using (public.is_member(household_id));
create policy categories_insert on public.categories for insert to authenticated with check (public.is_member(household_id) and not is_system);
create policy categories_update on public.categories for update to authenticated using (public.is_member(household_id) and not is_system) with check (not is_system);
-- leitura direta: só o próprio dono (pessoal) e lançamentos da família. Terceiros usam visible_transactions().
create policy transactions_select on public.transactions for select to authenticated
  using (deleted_at is null and public.is_member(household_id) and (scope = 'family' or beneficiary = auth.uid()));
create policy splits_select on public.transaction_splits for select to authenticated
  using (exists (select 1 from public.transactions t where t.id = transaction_id and t.scope = 'family' and public.is_member(t.household_id)));
create policy transfers_select on public.transfers for select to authenticated
  using (deleted_at is null and public.is_member(household_id) and (from_member = auth.uid() or to_member = auth.uid()));

revoke all on public.accounts, public.categories, public.transactions, public.transaction_splits, public.transfers from anon, authenticated;
grant select on public.accounts, public.transactions, public.transaction_splits, public.transfers to authenticated;
grant select, insert (household_id, parent_id, name, kind), update (name) on public.categories to authenticated;

revoke all on function public.seed_default_categories(uuid), public.audit_private() from public, anon, authenticated;
revoke all on function public.grant_level(uuid, uuid, uuid, text), public.create_account(uuid, text, text, bigint, date),
  public.create_transaction(jsonb), public.set_transaction_privacy(uuid, text), public.delete_transaction(uuid),
  public.create_transfer(uuid, text, bigint, date, uuid, uuid, uuid, text), public.set_sharing(uuid, uuid, text, text),
  public.visible_transactions(uuid, date, date), public.account_balances(uuid) from public, anon;
grant execute on function public.create_account(uuid, text, text, bigint, date), public.create_transaction(jsonb),
  public.set_transaction_privacy(uuid, text), public.delete_transaction(uuid),
  public.create_transfer(uuid, text, bigint, date, uuid, uuid, uuid, text), public.set_sharing(uuid, uuid, text, text),
  public.visible_transactions(uuid, date, date), public.account_balances(uuid) to authenticated;

-- Políticas de RLS chamam grant_level com os privilégios do usuário.
grant execute on function public.grant_level(uuid, uuid, uuid, text) to authenticated;
