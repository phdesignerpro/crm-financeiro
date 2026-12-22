\set ON_ERROR_STOP on
-- v1.6 (Investimentos): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000006a','jo19@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-00000000006b','kim19@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-00000000006c','lia19@ex.com','{}');
\set J '00000000-0000-0000-0000-00000000006a'
\set K '00000000-0000-0000-0000-00000000006b'
\set L '00000000-0000-0000-0000-00000000006c'
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v19') as h \gset
select public.create_invitation(:'h','kim19@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia v19') as hl \gset

select pg_temp.as_user(:'J');
select public.create_investment(:'h','CDB Jo','Inter','cdb','Reserva','diaria',null,'102% do CDI','personal',1000000,1086000,current_date) as ip \gset
select public.create_investment(:'h','Tesouro Casa','Tesouro','tesouro','Casa','d1',date '2030-01-01','Selic','family',500000,null,current_date) as ifam \gset
-- criação: aporte inicial + atualização do valor atual (quando difere)
select pg_temp.eq((select count(*) from public.investment_moves where investment_id=:'ip')::int, 2, 'CDB: aporte + valor');
select pg_temp.eq((select count(*) from public.investment_moves where investment_id=:'ifam')::int, 1, 'Tesouro: só o aporte (atual = aplicado)');
select public.add_investment_move(:'ip','aporte',50000,current_date,'extra') as mv \gset
select public.add_investment_move(:'ifam','resgate',10000,current_date,null);
select pg_temp.eq((select count(*) from public.investment_moves where investment_id=:'ip')::int, 3, 'movimentação gravada');

-- leitura: Kim vê só o da família; Lia não vê nada
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.investments)::int, 1, 'parceiro vê só o investimento da família');
select pg_temp.eq((select count(*) from public.investment_moves where investment_id=:'ip')::int, 0, 'parceiro não vê movimentações do pessoal');
select pg_temp.eq((select count(*) from public.investment_moves where investment_id=:'ifam')::int, 2, 'parceiro vê movimentações da família');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.investments)::int, 0, 'de fora não vê investimentos');
select pg_temp.eq((select count(*) from public.investment_moves)::int, 0, 'de fora não vê movimentações');

-- escrita: nada direto; RPCs respeitam dono, família e núcleo
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format($f$insert into public.investments(household_id,owner_id,name,category,liquidity,scope) values (%L,%L,'x','cdb','diaria','family')$f$,:'h',:'K'),'insert direto em investments');
select pg_temp.expect_fail(format($f$insert into public.investment_moves(household_id,investment_id,kind,amount,occurred_on,created_by) values (%L,%L,'aporte',1,current_date,%L)$f$,:'h',:'ifam',:'K'),'insert direto em investment_moves');
select pg_temp.expect_fail(format($f$update public.investments set name='hack'$f$),'update direto em investments');
select pg_temp.expect_fail(format($f$select public.add_investment_move(%L,'aporte',100,current_date,null)$f$,:'ip'),'parceiro não movimenta investimento pessoal alheio');
select public.add_investment_move(:'ifam','aporte',20000,current_date,'Kim aportou');
select pg_temp.expect_fail(format($f$select public.update_investment(%L,'x',null,'cdb',null,'diaria',null,null)$f$,:'ifam'),'só o dono edita (mesmo da família)');
select pg_temp.expect_fail(format($f$select public.archive_investment(%L,true)$f$,:'ifam'),'só o dono exclui (mesmo da família)');
select pg_temp.expect_fail(format($f$select public.create_investment(%L,'Casa alheia',null,'cdb',null,'diaria',null,null,'family',100,null,current_date)$f$,:'hl'),'não cria em núcleo alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format($f$select public.add_investment_move(%L,'aporte',100,current_date,null)$f$,:'ifam'),'de fora não movimenta');

-- validações
select pg_temp.as_user(:'J');
select pg_temp.expect_fail(format($f$select public.add_investment_move(%L,'aporte',0,current_date,null)$f$,:'ip'),'aporte zero');
select pg_temp.expect_fail(format($f$select public.add_investment_move(%L,'aporte',100,current_date + 1,null)$f$,:'ip'),'data futura');
select pg_temp.expect_fail(format($f$select public.add_investment_move(%L,'qualquer',100,current_date,null)$f$,:'ip'),'tipo inválido');
select pg_temp.expect_fail(format($f$select public.create_investment(%L,'x',null,'inventada',null,'diaria',null,null,'personal',100,null,current_date)$f$,:'h'),'categoria inválida');
select public.add_investment_move(:'ip','valor',0,current_date,'zerou');   -- valor atual zero é permitido

-- apagar movimentação: quem criou ou o dono; a de outro membro não
select pg_temp.as_user(:'K');
select public.add_investment_move(:'ifam','aporte',5000,current_date,null) as kmv \gset
select pg_temp.as_user(:'J');
select public.delete_investment_move(:'kmv');   -- dono da família apaga a do Kim
select pg_temp.eq((select count(*) from public.investment_moves where id=:'kmv')::int, 0, 'movimentação apagada some da leitura');
select pg_temp.as_user(:'K');
select public.add_investment_move(:'ifam','aporte',7000,current_date,null) as kmv2 \gset
select pg_temp.as_user(:'J');
select public.add_investment_move(:'ifam','aporte',7000,current_date,null) as jmv \gset
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format($f$select public.delete_investment_move(%L)$f$,:'jmv'),'Kim não apaga movimentação do Jo');
select public.delete_investment_move(:'kmv2');

-- excluir (arquivar): dono; depois ninguém movimenta
select pg_temp.as_user(:'J');
select public.archive_investment(:'ip', true);
select pg_temp.expect_fail(format($f$select public.add_investment_move(%L,'aporte',100,current_date,null)$f$,:'ip'),'não movimenta investimento excluído');
select public.update_investment(:'ifam','Tesouro Casa 2','Tesouro','tesouro','Casa','d1',date '2030-01-01','Selic+');
select pg_temp.eq((select name from public.investments where id=:'ifam'),'Tesouro Casa 2','dono edita');
-- reserva de emergência: só o dono marca; parceiro e de fora não
select pg_temp.eq((select is_reserve from public.investments where id=:'ifam'), false, 'começa fora da reserva');
select public.set_investment_reserve(:'ifam', true);
select pg_temp.eq((select is_reserve from public.investments where id=:'ifam'), true, 'dono marca como reserva');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format($f$select public.set_investment_reserve(%L, false)$f$,:'ifam'),'parceiro não mexe na reserva alheia (mesmo da família)');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format($f$select public.set_investment_reserve(%L, true)$f$,:'ifam'),'de fora não marca reserva');
select pg_temp.as_user(:'J');
\echo RLS v1.6: ok
