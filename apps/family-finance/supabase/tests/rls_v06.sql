\set ON_ERROR_STOP on
-- v0.6: Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000c1','jo6@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000c2','kim6@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000c3','lia6@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000c1'
\set K '00000000-0000-0000-0000-0000000000c2'
\set L '00000000-0000-0000-0000-0000000000c3'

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
select public.create_card(:'h','Cartão Jo',500000,25,2,0) as cj \gset
select public.create_account(:'h','Conta Jo','checking',0,date '2026-12-01') as aj \gset

create or replace function pg_temp.payload(h text, tid text, src text, items jsonb) returns jsonb language sql as $$
  select jsonb_build_object('household_id', h, 'source', src, 'file_name', 'fatura.pdf', 'file_sha256', repeat('b',64),
         'card_id', tid, 'scope', 'personal', 'items', items) $$;
\set ITEMS '[{"kind":"expense","amount":1250,"occurred_on":"2025-12-12","description":"PADARIA SOL","key":"p1"},{"kind":"expense","amount":15000,"occurred_on":"2025-12-20","description":"LOJA MODA (3/10)","key":"p2"}]'

select public.import_transactions(pg_temp.payload(:'h',:'cj','pdf',:'ITEMS'::jsonb)) as r1 \gset
select pg_temp.eq((:'r1'::jsonb->>'imported')::int, 2, 'fatura em PDF importa as compras no cartão');
select pg_temp.eq((select source from public.import_batches where id = (:'r1'::jsonb->>'batch_id')::uuid), 'pdf', 'lote registra a origem pdf');
select pg_temp.eq((select count(*) from public.transactions where card_id=:'cj' and origin='import')::int, 2, 'compras gravadas no cartão');
-- Idempotência vale para PDF, e arquivo reenviado não duplica
select public.import_transactions(pg_temp.payload(:'h',:'cj','pdf',:'ITEMS'::jsonb)) as r2 \gset
select pg_temp.eq((:'r2'::jsonb->>'imported')::int, 0, 'reenviar o PDF não duplica');
select pg_temp.eq((:'r2'::jsonb->>'duplicates')::int, 2, 'duas contadas como duplicadas');
-- Origem desconhecida continua barrada (função e constraint da tabela)
select pg_temp.expect_fail(format('select public.import_transactions(%L::jsonb)', pg_temp.payload(:'h',:'cj','xls',:'ITEMS'::jsonb)), 'origem desconhecida');
select pg_temp.as_none();
select pg_temp.expect_fail(format('insert into public.import_batches(household_id,owner_id,source,file_name,file_sha256,card_id,total_rows,imported,duplicates) values (%L,%L,''xls'',''x'',repeat(''a'',64),%L,1,1,0)', :'h', :'J', :'cj'), 'constraint de origem');
select pg_temp.eq((select count(*) from pg_constraint where conname='import_batches_source_check' and pg_get_constraintdef(oid) like '%pdf%')::int, 1, 'constraint aceita pdf');
-- Desfazer funciona para lote PDF
select pg_temp.as_user(:'J');
select pg_temp.eq(public.undo_import((:'r1'::jsonb->>'batch_id')::uuid), 2, 'desfazer lote de PDF');

\echo 'RLS v0.6: todos os cenários passaram'
