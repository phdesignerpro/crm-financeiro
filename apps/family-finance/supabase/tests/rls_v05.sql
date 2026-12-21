\set ON_ERROR_STOP on
-- v0.5: Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000b1','jo5@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000b2','kim5@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000b3','lia5@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000b1'
\set K '00000000-0000-0000-0000-0000000000b2'
\set L '00000000-0000-0000-0000-0000000000b3'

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
select public.create_invitation(:'h','kim5@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',0,date '2026-12-01') as aj \gset
select public.create_card(:'h','Cartão Jo',500000,25,2,0) as cj \gset
select id as cat from public.categories where household_id = :'h' and name = 'Mercado' \gset
select pg_temp.as_user(:'K');
select public.create_account(:'h','Conta Kim','checking',0,date '2026-12-01') as ak \gset
select pg_temp.as_user(:'J');

-- helper de payload
create or replace function pg_temp.payload(h text, tgt text, tid text, sc text, items jsonb, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('household_id', h, 'source', 'ofx', 'file_name', 'extrato.ofx', 'file_sha256', repeat('a',64),
         tgt, tid, 'scope', sc, 'items', items) || extra $$;

\set ITEMS '[{"kind":"expense","amount":4590,"occurred_on":"2026-12-03","description":"MERCADO","category_id":null,"key":"k1"},{"kind":"income","amount":350000,"occurred_on":"2026-12-05","description":"SALARIO","category_id":null,"key":"k2"}]'

-- Importação básica em conta própria
select public.import_transactions(pg_temp.payload(:'h','account_id',:'aj','personal',:'ITEMS'::jsonb)) as r1 \gset
select pg_temp.eq((:'r1'::jsonb->>'imported')::int, 2, 'importou as 2 linhas');
select pg_temp.eq((select count(*) from public.transactions where origin='import')::int, 2, 'linhas gravadas com origem import');
select pg_temp.eq((select count(*) from public.transactions where import_batch_id is not null)::int, 2, 'ligadas ao lote');
select pg_temp.eq((select sum(case when kind='expense' then -amount else amount end)::bigint from public.transactions where account_id=:'aj'), 345410::bigint, 'saldo reflete as linhas');
select pg_temp.eq((select beneficiary from public.transactions where import_key='k1'), :'J'::uuid, 'pessoal: beneficiário é quem importou');

-- Idempotência: reimportar o mesmo arquivo não duplica nada
select public.import_transactions(pg_temp.payload(:'h','account_id',:'aj','personal',:'ITEMS'::jsonb)) as r2 \gset
select pg_temp.eq((:'r2'::jsonb->>'imported')::int, 0, 'reimportação não importa nada');
select pg_temp.eq((:'r2'::jsonb->>'duplicates')::int, 2, 'reimportação conta 2 duplicadas');
select pg_temp.eq((:'r2'::jsonb->>'batch_id') is null, true, 'sem lote vazio');
select pg_temp.eq((select count(*) from public.import_batches)::int, 1, 'só 1 lote registrado');
select pg_temp.eq((select count(*) from public.transactions where origin='import')::int, 2, 'continua com 2 lançamentos');
-- arquivo parcialmente novo: só a linha nova entra
select public.import_transactions(pg_temp.payload(:'h','account_id',:'aj','personal',
  '[{"kind":"expense","amount":4590,"occurred_on":"2026-12-03","description":"MERCADO","key":"k1"},{"kind":"expense","amount":999,"occurred_on":"2026-12-06","description":"CAFE","key":"k3"}]'::jsonb)) as r3 \gset
select pg_temp.eq((:'r3'::jsonb->>'imported')::int, 1, 'só a linha nova entra');
select pg_temp.eq((:'r3'::jsonb->>'duplicates')::int, 1, 'a antiga conta como duplicada');
select pg_temp.eq((select imported from public.import_batches where id = (:'r3'::jsonb->>'batch_id')::uuid), 1, 'lote registra contagens');

-- Desfazer: some do saldo, e pode reimportar
select public.undo_import((:'r1'::jsonb->>'batch_id')::uuid) as undone \gset
select pg_temp.eq(:'undone'::int, 2, 'desfazer exclui as linhas do lote');
select pg_temp.eq((select count(*) from public.transactions where import_key in ('k1','k2') and deleted_at is null)::int, 0, 'linhas do lote excluídas');
select pg_temp.expect_fail(format('select public.undo_import(%L)', (:'r1'::jsonb->>'batch_id')), 'desfazer duas vezes');
select public.import_transactions(pg_temp.payload(:'h','account_id',:'aj','personal',:'ITEMS'::jsonb)) as r4 \gset
select pg_temp.eq((:'r4'::jsonb->>'imported')::int, 2, 'depois de desfazer é possível importar de novo');

-- Mesma chave em outra conta não conflita (chave é por conta/cartão)
select pg_temp.as_user(:'K');
select public.import_transactions(pg_temp.payload(:'h','account_id',:'ak','personal',:'ITEMS'::jsonb)) as r5 \gset
select pg_temp.eq((:'r5'::jsonb->>'imported')::int, 2, 'mesma chave em outra conta é outra linha');

-- Cartão: só despesas; e só o dono
select pg_temp.as_user(:'J');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','card_id',:'cj','personal',:'ITEMS'::jsonb)), 'receita em cartão');
select public.import_transactions(pg_temp.payload(:'h','card_id',:'cj','personal','[{"kind":"expense","amount":1000,"occurred_on":"2026-12-03","description":"LOJA","key":"c1"}]'::jsonb)) as r6 \gset
select pg_temp.eq((:'r6'::jsonb->>'imported')::int, 1, 'importa despesa no cartão próprio');
select pg_temp.eq((select card_id from public.transactions where import_key='c1'), :'cj'::uuid, 'gravou no cartão');

-- Privacidade da importação: lote é pessoal, linhas pessoais seguem a regra de máscara
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.import_batches)::int, 1, 'Kim vê só o próprio lote');
select pg_temp.eq((select count(*) from public.import_batches where owner_id = :'J')::int, 0, 'Kim NÃO vê lotes de Jo');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2026-12-01', date '2026-12-31') where masked and description is null)::int > 0, true, 'linhas pessoais de Jo chegam mascaradas (totais)');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2026-12-01', date '2026-12-31') where description = 'LOJA')::int, 0, 'descrição importada não vaza');

-- Privacidade escolhida na importação vale: oculto não chega ao parceiro
select pg_temp.as_user(:'J');
select public.import_transactions(pg_temp.payload(:'h','account_id',:'aj','personal','[{"kind":"expense","amount":7777,"occurred_on":"2026-12-09","description":"SEGREDO","key":"s1"}]'::jsonb, '{"privacy":"hidden"}')) as r7 \gset
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2026-12-01', date '2026-12-31') where amount = 7777)::int, 0, 'importação oculta não chega ao parceiro');
select pg_temp.as_user(:'J');
select pg_temp.eq((select privacy from public.transactions where import_key='s1'), 'hidden', 'privacidade escolhida foi gravada');

-- Família: divisão obrigatória e deve somar 100%
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','family','[{"kind":"expense","amount":100,"occurred_on":"2026-12-09","description":"X","key":"f0"}]'::jsonb)), 'família sem divisão');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','family','[{"kind":"expense","amount":100,"occurred_on":"2026-12-09","description":"X","key":"f0"}]'::jsonb, jsonb_build_object('split_bps', jsonb_build_object(:'J', 6000, :'K', 3000)))), 'divisão que não soma 100%');
select pg_temp.eq((select count(*) from public.transactions where import_key='f0')::int, 0, 'falha reverte tudo (atômico)');
select public.import_transactions(pg_temp.payload(:'h','account_id',:'aj','family','[{"kind":"expense","amount":1001,"occurred_on":"2026-12-09","description":"LUZ","key":"f1"}]'::jsonb, jsonb_build_object('split_bps', jsonb_build_object(:'J', 5000, :'K', 5000)))) as r8 \gset
select pg_temp.eq((select count(*) from public.transaction_splits s join public.transactions t on t.id=s.transaction_id where t.import_key='f1')::int, 2, 'família grava as duas partes');

-- Isolamento e validações
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'ak','personal',:'ITEMS'::jsonb)), 'importar na conta de outro membro');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','personal','[]'::jsonb)), 'lote vazio');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','personal','[{"kind":"expense","amount":0,"occurred_on":"2026-12-09","description":"X","key":"z"}]'::jsonb)), 'valor zero');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','personal','[{"kind":"expense","amount":5,"occurred_on":"2026-12-09","description":"X","key":""}]'::jsonb)), 'sem chave');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','personal','[{"kind":"expense","amount":5,"occurred_on":"2026-12-09","description":"X","category_id":"00000000-0000-0000-0000-000000000999","key":"z2"}]'::jsonb)), 'categoria inexistente');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','personal',:'ITEMS'::jsonb, '{"card_id":"00000000-0000-0000-0000-000000000001"}')), 'conta e cartão juntos');
select pg_temp.expect_fail(format('select public.undo_import(%L)', (:'r5'::jsonb->>'batch_id')), 'desfazer lote de outra pessoa');
select pg_temp.expect_fail(format('insert into public.import_batches(household_id,owner_id,source,file_name,file_sha256,account_id,total_rows,imported,duplicates) values (%L,%L,''csv'',''x'',repeat(''a'',64),%L,1,1,0)', :'h', :'J', :'aj'), 'escrita direta em lotes bloqueada');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.import_batches)::int, 0, 'outsider não vê lotes');
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h','account_id',:'aj','personal',:'ITEMS'::jsonb)), 'outsider não importa');
select pg_temp.as_none();
-- Índice único é por conta/cartão e ignora excluídos (conferência no catálogo)
select pg_temp.eq((select count(*) from pg_indexes where indexname='transactions_import_key_uq' and indexdef like '%deleted_at IS NULL%')::int, 1, 'índice único parcial presente');

\echo 'RLS v0.5: todos os cenários passaram'
