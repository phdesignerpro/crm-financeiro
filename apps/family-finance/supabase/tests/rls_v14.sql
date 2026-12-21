\set ON_ERROR_STOP on
-- v0.11.2 (cor do cartão): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000001a','jo14@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000001b','kim14@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-00000000001c','lia14@ex.com','{}');
\set J '00000000-0000-0000-0000-00000000001a'
\set K '00000000-0000-0000-0000-00000000001b'
\set L '00000000-0000-0000-0000-00000000001c'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v14') as h \gset
select public.create_invitation(:'h','kim14@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v14') as hl \gset

select pg_temp.as_user(:'J');
select public.create_card(:'h','Cartão Jo',1000000,25,2,0) as cj \gset
select pg_temp.eq((select color from public.credit_cards where id = :'cj'), '#375AD6', 'cor padrão');
select public.set_card_color(:'cj', '#8a05be');
select pg_temp.eq((select color from public.credit_cards where id = :'cj'), '#8A05BE', 'cor salva em maiúsculas');
select pg_temp.expect_fail(format('select public.set_card_color(%L,''roxo'')', :'cj'), 'cor inválida (nome)');
select pg_temp.expect_fail(format('select public.set_card_color(%L,''#12345'')', :'cj'), 'cor inválida (curta)');
select pg_temp.expect_fail(format('select public.set_card_color(%L,''#12345G'')', :'cj'), 'cor inválida (caractere)');
select pg_temp.expect_fail(format('select public.set_card_color(%L,null)', :'cj'), 'cor nula');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.set_card_color(%L,''#000000'')', :'cj'), 'outro membro não muda a cor do cartão alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.set_card_color(%L,''#000000'')', :'cj'), 'de fora não muda');
select pg_temp.as_user(:'J');
select pg_temp.eq((select color from public.credit_cards where id = :'cj'), '#8A05BE', 'cor intacta após tentativas');
\echo RLS v0.11.2: ok
