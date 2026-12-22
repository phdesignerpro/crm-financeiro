\set ON_ERROR_STOP on
-- v1.4 (pagamento de fatura sem conta): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000005a','jo18@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000005b','kim18@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-00000000005c','lia18@ex.com','{}');
\set J '00000000-0000-0000-0000-00000000005a'
\set K '00000000-0000-0000-0000-00000000005b'
\set L '00000000-0000-0000-0000-00000000005c'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v18') as h \gset
select public.create_invitation(:'h','kim18@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v18') as hl \gset

select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',100000,date '2026-01-01') as aj \gset
select public.create_card(:'h','Cartão Jo',500000,10,17,0) as cj \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','scope','personal','privacy','detail','kind','expense','amount',30000,
  'occurred_on','2026-03-05','card_id',:'cj','description','Compra emprestada'));
select (select balance from public.account_balances(:'h') where account_id = :'aj') as bal0 \gset

-- pagamento sem conta: baixa a fatura e NÃO mexe em nenhuma conta
select public.pay_invoice(:'cj', date '2026-03-10', null, 30000, date '2026-03-17') as pid \gset
select pg_temp.eq((select from_account_id is null from public.transfers where id=:'pid'),true,'sem conta de origem');
select pg_temp.eq((select kind from public.transfers where id=:'pid'),'card_payment','continua sendo pagamento de fatura');
select pg_temp.eq((select note from public.transfers where id=:'pid'),'Pago por outra pessoa','marcado como pago por outra pessoa');
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id = :'aj'), :bal0::bigint, 'saldo da conta intacto');

-- com conta continua debitando
select public.create_transaction(jsonb_build_object('household_id',:'h','scope','personal','privacy','detail','kind','expense','amount',10000,
  'occurred_on','2026-04-05','card_id',:'cj','description','Compra minha'));
select public.pay_invoice(:'cj', date '2026-04-10', :'aj', 10000, date '2026-04-17');
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id = :'aj'), :bal0::bigint - 10000, 'pagamento com conta debita');

-- desfazer o pagamento sem conta continua funcionando
select public.delete_card_payment(:'pid');
select pg_temp.eq((select count(*) from public.transfers where id=:'pid')::int, 0, 'pagamento sem conta removido (some da leitura)');

-- só o dono do cartão paga; de fora e parceiro são negados, com ou sem conta
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.pay_invoice(%L, date %L, null, 100, current_date)',:'cj','2026-03-10'),'parceiro não baixa fatura de cartão alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.pay_invoice(%L, date %L, null, 100, current_date)',:'cj','2026-03-10'),'de fora não baixa fatura');

-- conta de origem continua obrigatória nas transferências comuns
select pg_temp.as_user(:'J');
select pg_temp.expect_fail(format('select public.create_transfer(%L,%L,null,null,100,current_date,null)',:'h','own'),'transferência própria sem conta é recusada');
reset role;
select pg_temp.expect_fail(format($f$insert into public.transfers(household_id,kind,amount,occurred_on,from_account_id,from_member,to_member,created_by) values (%L,'reimbursement',100,current_date,null,%L,%L,%L)$f$,:'h',:'J',:'K',:'J'),'reembolso sem conta de origem é recusado (só pagamento de fatura pode)');
select pg_temp.as_user(:'J');
\echo RLS v1.4: ok
