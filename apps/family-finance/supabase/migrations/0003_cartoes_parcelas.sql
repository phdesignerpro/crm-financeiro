-- PH Family Finance v0.3 — Cartões de crédito, compras parceladas, pagamento e antecipação de fatura.
-- Faturas são derivadas (dia de fechamento + data da compra); pagamento de fatura é transferência, nunca despesa (R2).

create table public.credit_cards (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  owner_id      uuid not null,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  credit_limit  bigint not null check (credit_limit >= 0),
  closing_day   smallint not null check (closing_day between 1 and 31),
  due_day       smallint not null check (due_day between 1 and 31),
  opening_used  bigint not null default 0 check (opening_used >= 0),   -- dívida já existente ao cadastrar
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  unique (id, household_id),
  foreign key (household_id, owner_id) references public.household_members(household_id, user_id)
);

create table public.installment_plans (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households(id) on delete cascade,
  card_id           uuid not null,
  total_amount      bigint not null check (total_amount > 0),
  installment_count smallint not null check (installment_count between 2 and 48),
  first_date        date not null,
  description       text not null,
  created_by        uuid not null references auth.users(id),
  created_at        timestamptz not null default now(),
  unique (id, household_id),
  foreign key (card_id, household_id) references public.credit_cards(id, household_id)
);

alter table public.transactions
  add column card_id uuid,
  add column installment_plan_id uuid,
  add column installment_number smallint check (installment_number between 1 and 48),
  alter column account_id drop not null,
  add constraint transactions_one_source check ((account_id is null) <> (card_id is null)),
  add constraint transactions_card_expense check (card_id is null or kind = 'expense'),
  add constraint transactions_card_fk foreign key (card_id, household_id) references public.credit_cards(id, household_id),
  add constraint transactions_plan_fk foreign key (installment_plan_id, household_id) references public.installment_plans(id, household_id);
create index transactions_card_idx on public.transactions(card_id, occurred_on) where deleted_at is null;

-- transfers: novo tipo card_payment
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.transfers'::regclass and contype = 'c' loop
    execute format('alter table public.transfers drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.transfers
  add column card_id uuid,
  add column invoice_closing date;
alter table public.transfers
  add constraint transfers_amount_pos check (amount > 0),
  add constraint transfers_note_len   check (char_length(note) <= 120),
  add constraint transfers_kind_ok    check (kind in ('own','reimbursement','settlement','card_payment')),
  add constraint transfers_accounts   check (to_account_id is null or to_account_id <> from_account_id),
  add constraint transfers_shape check (
       (kind = 'own' and from_member = to_member and to_account_id is not null and card_id is null)
    or (kind in ('reimbursement','settlement') and from_member <> to_member and card_id is null)
    or (kind = 'card_payment' and from_member = to_member and to_account_id is null and card_id is not null and invoice_closing is not null)),
  add constraint transfers_card_fk foreign key (card_id, household_id) references public.credit_cards(id, household_id);

create trigger credit_cards_audit after insert or update or delete on public.credit_cards
  for each row execute function public.audit_private('owner_id');

-- ───────────── RPCs ─────────────
create function public.create_card(p_household uuid, p_name text, p_limit bigint, p_closing int, p_due int, p_opening_used bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not public.is_member(p_household) then raise exception 'acesso negado' using errcode = '42501'; end if;
  insert into public.credit_cards(household_id, owner_id, name, credit_limit, closing_day, due_day, opening_used)
  values (p_household, auth.uid(), btrim(p_name), p_limit, p_closing, p_due, coalesce(p_opening_used, 0)) returning id into cid;
  return cid;
end $$;

-- Reescrita: aceita conta OU cartão e parcelamento (cada parcela é uma linha, na data em que cai).
create or replace function public.create_transaction(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  hid uuid := (p->>'household_id')::uuid; acc public.accounts; crd public.credit_cards;
  sc text := p->>'scope'; pv text := coalesce(p->>'privacy','detail'); knd text := p->>'kind';
  amt bigint := (p->>'amount')::bigint; cnt int := coalesce(nullif(p->>'installments','')::int, 1);
  d0 date := (p->>'occurred_on')::date; plan uuid; base bigint; i int; tid uuid; first_id uuid;
  k text; v int; total int; n int; payer uuid; src_acc uuid; src_card uuid;
  has_acc boolean := nullif(p->>'account_id','') is not null; has_card boolean := nullif(p->>'card_id','') is not null;
begin
  if not public.is_member(hid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if has_acc = has_card then raise exception 'informe uma conta ou um cartão'; end if;
  if sc not in ('personal','family') then raise exception 'escopo inválido'; end if;
  if sc = 'family' then pv := 'detail'; end if;
  if cnt < 1 or cnt > 48 then raise exception 'parcelas devem ficar entre 1 e 48'; end if;
  if amt < cnt then raise exception 'valor menor que o número de parcelas'; end if;

  if has_acc then
    select * into acc from public.accounts where id = (p->>'account_id')::uuid and household_id = hid and archived_at is null;
    if not found or acc.owner_id <> auth.uid() then raise exception 'use uma conta sua' using errcode = '42501'; end if;
    if cnt > 1 then raise exception 'parcelamento só em cartão de crédito'; end if;
    payer := acc.owner_id; src_acc := acc.id;
  else
    select * into crd from public.credit_cards where id = (p->>'card_id')::uuid and household_id = hid and archived_at is null;
    if not found or crd.owner_id <> auth.uid() then raise exception 'use um cartão seu' using errcode = '42501'; end if;
    if knd <> 'expense' then raise exception 'cartão só aceita despesas'; end if;
    payer := crd.owner_id; src_card := crd.id;
  end if;

  if cnt > 1 then
    insert into public.installment_plans(household_id, card_id, total_amount, installment_count, first_date, description, created_by)
    values (hid, src_card, amt, cnt, d0, btrim(p->>'description'), auth.uid()) returning id into plan;
  end if;
  base := amt / cnt;

  for i in 1..cnt loop
    insert into public.transactions(household_id, kind, amount, occurred_on, description, category_id, purchased_by, paid_by,
                                    beneficiary, scope, account_id, card_id, privacy, created_by, installment_plan_id, installment_number)
    values (hid, knd, case when i = cnt then amt - base * (cnt - 1) else base end, (d0 + make_interval(months => i - 1))::date,
            btrim(p->>'description'), nullif(p->>'category_id','')::uuid, coalesce(nullif(p->>'purchased_by','')::uuid, auth.uid()),
            payer, case when sc = 'personal' then auth.uid() end, sc, src_acc, src_card, pv, auth.uid(), plan,
            case when cnt > 1 then i end)
    returning id into tid;
    if i = 1 then first_id := tid; end if;

    if sc = 'family' then
      if p->'split_bps' is null or jsonb_typeof(p->'split_bps') <> 'object' then raise exception 'divisão obrigatória'; end if;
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
  end loop;
  return first_id;
end $$;

-- R2: pagar a fatura é uma transferência da conta para o cartão; não cria despesa.
create function public.pay_invoice(p_card uuid, p_closing date, p_account uuid, p_amount bigint, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare crd public.credit_cards; acc public.accounts; tid uuid;
begin
  select * into crd from public.credit_cards where id = p_card and owner_id = auth.uid();
  if not found then raise exception 'cartão deve ser seu' using errcode = '42501'; end if;
  select * into acc from public.accounts where id = p_account and household_id = crd.household_id and owner_id = auth.uid();
  if not found then raise exception 'conta deve ser sua' using errcode = '42501'; end if;
  insert into public.transfers(household_id, kind, amount, occurred_on, from_account_id, from_member, to_member, card_id, invoice_closing, created_by)
  values (crd.household_id, 'card_payment', p_amount, p_date, acc.id, auth.uid(), auth.uid(), crd.id, p_closing, auth.uid())
  returning id into tid;
  return tid;
end $$;

-- Antecipação: as parcelas futuras viram UMA cobrança hoje, com desconto informado (juros abatidos pela emissora).
create function public.anticipate_plan(p_plan uuid, p_discount bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare pl public.installment_plans; first_row public.transactions; sp_today date := (now() at time zone 'America/Sao_Paulo')::date;
        remaining bigint; ids uuid[]; nid uuid;
begin
  select * into pl from public.installment_plans where id = p_plan and created_by = auth.uid();
  if not found then raise exception 'plano não encontrado' using errcode = '42501'; end if;
  select array_agg(id order by installment_number), sum(amount) into ids, remaining
    from public.transactions where installment_plan_id = p_plan and deleted_at is null and occurred_on > sp_today;
  if ids is null then raise exception 'não há parcelas futuras'; end if;
  if p_discount < 0 or p_discount >= remaining then raise exception 'desconto inválido'; end if;
  select * into first_row from public.transactions where id = ids[1];

  insert into public.transactions(household_id, kind, amount, occurred_on, description, category_id, purchased_by, paid_by, beneficiary,
                                  scope, card_id, privacy, created_by, installment_plan_id, origin)
  values (first_row.household_id, 'expense', remaining - p_discount, sp_today, first_row.description || ' (antecipação)', first_row.category_id,
          first_row.purchased_by, first_row.paid_by, first_row.beneficiary, first_row.scope, first_row.card_id, first_row.privacy,
          auth.uid(), p_plan, 'manual')
  returning id into nid;
  insert into public.transaction_splits(transaction_id, member_id, share_bps)
    select nid, member_id, share_bps from public.transaction_splits where transaction_id = first_row.id;
  update public.transactions set deleted_at = now() where id = any(ids);
  return nid;
end $$;

-- ───────────── Leitura segura (acrescenta cartão e parcela) ─────────────
drop function public.visible_transactions(uuid, date, date);
create function public.visible_transactions(p_household uuid, p_from date, p_to date)
returns table(id uuid, kind text, amount bigint, occurred_on date, description text, category_id uuid,
              purchased_by uuid, paid_by uuid, beneficiary uuid, scope text, account_id uuid, privacy text, masked boolean, shares jsonb,
              card_id uuid, installment_number smallint, installment_count smallint)
language sql stable security definer set search_path = public as $$
  select x.id, x.kind, x.amount, x.occurred_on,
         case when x.mk then null else x.description end,
         case when x.mk then null else x.category_id end,
         case when x.mk then null else x.purchased_by end,
         x.paid_by, x.beneficiary, x.scope,
         case when x.mk then null else x.account_id end,
         x.privacy, x.mk,
         (select coalesce(jsonb_object_agg(s.member_id, s.share_bps), '{}'::jsonb) from public.transaction_splits s where s.transaction_id = x.id),
         case when x.mk then null else x.card_id end,
         case when x.mk then null else x.installment_number end,
         case when x.mk then null else (select ip.installment_count from public.installment_plans ip where ip.id = x.installment_plan_id) end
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

-- ───────────── RLS e privilégios ─────────────
alter table public.credit_cards       enable row level security; alter table public.credit_cards       force row level security;
alter table public.installment_plans  enable row level security; alter table public.installment_plans  force row level security;
create policy cards_select on public.credit_cards for select to authenticated using (owner_id = auth.uid() and public.is_member(household_id));
create policy plans_select on public.installment_plans for select to authenticated using (created_by = auth.uid() and public.is_member(household_id));
revoke all on public.credit_cards, public.installment_plans from anon, authenticated;
grant select on public.credit_cards, public.installment_plans to authenticated;

revoke all on function public.create_card(uuid, text, bigint, int, int, bigint), public.pay_invoice(uuid, date, uuid, bigint, date),
  public.anticipate_plan(uuid, bigint), public.visible_transactions(uuid, date, date) from public, anon;
grant execute on function public.create_card(uuid, text, bigint, int, int, bigint), public.pay_invoice(uuid, date, uuid, bigint, date),
  public.anticipate_plan(uuid, bigint), public.visible_transactions(uuid, date, date) to authenticated;
