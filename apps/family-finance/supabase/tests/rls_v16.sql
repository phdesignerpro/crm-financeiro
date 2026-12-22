\set ON_ERROR_STOP on
-- v1.2 (editar cartão): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000003a','jo16@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000003b','kim16@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-00000000003c','lia16@ex.com','{}');
\set J '00000000-0000-0000-0000-00000000003a'
\set K '00000000-0000-0000-0000-00000000003b'
\set L '00000000-0000-0000-0000-00000000003c'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v16') as h \gset
select public.create_invitation(:'h','kim16@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v16') as hl \gset

select pg_temp.as_user(:'J');
select public.create_card(:'h','Nubank',500000,10,17,0) as cj \gset
select public.create_account(:'h','Conta Jo','checking',100000,date '2026-01-01') as aj \gset

-- dono edita tudo
select public.update_card(:'cj','  Nubank Ultravioleta ',1200000,12,19,45000);
select pg_temp.eq((select name from public.credit_cards where id=:'cj'),'Nubank Ultravioleta','nome salvo sem espaços sobrando');
select pg_temp.eq((select credit_limit from public.credit_cards where id=:'cj'),1200000::bigint,'limite salvo');
select pg_temp.eq((select closing_day from public.credit_cards where id=:'cj'),12::smallint,'fechamento salvo');
select pg_temp.eq((select due_day from public.credit_cards where id=:'cj'),19::smallint,'vencimento salvo');
select pg_temp.eq((select opening_used from public.credit_cards where id=:'cj'),45000::bigint,'em aberto salvo');

-- validações
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1000,10,17,0)',:'cj','   '),'nome vazio');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,-1,10,17,0)',:'cj','X'),'limite negativo');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1000,32,17,0)',:'cj','X'),'fechamento 32');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1000,10,0,0)',:'cj','X'),'vencimento 0');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1000,10,17,-5)',:'cj','X'),'em aberto negativo');

-- só o dono edita: parceiro e quem é de fora são negados
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1,1,1,0)',:'cj','Invadido'),'parceiro não edita cartão alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1,1,1,0)',:'cj','Invadido'),'de fora não edita cartão');
select pg_temp.as_user(:'J');
select pg_temp.eq((select name from public.credit_cards where id=:'cj'),'Nubank Ultravioleta','nome intacto após tentativas negadas');

-- com pagamento de fatura registrado, o fechamento trava; o resto continua editável
select public.create_transaction(jsonb_build_object('household_id',:'h','scope','personal','privacy','detail','kind','expense','amount',20000,
  'occurred_on','2026-03-05','card_id',:'cj','description','Compra')) ;
select public.pay_invoice(:'cj', date '2026-03-12', :'aj', 20000, date '2026-03-15');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1200000,15,19,45000)',:'cj','Nubank Ultravioleta'),'fechamento trava com pagamento');
select public.update_card(:'cj','Nubank Ultravioleta',900000,12,25,45000);
select pg_temp.eq((select credit_limit from public.credit_cards where id=:'cj'),900000::bigint,'limite editável com pagamento');
select pg_temp.eq((select due_day from public.credit_cards where id=:'cj'),25::smallint,'vencimento editável com pagamento');

-- excluir cartão: com movimento arquiva; sem movimento apaga
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.delete_card(%L)',:'cj'),'parceiro não exclui cartão alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.delete_card(%L)',:'cj'),'de fora não exclui cartão');
select pg_temp.as_user(:'J');
select pg_temp.eq(public.delete_card(:'cj'),'archived','cartão com movimento é arquivado');
select pg_temp.eq((select archived_at is not null from public.credit_cards where id=:'cj'),true,'arquivado, histórico preservado');
select pg_temp.eq((select count(*) from public.transactions where card_id=:'cj')::int,1,'compra continua no histórico');
select pg_temp.expect_fail(format('select public.update_card(%L,%L,1,1,1,0)',:'cj','Y'),'cartão arquivado não edita');
select public.create_card(:'h','Sem uso',100000,5,12,0) as c2 \gset
select pg_temp.eq(public.delete_card(:'c2'),'deleted','cartão sem movimento é apagado');
select pg_temp.eq((select count(*) from public.credit_cards where id=:'c2')::int,0,'linha apagada');

-- contas: editar e excluir
select public.create_account(:'h','Carteira','wallet',5000,date '2026-01-01') as a2 \gset
select public.update_account(:'a2','  Carteira Jo ','digital',7000,date '2026-02-01');
select pg_temp.eq((select name from public.accounts where id=:'a2'),'Carteira Jo','conta: nome salvo');
select pg_temp.eq((select kind from public.accounts where id=:'a2'),'digital','conta: tipo salvo');
select pg_temp.eq((select opening_balance from public.accounts where id=:'a2'),7000::bigint,'conta: saldo inicial salvo');
select pg_temp.expect_fail(format('select public.update_account(%L,%L,%L,0,date %L)',:'a2','X','invalido','2026-01-01'),'tipo inválido');
select pg_temp.expect_fail(format('select public.update_account(%L,%L,%L,0,date %L)',:'a2','   ','wallet','2026-01-01'),'nome vazio');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.update_account(%L,%L,%L,0,date %L)',:'a2','Invadida','wallet','2026-01-01'),'parceiro não edita conta alheia');
select pg_temp.expect_fail(format('select public.delete_account(%L)',:'a2'),'parceiro não exclui conta alheia');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.delete_account(%L)',:'a2'),'de fora não exclui conta');
select pg_temp.as_user(:'J');
select pg_temp.eq(public.delete_account(:'a2'),'deleted','conta sem movimento é apagada');
select pg_temp.eq(public.delete_account(:'aj'),'archived','conta com movimento (pagamento de fatura) é arquivada');
select pg_temp.eq((select count(*) from public.accounts where id=:'aj' and archived_at is not null)::int,1,'conta arquivada preserva a linha');
\echo RLS v1.2: ok
