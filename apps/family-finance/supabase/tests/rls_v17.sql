\set ON_ERROR_STOP on
-- v1.3 (contagem do cartão): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000004a','jo17@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000004b','kim17@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-00000000004c','lia17@ex.com','{}');
\set J '00000000-0000-0000-0000-00000000004a'
\set K '00000000-0000-0000-0000-00000000004b'
\set L '00000000-0000-0000-0000-00000000004c'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v17') as h \gset
select public.create_invitation(:'h','kim17@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v17') as hl \gset

select pg_temp.as_user(:'J');
select pg_temp.eq((select count(*) from public.user_prefs)::int, 0, 'sem linha = padrão (o app usa a data da compra)');
select public.set_card_month_basis(:'h','purchase');
select pg_temp.eq((select card_month_basis from public.user_prefs where household_id=:'h'),'purchase','preferência salva');
select public.set_card_month_basis(:'h','due');
select pg_temp.eq((select card_month_basis from public.user_prefs where household_id=:'h'),'due','preferência trocada (upsert)');
select pg_temp.eq((select count(*) from public.user_prefs where household_id=:'h')::int, 1, 'uma linha por pessoa');
select pg_temp.expect_fail(format('select public.set_card_month_basis(%L,%L)',:'h','qualquer'),'valor inválido');

-- cada pessoa só enxerga a própria preferência
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.user_prefs)::int, 0, 'parceiro não lê a preferência alheia');
select public.set_card_month_basis(:'h','purchase');
select pg_temp.eq((select card_month_basis from public.user_prefs where household_id=:'h'),'purchase','parceiro tem a sua');
select pg_temp.as_user(:'J');
select pg_temp.eq((select card_month_basis from public.user_prefs where household_id=:'h'),'due','a de Jo não mudou');
select pg_temp.expect_fail(format('update public.user_prefs set card_month_basis=%L','purchase'),'sem update direto');
select pg_temp.expect_fail(format('insert into public.user_prefs(household_id,user_id,card_month_basis) values (%L,%L,%L)',:'h',:'J','purchase'),'sem insert direto');

-- de fora não grava no núcleo alheio nem lê
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.set_card_month_basis(%L,%L)',:'h','due'),'de fora não grava em núcleo alheio');
select pg_temp.eq((select count(*) from public.user_prefs)::int, 0, 'de fora não lê preferências');
\echo RLS v1.3: ok
