\set ON_ERROR_STOP on
-- v0.8 (metas e patrimônio): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000ba','jo9@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000bb','kim9@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000bc','lia9@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000ba'
\set K '00000000-0000-0000-0000-0000000000bb'
\set L '00000000-0000-0000-0000-0000000000bc'

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;

select pg_temp.as_user(:'J');
select public.create_household('Casa v9') as h \gset
select public.create_invitation(:'h','kim9@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'L');
select public.create_household('Casa Lia') as hl \gset

-- ===== Metas =====
select pg_temp.as_user(:'J');
select public.create_goal(:'h','Viagem',1000000,(now() + interval '6 months')::date,'family') as gf \gset
select public.create_goal(:'h','Reserva da Jo',500000,null,'personal') as gp \gset
select pg_temp.expect_fail(format('select public.create_goal(%L,''X'',0,null,''family'')', :'h'), 'meta com valor zero');
select pg_temp.expect_fail(format('select public.create_goal(%L,''X'',100,date ''2020-01-01'',''family'')', :'h'), 'prazo no passado');
select pg_temp.expect_fail(format('select public.create_goal(%L,''X'',100,null,''outro'')', :'h'), 'escopo inválido');
select pg_temp.eq((select count(*) from public.goals)::int, 2, 'dona vê as duas metas');

select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.goals)::int, 1, 'parceiro vê só a meta da família');
select pg_temp.eq((select name from public.goals), 'Viagem', 'parceiro vê a meta da família');
select pg_temp.expect_fail(format('select public.add_goal_contribution(%L,1000,current_date,null)', :'gp'), 'parceiro não aporta em meta pessoal alheia');
select public.add_goal_contribution(:'gf', 200000, current_date, 'do Kim') as c1 \gset
select pg_temp.expect_fail(format('select public.update_goal(%L,''Hack'',1,null)', :'gf'), 'só a dona edita a meta');
select pg_temp.expect_fail(format('select public.archive_goal(%L,true)', :'gf'), 'só a dona arquiva a meta');
select pg_temp.expect_fail(format('select public.add_goal_contribution(%L,1000,current_date + 3,null)', :'gf'), 'aporte no futuro');
select pg_temp.expect_fail(format('select public.add_goal_contribution(%L,0,current_date,null)', :'gf'), 'aporte zero');
select pg_temp.expect_fail(format('select public.add_goal_contribution(%L,-300000,current_date,null)', :'gf'), 'retirada maior que o guardado');
select public.add_goal_contribution(:'gf', -50000, current_date, 'retirada') as c2 \gset

select pg_temp.as_user(:'J');
select public.add_goal_contribution(:'gf', 100000, current_date, null) as c3 \gset
select pg_temp.eq((select sum(amount) from public.goal_contributions where goal_id = :'gf')::int, 250000, 'soma dos aportes');
select public.add_goal_contribution(:'gp', 70000, current_date, null) as c4 \gset
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.goal_contributions where goal_id = :'gp')::int, 0, 'parceiro não vê aportes da meta pessoal');
select pg_temp.expect_fail(format('select public.delete_goal_contribution(%L)', :'c4'), 'parceiro não remove aporte alheio de meta pessoal');
select pg_temp.expect_fail(format('select public.delete_goal_contribution(%L)', :'c3'), 'quem não criou nem é dono não remove aporte');
select public.delete_goal_contribution(:'c2');
select pg_temp.as_user(:'J');
-- remover o depósito de 200000 deixaria 100000 + (retirada já removida) = ok; mas com retirada ativa ficaria negativo
select public.add_goal_contribution(:'gf', -290000, current_date, 'retirada grande') as c5 \gset
select pg_temp.expect_fail(format('select public.delete_goal_contribution(%L)', :'c1'), 'remover depósito que deixa o saldo negativo');
select public.delete_goal_contribution(:'c5');
select public.delete_goal_contribution(:'c1');
select pg_temp.eq((select sum(amount) from public.goal_contributions where goal_id = :'gf')::int, 100000, 'saldo após remoções');
select public.update_goal(:'gf','Viagem 2027',1200000,null);
select pg_temp.eq((select target_amount from public.goals where id = :'gf')::int, 1200000, 'dona edita a meta');
select public.archive_goal(:'gf', true);
select pg_temp.expect_fail(format('select public.add_goal_contribution(%L,1000,current_date,null)', :'gf'), 'meta arquivada não recebe aporte');
select public.archive_goal(:'gf', false);

select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.goals)::int, 0, 'quem é de fora não vê metas');
select pg_temp.expect_fail(format('select public.add_goal_contribution(%L,1000,current_date,null)', :'gf'), 'de fora não aporta');
select pg_temp.as_none();
select pg_temp.expect_fail(format('select public.create_goal(%L,''X'',100,null,''family'')', :'h'), 'anônimo não cria meta');
select pg_temp.as_user(:'J');
select pg_temp.expect_fail('insert into public.goals(household_id, owner_id, name, target_amount, scope) values (''' || :'h' || ''', ''' || :'J' || ''', ''direto'', 1, ''family'')', 'escrita direta em metas negada');

-- ===== Patrimônio =====
select pg_temp.as_user(:'J');
select public.create_asset(:'h','Tesouro Selic','asset','fixed_income','personal','detail',1000000,current_date - 40) as a1 \gset
select public.set_asset_value(:'a1', current_date - 10, 1100000, 'rendeu') as v1 \gset
select public.create_asset(:'h','Cripto secreta','asset','crypto','personal','hidden',50000,current_date) as a2 \gset
select public.create_asset(:'h','Carro','asset','vehicle','family','totals_only',4000000,current_date) as a3 \gset
select public.create_asset(:'h','Financiamento','debt','financing','personal','totals_only',2000000,current_date) as a4 \gset
select public.create_asset(:'h','Fundo','asset','funds','personal','detail',null,null) as a5 \gset
select pg_temp.eq((select privacy from public.assets where id = :'a3'), 'detail', 'item da família sempre detalhado');
select pg_temp.expect_fail(format('select public.create_asset(%L,''X'',''asset'',''loan'',''personal'',''detail'',1,current_date)', :'h'), 'tipo incompatível com a classe');
select pg_temp.expect_fail(format('select public.create_asset(%L,''X'',''asset'',''funds'',''personal'',''detail'',-1,current_date)', :'h'), 'valor negativo');
select pg_temp.expect_fail(format('select public.create_asset(%L,''X'',''asset'',''funds'',''personal'',''detail'',1,current_date + 2)', :'h'), 'data no futuro');
select pg_temp.eq((select count(*) from public.visible_assets(:'h'))::int, 5, 'dona vê os 5 itens');
select pg_temp.eq((select value from public.visible_assets(:'h') where id = :'a1')::int, 1100000, 'valor atual = último valor até hoje');
select pg_temp.eq((select value from public.visible_assets(:'h') where id = :'a5') is null, true, 'item sem valor devolve nulo');
select public.set_asset_value(:'a1', current_date - 10, 1150000, 'corrigido');
select pg_temp.eq((select count(*) from public.asset_values where asset_id = :'a1')::int, 2, 'mesma data corrige em vez de duplicar');
select pg_temp.eq((select value from public.visible_assets(:'h') where id = :'a1')::int, 1150000, 'valor corrigido');
select pg_temp.expect_fail(format('select public.set_asset_value(%L,current_date + 1,1,null)', :'a1'), 'valor com data futura');

select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.assets)::int, 1, 'parceiro lê direto só o item da família');
select pg_temp.eq((select count(*) from public.asset_values)::int, 1, 'parceiro lê direto só valores do item da família');
select pg_temp.eq((select count(*) from public.visible_assets(:'h'))::int, 1, 'sem compartilhamento: só o item da família');
select public.set_asset_value(:'a3', current_date, 3900000, 'Kim atualizou') as v3 \gset
select pg_temp.eq((select value from public.visible_assets(:'h') where id = :'a3')::int, 3900000, 'qualquer membro atualiza item da família');
select pg_temp.expect_fail(format('select public.set_asset_value(%L,current_date,1,null)', :'a1'), 'parceiro não atualiza item pessoal');
select pg_temp.expect_fail(format('select public.update_asset(%L,''Meu'',''detail'')', :'a3'), 'só o dono edita o item');
select pg_temp.expect_fail(format('select public.archive_asset(%L,true)', :'a3'), 'só o dono arquiva o item');
select pg_temp.expect_fail(format('select public.delete_asset_value(%L)', :'v1'), 'parceiro não remove valor de item pessoal');

select pg_temp.as_user(:'J');
select public.set_sharing(:'h', :'K', 'balances', 'totals');
select pg_temp.as_user(:'K');
-- visíveis: família (a3), Tesouro (detail, mas grant totals => mascarado), Financiamento (totals_only), Fundo (sem valor). Oculto (a2) nunca.
select pg_temp.eq((select count(*) from public.visible_assets(:'h'))::int, 4, 'com totais: ve 4 itens (oculto nunca)');
select pg_temp.eq((select count(*) from public.visible_assets(:'h') where id = :'a2')::int, 0, 'item oculto nunca aparece');
select pg_temp.eq((select name from public.visible_assets(:'h') where id = :'a1') is null, true, 'grant totals mascara o nome');
select pg_temp.eq((select kind from public.visible_assets(:'h') where id = :'a1'), 'other', 'grant totals mascara o tipo');
select pg_temp.eq((select value from public.visible_assets(:'h') where id = :'a1')::int, 1150000, 'o valor aparece mascarado');
select pg_temp.eq((select count(*) from public.assets)::int, 1, 'leitura direta continua só da família');

select pg_temp.as_user(:'J');
select public.set_sharing(:'h', :'K', 'balances', 'detail');
select pg_temp.as_user(:'K');
select pg_temp.eq((select name from public.visible_assets(:'h') where id = :'a1'), 'Tesouro Selic', 'grant detalhe + item detalhado mostra o nome');
select pg_temp.eq((select name from public.visible_assets(:'h') where id = :'a4') is null, true, 'item "só o total" fica mascarado mesmo com grant detalhe');
select pg_temp.eq((select class from public.visible_assets(:'h') where id = :'a4'), 'debt', 'a classe (dívida) não é mascarada');

-- histórico
select pg_temp.as_user(:'J');
select pg_temp.eq((select sum(total) from public.asset_history(:'h', 3) where class = 'asset' and scope = 'personal' and owner_id = :'J' and month = date_trunc('month', current_date)::date)::int, 1200000, 'histórico do mês atual: Tesouro 1.150.000 + cripto 50.000');
select pg_temp.eq((select count(*) from public.asset_history(:'h', 3) where scope = 'family')::int, 1, 'histórico: item da família no mês atual (só nasceu hoje)');
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.asset_history(:'h', 3) where owner_id = :'J' and class = 'asset' and scope = 'personal')::int > 0, true, 'parceiro vê histórico agregado');
select pg_temp.eq((select sum(total) from public.asset_history(:'h', 3) where scope = 'personal' and owner_id = :'J' and class = 'asset' and month = date_trunc('month', current_date)::date)::int, 1150000, 'histórico do parceiro não inclui item oculto');
select pg_temp.as_user(:'J');
select public.set_sharing(:'h', :'K', 'balances', 'none');
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.visible_assets(:'h'))::int, 1, 'revogar compartilhamento esconde de novo');
select pg_temp.eq((select count(*) from public.asset_history(:'h', 3) where scope = 'personal')::int, 0, 'sem compartilhamento: sem histórico pessoal');

-- arquivar, apagar valor, fora do núcleo
select pg_temp.as_user(:'J');
select public.archive_asset(:'a5', true);
select pg_temp.eq((select count(*) from public.visible_assets(:'h') where id = :'a5')::int, 0, 'arquivado some');
select pg_temp.expect_fail(format('select public.set_asset_value(%L,current_date,1,null)', :'a5'), 'arquivado não recebe valor');
select public.delete_asset_value(:'v1');
select pg_temp.eq((select count(*) from public.asset_values where asset_id = :'a1')::int, 1, 'valor removido');
select public.update_asset(:'a1','Tesouro IPCA','totals_only');
select pg_temp.eq((select privacy from public.assets where id = :'a1'), 'totals_only', 'dono edita o item');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.visible_assets(:'h'))::int, 0, 'de fora não vê patrimônio');
select pg_temp.eq((select count(*) from public.asset_history(:'h', 3))::int, 0, 'de fora não vê histórico');
select pg_temp.expect_fail(format('select public.set_asset_value(%L,current_date,1,null)', :'a3'), 'de fora não atualiza');
select pg_temp.as_none();
select pg_temp.eq((select count(*) from public.visible_assets(:'h'))::int, 0, 'anônimo não lê patrimônio');
select pg_temp.eq((select count(*) from public.asset_history(:'h', 3))::int, 0, 'anônimo não lê histórico');
select pg_temp.as_user(:'J');
select pg_temp.expect_fail('insert into public.assets(household_id, owner_id, name, class, kind, scope) values (''' || :'h' || ''', ''' || :'J' || ''', ''direto'', ''asset'', ''funds'', ''personal'')', 'escrita direta em patrimônio negada');
\echo RLS v0.8: todos os cenários passaram
