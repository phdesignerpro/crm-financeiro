\set ON_ERROR_STOP on
-- v0.9.1 (categorias): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000da','jo11@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000db','kim11@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000dc','lia11@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000da'
\set K '00000000-0000-0000-0000-0000000000db'
\set L '00000000-0000-0000-0000-0000000000dc'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v11') as h \gset
select public.create_invitation(:'h','kim11@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v11') as hl \gset
select public.create_account(:'hl','Conta Lia','checking',0,date '2026-01-01') as al \gset
select id as c_lia from public.categories where household_id = :'hl' and name = 'Lazer' and parent_id is null \gset

select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',100000,date '2026-01-01') as aj \gset
select id as c_lazer from public.categories where household_id = :'h' and name = 'Lazer' and parent_id is null \gset
select id as c_rest from public.categories where household_id = :'h' and name = 'Restaurantes' and parent_id is null \gset
select id as c_sal from public.categories where household_id = :'h' and name = 'Salário' \gset

-- criar
select public.create_category(:'h', null, '  Pets ', 'expense') as c_pets \gset
select pg_temp.eq((select name from public.categories where id = :'c_pets'), 'Pets', 'cria e apara o nome');
select public.create_category(:'h', :'c_pets', 'Veterinário', 'expense') as c_vet \gset
select pg_temp.expect_fail(format('select public.create_category(%L,null,''pets'',''expense'')', :'h'), 'nome duplicado (sem diferenciar maiúsculas)');
select pg_temp.expect_fail(format('select public.create_category(%L,%L,''Sub da sub'',''expense'')', :'h', :'c_vet'), 'subcategoria de subcategoria');
select pg_temp.expect_fail(format('select public.create_category(%L,%L,''X'',''income'')', :'h', :'c_pets'), 'tipo diferente do da categoria-mãe');
select pg_temp.expect_fail(format('select public.create_category(%L,null,'''','' expense'')', :'h'), 'nome vazio');
select pg_temp.expect_fail(format('select public.create_category(%L,%L,''X'',''expense'')', :'h', :'c_lia'), 'categoria-mãe de outro núcleo');

-- renomear (inclusive categoria padrão)
select public.rename_category(:'c_lazer', 'Diversão');
select pg_temp.eq((select name from public.categories where id = :'c_lazer'), 'Diversão', 'renomeia categoria padrão');
select pg_temp.expect_fail(format('select public.rename_category(%L, ''restaurantes'')', :'c_lazer'), 'renomear para nome que já existe');
select pg_temp.as_user(:'K');
select public.rename_category(:'c_pets', 'Animais');
select pg_temp.eq((select name from public.categories where id = :'c_pets'), 'Animais', 'o outro membro também renomeia');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.rename_category(%L,''Hack'')', :'c_pets'), 'de fora não renomeia');
select pg_temp.expect_fail(format('select public.create_category(%L,null,''Hack'',''expense'')', :'h'), 'de fora não cria');
select pg_temp.expect_fail(format('select public.merge_category(%L,%L)', :'c_pets', :'c_rest'), 'de fora não junta');
select pg_temp.expect_fail(format('select public.delete_category(%L)', :'c_pets'), 'de fora não exclui');

-- lançamentos para juntar / trocar em lote
select pg_temp.as_user(:'J');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',1000,'occurred_on','2026-11-10','description','a','account_id',:'aj','scope','personal','category_id',:'c_pets')) as t1 \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',2000,'occurred_on','2026-11-11','description','b','account_id',:'aj','scope','personal','category_id',:'c_vet')) as t2 \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',3000,'occurred_on','2026-11-12','description','c','account_id',:'aj','scope','personal')) as t3 \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',9000,'occurred_on','2026-11-13','description','sal','account_id',:'aj','scope','personal')) as t4 \gset
select public.set_budget(:'h','household',:'c_pets','2026-11-01',50000);
select public.set_budget(:'h','household',:'c_rest','2026-11-01',70000);
select public.set_budget(:'h','household',:'c_pets','2026-12-01',60000);
select public.set_category_class(:'h', :'c_pets', 'superfluous');

select pg_temp.expect_fail(format('select public.delete_category(%L)', :'c_pets'), 'não exclui categoria com subcategoria/uso');
select pg_temp.expect_fail(format('select public.merge_category(%L,%L)', :'c_pets', :'c_rest'), 'não junta categoria que tem subcategorias');
select pg_temp.expect_fail(format('select public.merge_category(%L,%L)', :'c_vet', :'c_sal'), 'não junta tipos diferentes');
select pg_temp.expect_fail(format('select public.merge_category(%L,%L)', :'c_vet', :'c_vet'), 'não junta consigo mesma');
select pg_temp.expect_fail(format('select public.merge_category(%L,%L)', :'c_vet', :'c_lia'), 'não junta com categoria de outro núcleo');

-- junta Veterinário -> Restaurantes (apenas para testar o movimento)
select pg_temp.eq(public.merge_category(:'c_vet', :'c_rest'), 1, 'devolve quantos lançamentos moveu');
select pg_temp.eq((select category_id from public.transactions where id = :'t2'), :'c_rest'::uuid, 'lançamento foi para o destino');
select pg_temp.eq((select count(*) from public.categories where id = :'c_vet')::int, 0, 'categoria de origem some');
-- agora Animais (sem filhos) -> Restaurantes: orçamento de nov conflita (o do destino prevalece), o de dez migra
select pg_temp.eq(public.merge_category(:'c_pets', :'c_rest'), 1, 'junta categoria que ficou sem filhos');
select pg_temp.eq((select limit_amount from public.budgets where category_id = :'c_rest' and month = '2026-11-01')::int, 70000, 'orçamento do destino prevalece no conflito');
select pg_temp.eq((select limit_amount from public.budgets where category_id = :'c_rest' and month = '2026-12-01')::int, 60000, 'orçamento sem conflito migra');
select pg_temp.eq((select count(*) from public.budgets where category_id = :'c_pets')::int, 0, 'nenhum orçamento órfão');
select pg_temp.eq((select count(*) from public.category_classes)::int, 0, 'classificação da origem é descartada');

-- excluir categoria sem uso
select public.create_category(:'h', null, 'Temporária', 'expense') as c_tmp \gset
select public.delete_category(:'c_tmp');
select pg_temp.eq((select count(*) from public.categories where id = :'c_tmp')::int, 0, 'exclui categoria sem uso');

-- troca em lote
select pg_temp.eq(public.set_transactions_category(array[:'t1'::uuid, :'t2'::uuid, :'t3'::uuid], :'c_lazer'), 3, 'troca em lote');
select pg_temp.eq((select count(*) from public.transactions where category_id = :'c_lazer')::int, 3, 'todas na nova categoria');
select pg_temp.eq(public.set_transactions_category(array[:'t3'::uuid, :'t4'::uuid], :'c_lazer'), 1, 'receita é ignorada ao aplicar categoria de despesa');
select pg_temp.eq((select category_id from public.transactions where id = :'t4') is null, true, 'receita ficou como estava');
select pg_temp.eq(public.set_transactions_category(array[:'t1'::uuid], null), 1, 'limpa a categoria');
select pg_temp.expect_fail(format('select public.set_transactions_category(array[%L]::uuid[], %L)', :'t1', :'c_lia'), 'categoria de outro núcleo');
select pg_temp.expect_fail('select public.set_transactions_category(array[]::uuid[], null)', 'seleção vazia');
select pg_temp.as_user(:'K');
select pg_temp.eq(public.set_transactions_category(array[:'t2'::uuid], :'c_rest'), 0, 'não altera lançamento pessoal alheio');
select pg_temp.as_user(:'L');
select pg_temp.eq(public.set_transactions_category(array[:'t2'::uuid], null), 0, 'de fora não altera nada');
select pg_temp.as_none();
select pg_temp.eq(public.set_transactions_category(array[:'t2'::uuid], null), 0, 'anônimo não altera nada');
select pg_temp.eq((select category_id from public.transactions where id = :'t2'), :'c_lazer'::uuid, 'categoria do lançamento intacta');
\echo RLS v0.9.1: todos os cenários passaram
