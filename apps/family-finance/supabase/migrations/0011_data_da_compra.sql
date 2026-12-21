-- v0.7.4: data da compra. Compra parcelada importada de fatura PDF mantém a data ORIGINAL da compra (04/04) para exibição,
-- enquanto occurred_on (data contábil) continua definindo em que fatura/mês a parcela cai.
alter table public.transactions add column purchase_date date;

create or replace function public.import_transactions(p jsonb) returns jsonb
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
  if p->>'source' not in ('csv','ofx','pdf') then raise exception 'origem inválida'; end if;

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
                                    beneficiary, scope, account_id, card_id, privacy, created_by, origin, import_batch_id, import_key, purchase_date)
    values (hid, it->>'kind', (it->>'amount')::bigint, (it->>'occurred_on')::date, btrim(it->>'description'),
            nullif(it->>'category_id','')::uuid, auth.uid(), payer, case when sc = 'personal' then auth.uid() end, sc,
            src_acc, src_card, pv, auth.uid(), 'import', batch, it->>'key', nullif(it->>'purchase_date','')::date)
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

drop function public.visible_transactions(uuid, date, date);
create function public.visible_transactions(p_household uuid, p_from date, p_to date)
returns table(id uuid, kind text, amount bigint, occurred_on date, description text, category_id uuid,
              purchased_by uuid, paid_by uuid, beneficiary uuid, scope text, account_id uuid, privacy text, masked boolean, shares jsonb,
              card_id uuid, installment_number smallint, installment_count smallint, status text, reopenable boolean, purchase_date date)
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
         x.status, (x.confirmed_at is not null),
         case when x.mk then null else x.purchase_date end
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



grant execute on function public.visible_transactions(uuid, date, date) to authenticated;
revoke all on function public.visible_transactions(uuid, date, date) from public, anon;
