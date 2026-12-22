\set ON_ERROR_STOP on
-- v1.7 (despesa recorrente): Jo e Kim.
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000007a','jo20@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000007b','kim20@ex.com','{"display_name":"Kim"}');
\set J '00000000-0000-0000-0000-00000000007a'
\set K '00000000-0000-0000-0000-00000000007b'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v20') as h \gset
select public.create_account(:'h','Conta Jo','checking',1000000,date '2026-01-01') as aj \gset
select public.create_card(:'h','Cartão Jo',500000,10,17,0) as cj \gset

-- despesa recorrente em conta: 4 lançamentos, mês a mês, todos confirmados (o "Previsto" é pela data)
select public.create_transaction(jsonb_build_object('household_id',:'h','scope','personal','privacy','detail','kind','expense','amount',10000,
  'occurred_on',(current_date)::text,'account_id',:'aj','description','Internet','repeat_months',4)) as first \gset
select pg_temp.eq((select count(*) from public.transactions where household_id=:'h' and description='Internet')::int, 4, 'quatro lançamentos');
select pg_temp.eq((select count(*) from public.transactions where household_id=:'h' and description='Internet' and status='confirmed')::int, 4, 'todos confirmados');
select pg_temp.eq((select count(distinct occurred_on) from public.transactions where household_id=:'h' and description='Internet')::int, 4, 'uma data por mês');
select pg_temp.eq((select max(occurred_on) from public.transactions where household_id=:'h' and description='Internet'), (current_date + interval '3 months')::date, 'último é daqui a 3 meses');
-- só o lançamento de hoje sai do saldo; os futuros esperam a data
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'aj'), 990000::bigint, 'só o de hoje debita');

-- continua valendo: receita recorrente cria previstas; cartão não aceita repetição; limite de 36 meses
select public.create_transaction(jsonb_build_object('household_id',:'h','scope','personal','privacy','detail','kind','income','amount',50000,
  'occurred_on',(current_date)::text,'account_id',:'aj','description','Salário','repeat_months',3));
select pg_temp.eq((select count(*) from public.transactions where household_id=:'h' and description='Salário' and status='expected')::int, 2, 'receita: 2 previstas após a 1ª');
select pg_temp.expect_fail(format($f$select public.create_transaction(jsonb_build_object('household_id',%L,'scope','personal','privacy','detail','kind','expense','amount',1000,'occurred_on',current_date::text,'card_id',%L,'description','Streaming','repeat_months',3))$f$,:'h',:'cj'),'repetição em cartão é recusada');
select pg_temp.expect_fail(format($f$select public.create_transaction(jsonb_build_object('household_id',%L,'scope','personal','privacy','detail','kind','expense','amount',1000,'occurred_on',current_date::text,'account_id',%L,'description','Longa','repeat_months',37))$f$,:'h',:'aj'),'mais de 36 meses é recusado');
-- despesa avulsa segue igual (1 lançamento)
select public.create_transaction(jsonb_build_object('household_id',:'h','scope','personal','privacy','detail','kind','expense','amount',2000,'occurred_on',current_date::text,'account_id',:'aj','description','Avulsa'));
select pg_temp.eq((select count(*) from public.transactions where household_id=:'h' and description='Avulsa')::int, 1, 'avulsa = 1');
-- conta de outra pessoa continua proibida
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format($f$select public.create_transaction(jsonb_build_object('household_id',%L,'scope','personal','privacy','detail','kind','expense','amount',1000,'occurred_on',current_date::text,'account_id',%L,'description','X','repeat_months',2))$f$,:'h',:'aj'),'não recorre em conta alheia');
select pg_temp.as_user(:'J');
\echo RLS v1.7: ok
