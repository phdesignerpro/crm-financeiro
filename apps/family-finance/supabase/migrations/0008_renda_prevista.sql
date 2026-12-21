-- v0.7.1: renda prevista com confirmação de recebimento.
-- Uma receita pode ficar "prevista" (status = 'expected'): não entra no saldo nem nas receitas realizadas,
-- mesmo que a data já tenha passado, até o dono da conta confirmar que o dinheiro caiu.
alter table public.transactions
  add column status text not null default 'confirmed' check (status in ('confirmed','expected')),
  add column confirmed_at timestamptz,
  add constraint transactions_expected_income_chk check (status = 'confirmed' or (kind = 'income' and card_id is null));
create index transactions_expected_idx on public.transactions(household_id, occurred_on) where status = 'expected' and deleted_at is null;

-- Saldo: só o que foi confirmado.
create or replace function public.account_balances(p_household uuid) returns table(account_id uuid, balance bigint)
language sql stable security definer set search_path = public as $$
  select a.id,
    a.opening_balance
    + coalesce((select sum(case t.kind when 'income' then t.amount else -t.amount end) from public.transactions t
                 where t.account_id = a.id and t.deleted_at is null and t.status = 'confirmed' and t.occurred_on >= a.opening_date
                   and t.occurred_on <= (now() at time zone 'America/Sao_Paulo')::date), 0)
    + coalesce((select sum(f.amount) from public.transfers f where f.to_account_id = a.id and f.deleted_at is null and f.occurred_on >= a.opening_date), 0)
    - coalesce((select sum(f.amount) from public.transfers f where f.from_account_id = a.id and f.deleted_at is null and f.occurred_on >= a.opening_date), 0)
  from public.accounts a
  where a.household_id = p_household and public.is_member(p_household) and a.archived_at is null
    and (a.owner_id = auth.uid() or public.grant_level(p_household, a.owner_id, auth.uid(), 'balances') in ('totals','detail'));
$$;

-- Cria lançamento; receitas em conta podem nascer previstas e repetir por N meses (clientes recorrentes).
create or replace function public.create_transaction(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  hid uuid := (p->>'household_id')::uuid; acc public.accounts; crd public.credit_cards;
  sc text := p->>'scope'; pv text := coalesce(p->>'privacy','detail'); knd text := p->>'kind';
  amt bigint := (p->>'amount')::bigint; cnt int := coalesce(nullif(p->>'installments','')::int, 1);
  d0 date := (p->>'occurred_on')::date; plan uuid; base bigint; i int; tid uuid; first_id uuid;
  k text; v int; total int; n int; payer uuid; src_acc uuid; src_card uuid;
  st text := coalesce(nullif(p->>'status',''), 'confirmed'); rep int := coalesce(nullif(p->>'repeat_months','')::int, 1);
  has_acc boolean := nullif(p->>'account_id','') is not null; has_card boolean := nullif(p->>'card_id','') is not null;
begin
  if not public.is_member(hid) then raise exception 'acesso negado' using errcode = '42501'; end if;
  if has_acc = has_card then raise exception 'informe uma conta ou um cartão'; end if;
  if sc not in ('personal','family') then raise exception 'escopo inválido'; end if;
  if sc = 'family' then pv := 'detail'; end if;
  if st not in ('confirmed','expected') then raise exception 'status inválido'; end if;
  if st = 'expected' and (knd <> 'income' or not has_acc) then raise exception 'só receitas em conta podem ficar previstas'; end if;
  if rep < 1 or rep > 36 then raise exception 'repetição deve ficar entre 1 e 36 meses'; end if;
  if rep > 1 and st <> 'expected' then raise exception 'repetição só vale para receita prevista'; end if;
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

  for i in 1..greatest(cnt, rep) loop
    insert into public.transactions(household_id, kind, amount, occurred_on, description, category_id, purchased_by, paid_by,
                                    beneficiary, scope, account_id, card_id, privacy, created_by, installment_plan_id, installment_number, status)
    values (hid, knd, case when i = cnt then amt - base * (cnt - 1) else base end, (d0 + make_interval(months => i - 1))::date,
            btrim(p->>'description'), nullif(p->>'category_id','')::uuid, coalesce(nullif(p->>'purchased_by','')::uuid, auth.uid()),
            payer, case when sc = 'personal' then auth.uid() end, sc, src_acc, src_card, pv, auth.uid(), plan,
            case when cnt > 1 then i end, st)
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

-- O dono da conta marca que o dinheiro caiu: data e valor reais (cliente pode pagar diferente).
create function public.confirm_income(p_id uuid, p_received_on date, p_amount bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.transactions; a public.accounts;
begin
  select * into t from public.transactions where id = p_id and deleted_at is null;
  if not found or not public.is_member(t.household_id) then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
  select * into a from public.accounts where id = t.account_id;
  if a.owner_id <> auth.uid() then raise exception 'só o dono da conta confirma' using errcode = '42501'; end if;
  if t.kind <> 'income' or t.status <> 'expected' then raise exception 'não é uma receita prevista'; end if;
  if p_received_on is null or p_received_on > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'a data de recebimento não pode ser futura'; end if;
  if p_received_on < a.opening_date then raise exception 'a data é anterior à abertura da conta'; end if;
  if p_amount is not null and p_amount <= 0 then raise exception 'valor inválido'; end if;
  update public.transactions set status = 'confirmed', confirmed_at = now(), occurred_on = p_received_on, amount = coalesce(p_amount, amount) where id = p_id;
end $$;

-- Desfaz uma confirmação feita por engano (só receitas que nasceram previstas).
create function public.reopen_income(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.transactions; a public.accounts;
begin
  select * into t from public.transactions where id = p_id and deleted_at is null;
  if not found or not public.is_member(t.household_id) then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
  select * into a from public.accounts where id = t.account_id;
  if a.owner_id <> auth.uid() then raise exception 'só o dono da conta reabre' using errcode = '42501'; end if;
  if t.kind <> 'income' or t.status <> 'confirmed' or t.confirmed_at is null then raise exception 'esta receita não foi confirmada por aqui'; end if;
  update public.transactions set status = 'expected', confirmed_at = null where id = p_id;
end $$;

-- Quem vê o quê não muda: o status acompanha a linha (mascarada ou não).
drop function public.visible_transactions(uuid, date, date);
create function public.visible_transactions(p_household uuid, p_from date, p_to date)
returns table(id uuid, kind text, amount bigint, occurred_on date, description text, category_id uuid,
              purchased_by uuid, paid_by uuid, beneficiary uuid, scope text, account_id uuid, privacy text, masked boolean, shares jsonb,
              card_id uuid, installment_number smallint, installment_count smallint, status text, reopenable boolean)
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
         case when x.mk then null else (select ip.installment_count from public.installment_plans ip where ip.id = x.installment_plan_id) end,
         x.status, (x.confirmed_at is not null)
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


revoke all on function public.confirm_income(uuid, date, bigint), public.reopen_income(uuid), public.visible_transactions(uuid, date, date) from public, anon;
grant execute on function public.confirm_income(uuid, date, bigint), public.reopen_income(uuid), public.visible_transactions(uuid, date, date) to authenticated;
