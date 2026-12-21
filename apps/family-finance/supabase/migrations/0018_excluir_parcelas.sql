-- v0.10: excluir parcelas em 3 escopos e desfazer o mesmo lote.
-- p_scope: 'this' (só esta), 'future' (esta e as próximas) ou 'all' (a compra inteira).
-- Mesma regra de permissão de delete_transaction: criador ou beneficiário, e membro do núcleo.
-- Todas as linhas do lote recebem o MESMO deleted_at (now() é fixo dentro da transação),
-- o que permite desfazer exatamente aquele lote sem reviver parcelas excluídas antes.
create or replace function public.delete_installments(p_id uuid, p_scope text) returns int
language plpgsql security definer set search_path = public as $$
declare t public.transactions; n int;
begin
  if p_scope not in ('this', 'future', 'all') then raise exception 'escopo inválido' using errcode = '22023'; end if;
  select * into t from public.transactions
   where id = p_id and deleted_at is null and (created_by = auth.uid() or beneficiary = auth.uid()) and public.is_member(household_id);
  if not found then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
  if p_scope = 'this' or t.installment_plan_id is null then
    update public.transactions set deleted_at = now() where id = t.id;
    return 1;
  end if;
  update public.transactions x set deleted_at = now()
   where x.installment_plan_id = t.installment_plan_id and x.household_id = t.household_id and x.deleted_at is null
     and (x.created_by = auth.uid() or x.beneficiary = auth.uid())
     and (p_scope = 'all' or coalesce(x.installment_number, 0) >= coalesce(t.installment_number, 0));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.delete_installments(uuid, text) from public, anon;
grant execute on function public.delete_installments(uuid, text) to authenticated;

-- Desfaz o lote que incluiu p_id: restaura as linhas do mesmo plano excluídas no mesmo instante.
create or replace function public.restore_installments(p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare t public.transactions; n int;
begin
  select * into t from public.transactions
   where id = p_id and deleted_at is not null and (created_by = auth.uid() or beneficiary = auth.uid()) and public.is_member(household_id);
  if not found then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
  if t.installment_plan_id is null then
    update public.transactions set deleted_at = null where id = t.id;
    return 1;
  end if;
  update public.transactions x set deleted_at = null
   where x.installment_plan_id = t.installment_plan_id and x.household_id = t.household_id and x.deleted_at = t.deleted_at
     and (x.created_by = auth.uid() or x.beneficiary = auth.uid());
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.restore_installments(uuid) from public, anon;
grant execute on function public.restore_installments(uuid) to authenticated;
