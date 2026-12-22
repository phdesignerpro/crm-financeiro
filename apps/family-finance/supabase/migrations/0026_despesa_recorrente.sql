-- v1.7: despesa recorrente. A repetição (1 a 36 meses) passa a valer também para despesas em conta.
-- Os meses seguintes de uma despesa nascem confirmados e com data futura: aparecem como "Previsto" e só entram
-- no saldo quando a data chega (status "expected" continua exclusivo de receitas).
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
  if rep > 1 and not has_acc then raise exception 'repetição só vale para lançamento em conta'; end if;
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
            case when cnt > 1 then i end, case when knd = 'expense' then 'confirmed' when i = 1 or rep = 1 then st else 'expected' end)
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
