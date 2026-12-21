-- v0.7.7: desfazer a exclusão de um lançamento (mesma regra de quem pode excluir).
create or replace function public.restore_transaction(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.transactions set deleted_at = null
   where id = p_id and deleted_at is not null and (created_by = auth.uid() or beneficiary = auth.uid()) and public.is_member(household_id);
  if not found then raise exception 'lançamento não encontrado' using errcode = '42501'; end if;
end $$;
revoke all on function public.restore_transaction(uuid) from public, anon;
grant execute on function public.restore_transaction(uuid) to authenticated;
