\set ON_ERROR_STOP on
-- v0.11 (plano da meta): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000fa','jo13@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000fb','kim13@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000fc','lia13@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000fa'
\set K '00000000-0000-0000-0000-0000000000fb'
\set L '00000000-0000-0000-0000-0000000000fc'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v13') as h \gset
select public.create_invitation(:'h','kim13@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v13') as hl \gset

select pg_temp.as_user(:'J');
select public.create_goal(:'h','Viagem',1000000,null,'family') as gf \gset
select public.create_goal(:'h','Privada',500000,null,'personal') as gp \gset
select pg_temp.eq((select priority from public.goals where id = :'gf'), 'medium', 'prioridade padrão');
select pg_temp.eq((select planned_monthly from public.goals where id = :'gf'), 0::bigint, 'aporte planejado padrão');

select public.set_goal_plan(:'gf', 'high', 'travel', 80000);
select pg_temp.eq((select priority || '/' || category || '/' || planned_monthly from public.goals where id = :'gf'), 'high/travel/80000', 'plano salvo');
select pg_temp.expect_fail(format('select public.set_goal_plan(%L,''urgente'',''travel'',0)', :'gf'), 'prioridade inválida');
select pg_temp.expect_fail(format('select public.set_goal_plan(%L,''low'',''x'',0)', :'gf'), 'categoria inválida');
select pg_temp.expect_fail(format('select public.set_goal_plan(%L,''low'',''travel'',-1)', :'gf'), 'aporte negativo');

-- só o dono altera o plano, mesmo numa meta da família
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.goals where id = :'gf')::int, 1, 'Kim vê a meta da família');
select pg_temp.expect_fail(format('select public.set_goal_plan(%L,''low'',''other'',1)', :'gf'), 'outro membro não altera o plano');
select pg_temp.expect_fail(format('select public.set_goal_plan(%L,''low'',''other'',1)', :'gp'), 'não altera meta pessoal alheia');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.set_goal_plan(%L,''low'',''other'',1)', :'gf'), 'de fora não altera');
select pg_temp.as_user(:'J');
select pg_temp.eq((select priority from public.goals where id = :'gf'), 'high', 'plano intacto após tentativas');
\echo RLS v0.11: ok
