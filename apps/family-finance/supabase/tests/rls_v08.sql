\set ON_ERROR_STOP on
-- v0.7.1 (renda prevista): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000aa','jo8@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000ab','kim8@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000ac','lia8@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000aa'
\set K '00000000-0000-0000-0000-0000000000ab'
\set L '00000000-0000-0000-0000-0000000000ac'

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa Jo') as h \gset
select public.create_invitation(:'h','kim8@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',100000,date '2026-01-01') as aj \gset
select public.create_card(:'h','Cartão Jo',500000,25,2,0) as cj \gset
select pg_temp.as_user(:'K');
select public.create_account(:'h','Conta Kim','checking',0,date '2026-01-01') as ak \gset
select pg_temp.as_user(:'J');

create or replace function pg_temp.bal(acc uuid) returns bigint language sql as $$ select balance from public.account_balances((select household_id from public.accounts where id = acc)) where account_id = acc $$;
create or replace function pg_temp.income(p jsonb) returns uuid language sql as $$ select public.create_transaction(p) $$;

-- ===== Receita prevista não mexe no saldo, nem com data passada =====
select pg_temp.eq(pg_temp.bal(:'aj'), 100000::bigint, 'saldo inicial');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',50000,'occurred_on','2026-01-10','description','Cliente A',
  'account_id',:'aj','scope','personal','status','expected')) as ra \gset
select pg_temp.eq(pg_temp.bal(:'aj'), 100000::bigint, 'prevista com data passada não entra no saldo');
select pg_temp.eq((select status from public.visible_transactions(:'h','2026-01-01','2026-12-31') where id = :'ra'), 'expected', 'status aparece em visible_transactions');

-- ===== Confirmar: data e valor reais =====
select pg_temp.expect_fail(format('select public.confirm_income(%L, current_date + 1)', :'ra'), 'data futura de recebimento');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2025-12-31'')', :'ra'), 'antes da abertura da conta');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-01-12'', 0)', :'ra'), 'valor zero');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-01-12'')', :'ra'), 'outro membro não confirma');
select pg_temp.as_user(:'J');
select public.confirm_income(:'ra', date '2026-01-12', 48000);
select pg_temp.eq(pg_temp.bal(:'aj'), 148000::bigint, 'confirmada entra no saldo com o valor real');
select pg_temp.eq((select occurred_on from public.transactions where id = :'ra'), date '2026-01-12', 'data real gravada');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-01-12'')', :'ra'), 'confirmar duas vezes');
select pg_temp.eq((select reopenable from public.visible_transactions(:'h','2026-01-01','2026-12-31') where id = :'ra'), true, 'confirmada pode ser reaberta');
select public.reopen_income(:'ra');
select pg_temp.eq(pg_temp.bal(:'aj'), 100000::bigint, 'reabrir tira do saldo');
select public.confirm_income(:'ra', date '2026-01-13');
select pg_temp.eq(pg_temp.bal(:'aj'), 148000::bigint, 'reconfirmar mantém valor (sem novo valor)');

-- ===== Repetição mensal (cliente recorrente) =====
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',30000,'occurred_on','2026-01-31','description','Cliente B',
  'account_id',:'aj','scope','personal','status','expected','repeat_months',3)) as rb \gset
select pg_temp.eq((select count(*) from public.transactions where description = 'Cliente B')::int, 3, 'três meses gerados');
select pg_temp.eq((select sum(amount) from public.transactions where description = 'Cliente B')::int, 90000, 'cada mês com o valor cheio');
select pg_temp.eq((select string_agg(occurred_on::text, ',' order by occurred_on) from public.transactions where description = 'Cliente B'), '2026-01-31,2026-02-28,2026-03-31', 'fim de mês preservado');
select pg_temp.eq(pg_temp.bal(:'aj'), 148000::bigint, 'previstas não mexem no saldo');

-- ===== Regras de validação =====
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''expected''))', :'h', :'aj'), 'despesa não fica prevista');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''repeat_months'',3))', :'h', :'aj'), 'repetir despesa');
-- recorrente com a 1ª já recebida: 1ª confirmada, as demais previstas
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',10000,'occurred_on','2026-01-05','description','Salário fixo',
  'account_id',:'aj','scope','personal','repeat_months',3)) as rc \gset
select pg_temp.eq((select string_agg(status, ',' order by occurred_on) from public.transactions where description = 'Salário fixo'), 'confirmed,expected,expected', '1ª confirmada, demais previstas');
select pg_temp.eq(pg_temp.bal(:'aj'), 158000::bigint, 'só a 1ª recebida entra no saldo');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''expected'',''repeat_months'',99))', :'h', :'aj'), 'repetição acima de 36');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''talvez''))', :'h', :'aj'), 'status inválido');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''expected''))', :'h', :'ak'), 'conta de outro membro');
select pg_temp.expect_fail(format('update public.transactions set status = ''confirmed'' where id = %L', :'rb'), 'sem UPDATE direto na tabela');

-- ===== Privacidade: o parceiro vê a previsão mascarada, conforme a regra de sempre =====
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',77700,'occurred_on','2026-02-05','description','Cliente secreto',
  'account_id',:'aj','scope','personal','privacy','totals_only','status','expected')) as rs \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',88800,'occurred_on','2026-02-06','description','Cliente oculto',
  'account_id',:'aj','scope','personal','privacy','hidden','status','expected')) as ro \gset
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-02-01','2026-02-28') where id = :'rs' and masked and description is null and status = 'expected')::int, 1, 'só o total: mascarada, com status');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-02-01','2026-02-28') where id = :'ro')::int, 0, 'oculta não aparece');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-02-05'')', :'rs'), 'parceiro não confirma a minha');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-01-01','2026-12-31'))::int, 0, 'estranho não vê nada');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-02-05'')', :'rs'), 'estranho não confirma');
select pg_temp.as_none();
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-02-05'')', :'rs'), 'anônimo não confirma');
\echo RLS v0.7.1: todos os cenários passaram
