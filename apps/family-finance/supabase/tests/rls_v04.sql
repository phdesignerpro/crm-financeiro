\set ON_ERROR_STOP on
-- v0.4: Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','jo@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000a2','kim@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000a3','lia@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000a1'
\set K '00000000-0000-0000-0000-0000000000a2'
\set L '00000000-0000-0000-0000-0000000000a3'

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
select public.create_invitation(:'h','kim@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'J');
select id as cat from public.categories where household_id = :'h' and name = 'Mercado' \gset
select id as cat_inc from public.categories where household_id = :'h' and name = 'Salário' \gset

-- Orçamento familiar: visível aos dois
select public.set_budget(:'h','household',:'cat',date '2026-12-15',150000) as b1 \gset
select pg_temp.as_user(:'K');
select pg_temp.eq((select limit_amount from public.budgets where scope='household' and category_id=:'cat'), 150000::bigint, 'parceiro vê o orçamento familiar');
select pg_temp.eq((select month from public.budgets where id=:'b1'), date '2026-12-01', 'mês normalizado para o dia 1');
-- qualquer membro ajusta o orçamento familiar (decisão do casal), e o ajuste é auditado
select public.set_budget(:'h','household',:'cat',date '2026-12-20',170000);
select pg_temp.eq((select limit_amount from public.budgets where id=:'b1'), 170000::bigint, 'mesmo mês atualiza a linha existente');
select public.set_budget(:'h','household',:'cat',date '2027-02-01',200000);
select pg_temp.eq((select count(*) from public.budgets where scope='household' and category_id=:'cat')::int, 2, 'novo mês cria nova linha (histórico de ajustes)');
select public.set_budget(:'h','household',:'cat',date '2027-04-01',null);
select pg_temp.eq((select count(*) from public.budgets where scope='household' and category_id=:'cat' and limit_amount is null)::int, 1, 'limite nulo = remover limite a partir do mês');

-- Orçamento individual: privado
select public.set_budget(:'h','member',:'cat',date '2026-12-01',50000) as bk \gset
select pg_temp.eq((select count(*) from public.budgets where scope='member')::int, 1, 'dono vê o próprio orçamento individual');
select pg_temp.as_user(:'J');
select pg_temp.eq((select count(*) from public.budgets where scope='member')::int, 0, 'titular NÃO vê o orçamento individual do parceiro');
select public.set_budget(:'h','member',:'cat',date '2026-12-01',70000);
select pg_temp.eq((select limit_amount from public.budgets where scope='member'), 70000::bigint, 'cada um tem o seu (Jo vê só o dele)');
select pg_temp.eq((select count(*) from public.budgets where scope='member')::int, 1, 'um orçamento individual por pessoa');
select pg_temp.as_user(:'K');
select pg_temp.eq((select limit_amount from public.budgets where scope='member'), 50000::bigint, 'o de Kim não foi alterado por Jo');

-- Auditoria do orçamento individual é privada; a do familiar é do núcleo
select pg_temp.as_user(:'J');
select pg_temp.eq((select count(*) from public.audit_log where entity='budgets' and entity_id=:'bk')::int, 0, 'titular não vê auditoria do orçamento individual de Kim');
select pg_temp.eq((select count(*) from public.audit_log where entity='budgets' and entity_id=:'b1')::int > 0, true, 'auditoria do orçamento familiar visível ao núcleo');
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.audit_log where entity='budgets' and entity_id=:'bk')::int > 0, true, 'Kim vê a auditoria do próprio orçamento');

-- Validações e isolamento
select pg_temp.expect_fail(format('select public.set_budget(%L,''household'',%L,current_date,-1)', :'h', :'cat'), 'limite negativo');
select pg_temp.expect_fail(format('select public.set_budget(%L,''household'',%L,current_date,100)', :'h', :'cat_inc'), 'categoria de receita não tem orçamento');
select pg_temp.expect_fail(format('select public.set_budget(%L,''outro'',%L,current_date,100)', :'h', :'cat'), 'escopo inválido');
select pg_temp.expect_fail(format('insert into public.budgets(household_id,scope,category_id,month,limit_amount,created_by) values (%L,''household'',%L,date ''2026-01-01'',1,%L)', :'h', :'cat', :'K'), 'escrita direta bloqueada');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.budgets)::int, 0, 'outsider não vê orçamentos');
select pg_temp.expect_fail(format('select public.set_budget(%L,''household'',%L,current_date,100)', :'h', :'cat'), 'outsider não define orçamento');
-- categoria de outro núcleo
select public.create_household('Casa Lia') as h2 \gset
select id as cat2 from public.categories where household_id = :'h2' and name = 'Mercado' \gset
select pg_temp.expect_fail(format('select public.set_budget(%L,''household'',%L,current_date,100)', :'h', :'cat2'), 'categoria de outro núcleo');
select pg_temp.expect_fail(format('select public.set_budget(%L,''household'',%L,current_date,100)', :'h2', :'cat'), 'categoria do núcleo errado');

\echo 'RLS v0.4: todos os cenários passaram'
