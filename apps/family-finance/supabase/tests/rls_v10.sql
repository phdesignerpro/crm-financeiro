\set ON_ERROR_STOP on
-- v0.9 (assistente): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000ca','jo10@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000cb','kim10@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000cc','lia10@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000ca'
\set K '00000000-0000-0000-0000-0000000000cb'
\set L '00000000-0000-0000-0000-0000000000cc'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v10') as h \gset
select public.create_invitation(:'h','kim10@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v10') as hl \gset

select pg_temp.as_user(:'J');
select id as cat_lazer from public.categories where household_id = :'h' and name = 'Lazer' and parent_id is null \gset
select id as cat_sal from public.categories where household_id = :'h' and name = 'Salário' \gset
select public.set_category_class(:'h', :'cat_lazer', 'essential');
select pg_temp.eq((select spending_class from public.category_classes where category_id = :'cat_lazer'), 'essential', 'classe gravada');
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.category_classes)::int, 1, 'o outro membro do núcleo vê a classificação');
select public.set_category_class(:'h', :'cat_lazer', 'superfluous');
select pg_temp.eq((select spending_class from public.category_classes where category_id = :'cat_lazer'), 'superfluous', 'qualquer membro ajusta (substitui, sem duplicar)');
select pg_temp.eq((select count(*) from public.category_classes)::int, 1, 'uma linha por categoria');
select pg_temp.expect_fail(format('select public.set_category_class(%L,%L,''banana'')', :'h', :'cat_lazer'), 'classe inválida');
select pg_temp.expect_fail(format('select public.set_category_class(%L,%L,''essential'')', :'h', :'cat_sal'), 'categoria de receita não é classificável');
select pg_temp.expect_fail('insert into public.category_classes(household_id, category_id, spending_class, updated_by) values (''' || :'h' || ''', ''' || :'cat_lazer' || ''', ''essential'', ''' || :'K' || ''')', 'escrita direta negada');

select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.category_classes)::int, 0, 'quem é de fora não vê a classificação');
select pg_temp.expect_fail(format('select public.set_category_class(%L,%L,''essential'')', :'h', :'cat_lazer'), 'de fora não altera');
select pg_temp.expect_fail(format('select public.set_category_class(%L,%L,''essential'')', :'hl', :'cat_lazer'), 'categoria de outro núcleo recusada');
select pg_temp.as_none();
select pg_temp.expect_fail(format('select public.set_category_class(%L,%L,''essential'')', :'h', :'cat_lazer'), 'anônimo não altera');

select pg_temp.as_user(:'J');
select public.set_category_class(:'h', :'cat_lazer', null);
select pg_temp.eq((select count(*) from public.category_classes)::int, 0, 'nulo volta ao padrão do app');

-- cota do assistente
select public.reserve_ai_call(:'h','assistant','m',1) as q1 \gset
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''assistant'',''m'',1)', :'h'), 'segunda pergunta acima do teto');
select public.finish_ai_call(:'q1', false, 0, 0);
select public.reserve_ai_call(:'h','assistant','m',1) as q2 \gset
select pg_temp.eq((select count(*) from public.ai_usage where feature = 'assistant' and status <> 'failed')::int, 1, 'falha devolve a vaga');
select public.finish_ai_call(:'q2', true, 900, 200);
select pg_temp.as_user(:'K');
select public.reserve_ai_call(:'h','assistant','m',1);
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''outra'',''m'',5)', :'h'), 'recurso desconhecido continua recusado');
\echo RLS v0.9: todos os cenários passaram
