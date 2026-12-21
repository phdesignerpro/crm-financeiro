-- v0.7.3: editar lançamento depois de salvo (valor, data, descrição, categoria e, na família, a divisão).
-- Mesma regra da exclusão: quem criou ou o beneficiário. Tipo, conta/cartão e escopo não mudam (exclua e lance de novo).
-- Parcela de cartão: só descrição e categoria (valor e data pertencem ao plano de parcelas).
create function public.update_transaction(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  t public.transactions; a public.accounts;
  amt bigint := (p->>'amount')::bigint; d date := (p->>'occurred_on')::date; descr text := btrim(coalesce(p->>'description', ''));
  k text; v int; total int := 0; n int := 0;
begin
  select * into t from public.transactions where id = p_id and deleted_at is null;
  if not found or not public.is_member(t.household_id) or not (t.created_by = auth.uid() or t.beneficiary = auth.uid()) then
    raise exception 'lançamento não encontrado' using errcode = '42501';
  end if;
  if char_length(descr) not between 1 and 120 then raise exception 'descrição inválida'; end if;
  if amt is null or amt <= 0 then raise exception 'valor inválido'; end if;
  if d is null then raise exception 'data inválida'; end if;
  if t.installment_plan_id is not null and (amt <> t.amount or d <> t.occurred_on) then
    raise exception 'parcela de cartão: só descrição e categoria podem mudar';
  end if;
  if t.account_id is not null then
    select * into a from public.accounts where id = t.account_id;
    if d < a.opening_date and t.status = 'confirmed' then raise exception 'a data é anterior à abertura da conta'; end if;
  end if;

  update public.transactions
     set amount = amt, occurred_on = d, description = descr,
         category_id = case when p ? 'category_id' then nullif(p->>'category_id','')::uuid else category_id end
   where id = p_id;

  if t.scope = 'family' and p ? 'split_bps' then
    if jsonb_typeof(p->'split_bps') <> 'object' then raise exception 'divisão inválida'; end if;
    delete from public.transaction_splits where transaction_id = p_id;
    for k, v in select key, value::int from jsonb_each_text(p->'split_bps') loop
      if not exists (select 1 from public.household_members m where m.household_id = t.household_id and m.user_id = k::uuid and m.status = 'active') then
        raise exception 'membro inválido na divisão';
      end if;
      insert into public.transaction_splits(transaction_id, member_id, share_bps) values (p_id, k::uuid, v);
      total := total + v; n := n + 1;
    end loop;
    if total <> 10000 or n = 0 then raise exception 'a divisão deve somar 100%%'; end if;
  end if;
end $$;
revoke all on function public.update_transaction(uuid, jsonb) from public, anon;
grant execute on function public.update_transaction(uuid, jsonb) to authenticated;
