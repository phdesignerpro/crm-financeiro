\set ON_ERROR_STOP on
-- v0.12 (reserva de emergência): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000002a','jo15@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000002b','kim15@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-00000000002c','lia15@ex.com','{}');
\set J '00000000-0000-0000-0000-00000000002a'
\set K '00000000-0000-0000-0000-00000000002b'
\set L '00000000-0000-0000-0000-00000000002c'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v15') as h \gset
select public.create_invitation(:'h','kim15@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v15') as hl \gset

select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',100000,date '2026-01-01') as aj \gset
select public.create_asset(:'h','Tesouro Selic','asset','fixed_income','personal','detail',1000000,current_date) as ta \gset
select public.create_asset(:'h','Financiamento','debt','financing','personal','detail',500000,current_date) as td \gset

-- marcar
select pg_temp.eq((select is_reserve from public.accounts where id = :'aj'), false, 'conta começa fora da reserva');
select public.set_account_reserve(:'aj', true);
select pg_temp.eq((select is_reserve from public.accounts where id = :'aj'), true, 'conta marcada');
select public.set_asset_reserve(:'ta', true);
select pg_temp.eq((select is_reserve from public.assets where id = :'ta'), true, 'investimento marcado');
select pg_temp.expect_fail(format('select public.set_asset_reserve(%L, true)', :'td'), 'dívida não pode ser reserva');
select public.set_account_reserve(:'aj', false);
select pg_temp.eq((select is_reserve from public.accounts where id = :'aj'), false, 'conta desmarcada');

-- só o dono marca
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.set_account_reserve(%L, true)', :'aj'), 'outro membro não marca conta alheia');
select pg_temp.expect_fail(format('select public.set_asset_reserve(%L, false)', :'ta'), 'outro membro não desmarca item alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.set_account_reserve(%L, true)', :'aj'), 'de fora não marca conta');
select pg_temp.expect_fail(format('select public.set_asset_reserve(%L, true)', :'ta'), 'de fora não marca item');

-- configuração: por pessoa, só a própria é lida
select pg_temp.as_user(:'J');
select public.set_reserve_settings(:'h', 9, 450000, 80000, '  Tesouro Selic ');
select pg_temp.eq((select target_months from public.reserve_settings where household_id = :'h'), 9::smallint, 'meta salva');
select pg_temp.eq((select location from public.reserve_settings where household_id = :'h'), 'Tesouro Selic', 'local sem espaços sobrando');
select public.set_reserve_settings(:'h', 3, null, 0, null);
select pg_temp.eq((select essential_monthly from public.reserve_settings where household_id = :'h'), null::bigint, 'custo essencial nulo = usar a média');
select pg_temp.eq((select count(*) from public.reserve_settings where household_id = :'h')::int, 1, 'upsert: uma linha por pessoa');
select pg_temp.expect_fail(format('select public.set_reserve_settings(%L, 4, null, 0, null)', :'h'), 'meta inválida');
select pg_temp.expect_fail(format('select public.set_reserve_settings(%L, 6, -1, 0, null)', :'h'), 'custo negativo');
select pg_temp.expect_fail(format('select public.set_reserve_settings(%L, 6, null, -5, null)', :'h'), 'aporte negativo');
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.reserve_settings where household_id = :'h')::int, 0, 'Kim não lê a configuração do Jo');
select public.set_reserve_settings(:'h', 12, null, 10000, null);
select pg_temp.eq((select count(*) from public.reserve_settings where household_id = :'h')::int, 1, 'Kim vê só a própria');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.set_reserve_settings(%L, 6, null, 0, null)', :'h'), 'de fora não grava configuração');
select pg_temp.eq((select count(*) from public.reserve_settings where household_id = :'h')::int, 0, 'de fora não lê configuração');
\echo RLS v0.12: ok
