\set ON_ERROR_STOP on
-- v0.10 (excluir parcelas): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000ea','jo12@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000eb','kim12@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000ec','lia12@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000ea'
\set K '00000000-0000-0000-0000-0000000000eb'
\set L '00000000-0000-0000-0000-0000000000ec'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v12') as h \gset
select public.create_invitation(:'h','kim12@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v12') as hl \gset

select pg_temp.as_user(:'J');
select public.create_card(:'h','Cartão Jo',1500000,25,2,0) as cj \gset
-- compra em 4 parcelas; pega o id de cada parcela
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',40000,'occurred_on','2026-11-05','description','TV','card_id',:'cj','scope','personal','installments',4)) as t1 \gset
select id as p1 from public.transactions where installment_plan_id = (select installment_plan_id from public.transactions where id = :'t1') and installment_number = 1 \gset
select id as p2 from public.transactions where installment_plan_id = (select installment_plan_id from public.transactions where id = :'t1') and installment_number = 2 \gset
select id as p3 from public.transactions where installment_plan_id = (select installment_plan_id from public.transactions where id = :'t1') and installment_number = 3 \gset
select id as p4 from public.transactions where installment_plan_id = (select installment_plan_id from public.transactions where id = :'t1') and installment_number = 4 \gset
select pg_temp.eq((select count(*) from public.transactions where installment_plan_id = (select installment_plan_id from public.transactions where id = :'p1') and deleted_at is null)::int, 4, 'compra gerou 4 parcelas');

-- validações
select pg_temp.expect_fail(format('select public.delete_installments(%L,''xx'')', :'p1'), 'escopo inválido');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.delete_installments(%L,''all'')', :'p1'), 'de fora não exclui parcelas');
select pg_temp.expect_fail(format('select public.restore_installments(%L)', :'p1'), 'de fora não restaura');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.delete_installments(%L,''all'')', :'p1'), 'outro membro não exclui parcelas pessoais do Jo');

select pg_temp.as_user(:'J');
-- só esta
select pg_temp.eq(public.delete_installments(:'p2','this'), 1, 'só esta: 1 linha');
select pg_temp.eq((select count(*) from public.transactions where id in (:'p1',:'p3',:'p4') and deleted_at is null)::int, 3, 'só esta: as outras ficam');
-- esta e as próximas, a partir da 3
select pg_temp.eq(public.delete_installments(:'p3','future'), 2, 'esta e próximas: 3 e 4');
select pg_temp.eq((select count(*) from public.transactions where id = :'p1' and deleted_at is null)::int, 1, 'esta e próximas: a 1 fica');
-- desfazer o lote da 3 não revive a 2 (excluída antes, em outro instante)
select pg_temp.eq(public.restore_installments(:'p3'), 2, 'desfazer restaura só o lote');
select pg_temp.eq((select count(*) from public.transactions where id = :'p2')::int, 0, 'a parcela 2 continua excluída (invisível)');
select pg_temp.eq((select count(*) from public.transactions where id in (:'p3',:'p4') and deleted_at is null)::int, 2, '3 e 4 voltaram');
-- toda a compra
select pg_temp.eq(public.delete_installments(:'p4','all'), 3, 'toda a compra: as 3 que restavam');
select pg_temp.eq((select count(*) from public.transactions where installment_plan_id = (select installment_plan_id from public.transactions where id = :'p1') and deleted_at is null)::int, 0, 'compra inteira excluída');
select pg_temp.eq(public.restore_installments(:'p1'), 3, 'desfazer a compra inteira restaura o lote (não a 2)');
-- lançamento sem plano: escopo é ignorado
select public.create_account(:'h','Conta Jo','checking',0,date '2026-01-01') as aj \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',500,'occurred_on','2026-11-06','description','avulso','account_id',:'aj','scope','personal')) as t9 \gset
select pg_temp.eq(public.delete_installments(:'t9','all'), 1, 'sem plano: só ele');
select pg_temp.eq(public.restore_installments(:'t9'), 1, 'sem plano: restaura');
\echo RLS v0.10: ok
