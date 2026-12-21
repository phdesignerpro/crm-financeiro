\set ON_ERROR_STOP on
-- v0.7: Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1','jo7@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000d2','kim7@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000d3','lia7@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000d1'
\set K '00000000-0000-0000-0000-0000000000d2'
\set L '00000000-0000-0000-0000-0000000000d3'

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
select public.create_invitation(:'h','kim7@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',0,date '2026-12-01') as aj \gset
select public.create_card(:'h','Cartão Jo',500000,25,2,0) as cj \gset
select id as cat from public.categories where household_id = :'h' and name = 'Mercado' \gset
select pg_temp.as_user(:'K');
select public.create_account(:'h','Conta Kim','checking',0,date '2026-12-01') as ak \gset
select pg_temp.as_user(:'J');

-- ===== Controle de custo: reserva atômica com teto mensal =====
select public.reserve_ai_call(:'h','receipt','modelo-x',2) as u1 \gset
select public.reserve_ai_call(:'h','receipt','modelo-x',2) as u2 \gset
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''receipt'',''modelo-x'',2)', :'h'), 'terceira leitura acima do teto');
select public.finish_ai_call(:'u1', false, 0, 0);   -- falhou: vaga devolvida
select public.reserve_ai_call(:'h','receipt','modelo-x',2) as u3 \gset
select pg_temp.eq((select count(*) from public.ai_usage where status <> 'failed')::int, 2, 'falha não conta no teto');
select public.finish_ai_call(:'u2', true, 1500, 200);
select pg_temp.eq((select input_tokens from public.ai_usage where id = :'u2'), 1500, 'tokens registrados');
select pg_temp.expect_fail(format('select public.finish_ai_call(%L, true, 1, 1)', :'u2'), 'finalizar duas vezes');
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''receipt'',''m'',0)', :'h'), 'teto zero');
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''receipt'',''m'',5000)', :'h'), 'teto absurdo');
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''outra'',''m'',5)', :'h'), 'recurso desconhecido');
-- cada pessoa tem o seu teto; uso é privado
select pg_temp.as_user(:'K');
select public.reserve_ai_call(:'h','receipt','modelo-x',2);
select pg_temp.eq((select count(*) from public.ai_usage)::int, 1, 'Kim vê só o próprio uso');
select pg_temp.expect_fail(format('select public.finish_ai_call(%L, true, 1, 1)', :'u3'), 'finalizar reserva de outra pessoa');
select pg_temp.expect_fail(format('insert into public.ai_usage(household_id,user_id,feature,model) values (%L,%L,''receipt'',''x'')', :'h', :'K'), 'escrita direta em ai_usage bloqueada');
select pg_temp.as_user(:'J');

-- ===== Nota: criar lançamento novo =====
create or replace function pg_temp.sp(h text, sha text, mode text, extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object('household_id', h, 'image_sha256', sha, 'merchant', 'Mercado Central', 'purchased_on', '2026-12-10', 'total', 8990,
    'items', '[{"description":"Arroz","amount":2500},{"description":"Feijão","amount":6490}]'::jsonb, 'model', 'modelo-x', 'mode', mode) || extra $$;
\set SHA1 '1111111111111111111111111111111111111111111111111111111111111111'
\set SHA2 '2222222222222222222222222222222222222222222222222222222222222222'
\set SHA3 '3333333333333333333333333333333333333333333333333333333333333333'
select public.save_receipt(pg_temp.sp(:'h', :'SHA1', 'create', jsonb_build_object('transaction', jsonb_build_object(
  'household_id', :'h', 'kind','expense','amount',8990,'occurred_on','2026-12-10','description','Mercado Central','category_id',:'cat',
  'account_id',:'aj','installments',1,'scope','personal','privacy','detail')))) as r1 \gset
select pg_temp.eq((select origin from public.transactions where id = (:'r1'::jsonb->>'transaction_id')::uuid), 'receipt', 'lançamento criado pela nota tem origem receipt');
select pg_temp.eq((select count(*) from public.receipts)::int, 1, 'nota gravada');
select pg_temp.eq((select jsonb_array_length(items) from public.receipts), 2, 'itens guardados');
select pg_temp.eq((select -sum(case when kind='expense' then amount else -amount end)::bigint from public.transactions where account_id=:'aj'), -8990::bigint, 'saldo reflete a despesa');
-- Mesma foto de novo: barrada (não gasta IA nem duplica)
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA1', 'create', jsonb_build_object('transaction', jsonb_build_object(
  'household_id', :'h','kind','expense','amount',8990,'occurred_on','2026-12-10','description','x','account_id',:'aj','installments',1,'scope','personal')))), 'mesma foto duas vezes');
select pg_temp.eq((select count(*) from public.transactions where description='x')::int, 0, 'tentativa rejeitada não deixou lançamento');
-- Valor da nota precisa bater com o do lançamento criado; só despesa
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA2', 'create', jsonb_build_object('transaction', jsonb_build_object(
  'household_id', :'h','kind','expense','amount',1,'occurred_on','2026-12-10','description','y','account_id',:'aj','installments',1,'scope','personal')))), 'total diferente do lançamento');
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA2', 'create', jsonb_build_object('transaction', jsonb_build_object(
  'household_id', :'h','kind','income','amount',8990,'occurred_on','2026-12-10','description','y','account_id',:'aj','installments',1,'scope','personal')))), 'nota não cria receita');
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA2', 'create', jsonb_build_object('transaction', jsonb_build_object(
  'household_id', :'h','kind','expense','amount',8990,'occurred_on','2026-12-10','description','y','account_id',:'ak','installments',1,'scope','personal')))), 'não cria na conta de outra pessoa');
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', 'xyz', 'create', '{}')), 'sha inválido');

-- ===== Nota: vincular a lançamento existente =====
select public.create_transaction(jsonb_build_object('household_id', :'h','kind','expense','amount',8990,'occurred_on','2026-12-11','description','COMPRA CARTAO',
  'account_id',:'aj','installments',1,'scope','personal','privacy','detail')) as t2 \gset
select public.save_receipt(pg_temp.sp(:'h', :'SHA2', 'link', jsonb_build_object('transaction_id', :'t2', 'category_id', :'cat'))) as r2 \gset
select pg_temp.eq((select category_id from public.transactions where id = :'t2'::uuid), :'cat'::uuid, 'vincular completa a categoria que faltava');
select pg_temp.eq((select description from public.transactions where id = :'t2'::uuid), 'COMPRA CARTAO', 'vincular não reescreve a descrição');
select pg_temp.eq((select count(*) from public.transactions where account_id = :'aj' and deleted_at is null)::int, 2, 'vincular não cria lançamento novo');
-- um lançamento só tem uma nota
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA3', 'link', jsonb_build_object('transaction_id', :'t2'))), 'segunda nota no mesmo lançamento');
-- não vincula a lançamento de outra pessoa, nem excluído, nem receita
select pg_temp.as_user(:'K');
select public.create_transaction(jsonb_build_object('household_id', :'h','kind','expense','amount',8990,'occurred_on','2026-12-11','description','Do Kim',
  'account_id',:'ak','installments',1,'scope','personal','privacy','detail')) as tk \gset
select pg_temp.as_user(:'J');
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA3', 'link', jsonb_build_object('transaction_id', :'tk'))), 'vincular ao lançamento de outra pessoa');
select public.create_transaction(jsonb_build_object('household_id', :'h','kind','income','amount',8990,'occurred_on','2026-12-11','description','Receita',
  'account_id',:'aj','installments',1,'scope','personal','privacy','detail')) as ti \gset
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA3', 'link', jsonb_build_object('transaction_id', :'ti'))), 'vincular a receita');
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA3', 'xx', '{}')), 'modo inválido');

-- ===== Privacidade =====
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.receipts)::int, 0, 'parceiro NÃO vê as notas (itens) de Jo');
select pg_temp.expect_fail(format('select public.delete_receipt(%L)', (:'r1'::jsonb->>'receipt_id')), 'apagar nota de outra pessoa');
select pg_temp.expect_fail(format('insert into public.receipts(household_id,owner_id,image_sha256,merchant,purchased_on,total_amount,model,transaction_id) values (%L,%L,repeat(''4'',64),''x'',date ''2026-12-01'',1,''m'',%L)', :'h', :'K', :'tk'), 'escrita direta em receipts bloqueada');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.receipts)::int + (select count(*) from public.ai_usage)::int, 0, 'outsider não vê notas nem uso');
select pg_temp.expect_fail(format('select public.save_receipt(%L::jsonb)', pg_temp.sp(:'h', :'SHA3', 'link', jsonb_build_object('transaction_id', :'t2'))), 'outsider não grava nota');
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''receipt'',''m'',5)', :'h'), 'outsider não reserva IA');

-- ===== Apagar a nota preserva o lançamento =====
select pg_temp.as_user(:'J');
select public.delete_receipt((:'r1'::jsonb->>'receipt_id')::uuid);
select pg_temp.eq((select count(*) from public.receipts)::int, 1, 'nota apagada');
select pg_temp.eq((select count(*) from public.transactions where id = (:'r1'::jsonb->>'transaction_id')::uuid and deleted_at is null)::int, 1, 'lançamento continua');
select public.save_receipt(pg_temp.sp(:'h', :'SHA1', 'link', jsonb_build_object('transaction_id', (:'r1'::jsonb->>'transaction_id')))) ;
select pg_temp.eq((select count(*) from public.receipts)::int, 2, 'depois de apagar é possível registrar a mesma foto de novo');

\echo 'RLS v0.7: todos os cenários passaram'
