-- v1.2: editar cartão (nome, limite, fechamento, vencimento, valor já em aberto).
-- Só o dono do cartão edita (a leitura segue a RLS existente). O dia de fechamento define a que fatura cada compra pertence
-- e os pagamentos são gravados por fatura; por isso ele só muda enquanto o cartão não tiver pagamento de fatura registrado.
create function public.update_card(p_card uuid, p_name text, p_limit bigint, p_closing int, p_due int, p_opening_used bigint) returns void
language plpgsql security definer set search_path = public as $$
declare c public.credit_cards;
begin
  select * into c from public.credit_cards
   where id = p_card and owner_id = auth.uid() and public.is_member(household_id) and archived_at is null;
  if not found then raise exception 'cartão não encontrado' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 60 then raise exception 'nome inválido' using errcode = '22023'; end if;
  if p_limit is null or p_limit < 0 or p_opening_used is null or p_opening_used < 0 then raise exception 'valor inválido' using errcode = '22023'; end if;
  if p_closing not between 1 and 31 or p_due not between 1 and 31 then raise exception 'dia inválido' using errcode = '22023'; end if;
  if p_closing <> c.closing_day and exists (
       select 1 from public.transfers t where t.card_id = p_card and t.kind = 'card_payment' and t.deleted_at is null) then
    raise exception 'fechamento não pode mudar com pagamento de fatura registrado' using errcode = '23514';
  end if;
  update public.credit_cards
     set name = btrim(p_name), credit_limit = p_limit, closing_day = p_closing, due_day = p_due, opening_used = p_opening_used
   where id = p_card;
end $$;
revoke all on function public.update_card(uuid, text, bigint, int, int, bigint) from public, anon;
grant execute on function public.update_card(uuid, text, bigint, int, int, bigint) to authenticated;

-- Excluir cartão: sem nenhum movimento (compra, parcelamento ou pagamento, mesmo apagados) some de vez;
-- com movimento, é arquivado (some das telas, o histórico e os totais passados permanecem íntegros). Devolve 'deleted' ou 'archived'.
create function public.delete_card(p_card uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.credit_cards where id = p_card and owner_id = auth.uid() and public.is_member(household_id) and archived_at is null;
  if not found then raise exception 'cartão não encontrado' using errcode = '42501'; end if;
  if exists (select 1 from public.transactions where card_id = p_card)
     or exists (select 1 from public.transfers where card_id = p_card)
     or exists (select 1 from public.installment_plans where card_id = p_card) then
    update public.credit_cards set archived_at = now() where id = p_card;
    return 'archived';
  end if;
  delete from public.credit_cards where id = p_card;
  return 'deleted';
end $$;
revoke all on function public.delete_card(uuid) from public, anon;
grant execute on function public.delete_card(uuid) to authenticated;

-- Editar conta: nome, tipo, saldo inicial e data do saldo inicial. Só o dono.
create function public.update_account(p_account uuid, p_name text, p_kind text, p_opening bigint, p_opening_date date) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.accounts where id = p_account and owner_id = auth.uid() and public.is_member(household_id) and archived_at is null;
  if not found then raise exception 'conta não encontrada' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 60 then raise exception 'nome inválido' using errcode = '22023'; end if;
  if p_kind not in ('checking','digital','wallet') or p_opening is null or p_opening_date is null then raise exception 'dados inválidos' using errcode = '22023'; end if;
  update public.accounts set name = btrim(p_name), kind = p_kind, opening_balance = p_opening, opening_date = p_opening_date, updated_at = now()
   where id = p_account;
end $$;
revoke all on function public.update_account(uuid, text, text, bigint, date) from public, anon;
grant execute on function public.update_account(uuid, text, text, bigint, date) to authenticated;

-- Excluir conta: mesma regra do cartão (sem movimento apaga; com movimento arquiva). Também desmarca a reserva.
create function public.delete_account(p_account uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.accounts where id = p_account and owner_id = auth.uid() and public.is_member(household_id) and archived_at is null;
  if not found then raise exception 'conta não encontrada' using errcode = '42501'; end if;
  if exists (select 1 from public.transactions where account_id = p_account)
     or exists (select 1 from public.transfers where from_account_id = p_account or to_account_id = p_account) then
    update public.accounts set archived_at = now(), is_reserve = false, updated_at = now() where id = p_account;
    return 'archived';
  end if;
  delete from public.accounts where id = p_account;
  return 'deleted';
end $$;
revoke all on function public.delete_account(uuid) from public, anon;
grant execute on function public.delete_account(uuid) to authenticated;
