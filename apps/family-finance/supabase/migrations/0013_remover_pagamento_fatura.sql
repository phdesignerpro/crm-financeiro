-- v0.7.6: desfazer o registro de pagamento de fatura.
-- O pagamento é uma transferência kind='card_payment'; removê-lo (exclusão lógica) devolve o saldo à conta
-- e reabre a fatura. Só quem registrou o pagamento (dono do cartão) pode remover.
create or replace function public.delete_card_payment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.transfers set deleted_at = now()
   where id = p_id and kind = 'card_payment' and deleted_at is null and from_member = auth.uid();
  if not found then raise exception 'pagamento não encontrado' using errcode = '42501'; end if;
end $$;
revoke all on function public.delete_card_payment(uuid) from public, anon;
grant execute on function public.delete_card_payment(uuid) to authenticated;
