-- v1.4: pagamento de fatura sem conta. Quando outra pessoa paga a fatura (cartão emprestado), a fatura é baixada
-- e nenhuma conta sua é debitada. Só o pagamento de fatura (kind = 'card_payment') pode ficar sem conta de origem.
alter table public.transfers alter column from_account_id drop not null;
alter table public.transfers
  add constraint transfers_origin_account check (from_account_id is not null or kind = 'card_payment');

-- p_account nulo = pago por outra pessoa. Com conta informada, a regra é a de sempre (conta tem que ser do dono do cartão).
create or replace function public.pay_invoice(p_card uuid, p_closing date, p_account uuid, p_amount bigint, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare crd public.credit_cards; acc public.accounts; tid uuid;
begin
  select * into crd from public.credit_cards where id = p_card and owner_id = auth.uid() and archived_at is null;
  if not found then raise exception 'cartão deve ser seu' using errcode = '42501'; end if;
  if p_account is not null then
    select * into acc from public.accounts where id = p_account and household_id = crd.household_id and owner_id = auth.uid();
    if not found then raise exception 'conta deve ser sua' using errcode = '42501'; end if;
  end if;
  insert into public.transfers(household_id, kind, amount, occurred_on, from_account_id, from_member, to_member, card_id, invoice_closing, created_by, note)
  values (crd.household_id, 'card_payment', p_amount, p_date, p_account, auth.uid(), auth.uid(), crd.id, p_closing, auth.uid(),
          case when p_account is null then 'Pago por outra pessoa' else null end)
  returning id into tid;
  return tid;
end $$;
