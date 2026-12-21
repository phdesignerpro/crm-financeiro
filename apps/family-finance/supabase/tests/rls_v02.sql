\set ON_ERROR_STOP on
-- v0.2: Eva e Davi (mesmo núcleo), Otávio (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1','eva@ex.com','{"display_name":"Eva"}'),
 ('00000000-0000-0000-0000-0000000000e2','davi@ex.com','{"display_name":"Davi"}'),
 ('00000000-0000-0000-0000-0000000000e3','otavio@ex.com','{}');
\set E1 '00000000-0000-0000-0000-0000000000e1'
\set E2 '00000000-0000-0000-0000-0000000000e2'
\set E3 '00000000-0000-0000-0000-0000000000e3'

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;
create or replace function pg_temp.sp_today() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create or replace function pg_temp.tx(hid uuid, k text, amt bigint, descr text, acc uuid, sc text, pv text, split jsonb) returns uuid language sql as $$
  select public.create_transaction(jsonb_build_object('household_id',hid,'kind',k,'amount',amt,'occurred_on',pg_temp.sp_today(),
    'description',descr,'account_id',acc,'scope',sc,'privacy',pv,'split_bps',split)) $$;

-- Núcleo e convite
select pg_temp.as_user(:'E1');
select public.create_household('Casa Eva') as h \gset
select public.create_invitation(:'h','davi@ex.com') as tok \gset
select pg_temp.as_user(:'E2');
select public.accept_invitation(:'tok');

-- 1. Categorias padrão e isolamento
select pg_temp.eq((select count(*) from public.categories where household_id=:'h' and name='Aluguel' and parent_id is not null)::int, 1, 'subcategoria Aluguel semeada');
select pg_temp.as_user(:'E3');
select pg_temp.eq((select count(*) from public.categories)::int, 0, 'outsider não vê categorias');
select pg_temp.expect_fail(format('select public.create_account(%L,''x'',''checking'',0,current_date)', :'h'), 'outsider não cria conta no núcleo');
select pg_temp.expect_fail(format('insert into public.categories(household_id,name,kind) values (%L,''x'',''expense'')', :'h'), 'outsider não cria categoria');

-- 2. Contas
select pg_temp.as_user(:'E1');
select public.create_account(:'h','Conta Eva','checking',100000,pg_temp.sp_today()) as a1 \gset
select public.create_account(:'h','Poupança Eva','digital',0,pg_temp.sp_today()) as a1b \gset
select pg_temp.as_user(:'E2');
select public.create_account(:'h','Conta Davi','digital',50000,pg_temp.sp_today()) as a2 \gset
select pg_temp.eq((select count(*) from public.accounts)::int, 1, 'sem permissão, Davi só vê a própria conta');
select pg_temp.eq((select count(*) from public.account_balances(:'h'))::int, 1, 'saldos: só o próprio');

-- 3. Lançamentos
select pg_temp.as_user(:'E1');
select pg_temp.tx(:'h','expense',10000,'Mercado família',:'a1','family','detail', jsonb_build_object(:'E1',5000,:'E2',5000)) as t_fam \gset
select pg_temp.tx(:'h','expense',5000,'Barbeiro detalhado',:'a1','personal','detail',null) as t_det \gset
select pg_temp.tx(:'h','expense',3000,'Presente só total',:'a1','personal','totals_only',null) as t_tot \gset
select pg_temp.tx(:'h','expense',2000,'Surpresa oculta',:'a1','personal','hidden',null) as t_hid \gset
select pg_temp.tx(:'h','income',50000,'Salário Eva',:'a1','personal','detail',null) as t_inc \gset
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01'))::int, 5, 'Eva vê tudo que é dela, inclusive oculto');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where masked)::int, 0, 'nada mascarado para o dono');

select pg_temp.as_user(:'E2');
select pg_temp.tx(:'h','expense',700,'Café do Davi',:'a2','personal','detail',null) as t_dav \gset
select pg_temp.eq((select count(*) from public.transactions)::int, 2, 'leitura direta: família + o próprio');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01'))::int, 5, 'Davi vê família, 3 mascarados (detalhe/total/receita) e o próprio; oculto não aparece');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where masked)::int, 3, 'padrão: gasto pessoal alheio vem mascarado');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where masked and (description is not null or category_id is not null or account_id is not null or purchased_by is not null))::int, 0, 'mascarado não vaza descrição, categoria, conta nem comprador');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_hid')::int, 0, 'oculto não sai da função');
select pg_temp.eq((select count(*) from public.transactions where id=:'t_hid')::int, 0, 'oculto não é legível direto');

-- Eva concede detalhe a Davi
select pg_temp.as_user(:'E1');
select public.set_sharing(:'h',:'E2','transactions','detail');
select pg_temp.as_user(:'E2');
select pg_temp.eq((select description from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_det'), 'Barbeiro detalhado', 'com permissão de detalhe, Davi vê o gasto detalhado');
select pg_temp.eq((select masked from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_tot'), true, '"só total" continua mascarado mesmo com permissão de detalhe');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_hid')::int, 0, 'oculto continua oculto');
-- Davi não concede em nome de Eva
select pg_temp.eq((select count(*) from public.sharing_grants where grantor_id=:'E1')::int, 1, 'Davi (grantee) enxerga a concessão recebida');
select pg_temp.as_user(:'E1');
select public.set_sharing(:'h',:'E2','transactions','totals');
select pg_temp.as_user(:'E2');
select pg_temp.eq((select masked from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_det'), true, 'revogar para "totals" volta a mascarar');

-- Outsider
select pg_temp.as_user(:'E3');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01'))::int, 0, 'outsider não vê nada');
select pg_temp.eq((select count(*) from public.transactions)::int, 0, 'outsider não lê direto');
select pg_temp.eq((select count(*) from public.transaction_splits)::int, 0, 'outsider não vê divisões');

-- 4. Escrita só via RPC e validações
select pg_temp.as_user(:'E2');
select pg_temp.expect_fail(format('insert into public.transactions(household_id,kind,amount,occurred_on,description,purchased_by,paid_by,beneficiary,scope,account_id,created_by) values (%L,''expense'',1,current_date,''x'',%L,%L,%L,''personal'',%L,%L)', :'h',:'E2',:'E2',:'E2',:'a2',:'E2'), 'insert direto bloqueado');
select pg_temp.expect_fail(format('select pg_temp.tx(%L,''expense'',100,''conta alheia'',%L,''personal'',''detail'',null)', :'h', :'a1'), 'não lança em conta de outro membro');
select pg_temp.expect_fail(format('select pg_temp.tx(%L,''expense'',100,''divisão errada'',%L,''family'',''detail'',jsonb_build_object(%L,6000,%L,3000))', :'h', :'a2', :'E1', :'E2'), 'divisão deve somar 100%');
select pg_temp.expect_fail(format('select pg_temp.tx(%L,''expense'',100,''membro de fora'',%L,''family'',''detail'',jsonb_build_object(%L,5000,%L,5000))', :'h', :'a2', :'E1', :'E3'), 'divisão com não-membro');
select pg_temp.expect_fail(format('select pg_temp.tx(%L,''expense'',0,''zero'',%L,''personal'',''detail'',null)', :'h', :'a2'), 'valor deve ser positivo');
select pg_temp.expect_fail(format('select pg_temp.tx(%L,''expense'',100,''família sem divisão'',%L,''family'',''detail'',null)', :'h', :'a2'), 'família exige divisão');
select pg_temp.tx(:'h','expense',100,'família forçada a detalhe',:'a2','family','hidden', jsonb_build_object(:'E1',5000,:'E2',5000)) as t_ff \gset
select pg_temp.as_none();
select pg_temp.eq((select privacy from public.transactions where id=:'t_ff'), 'detail', 'gasto familiar nunca é oculto');
select pg_temp.as_user(:'E2');
select pg_temp.expect_fail(format('select public.set_transaction_privacy(%L,''hidden'')', :'t_det'), 'não altera privacidade de gasto alheio');
select pg_temp.expect_fail(format('select public.delete_transaction(%L)', :'t_det'), 'não exclui gasto pessoal alheio');
select public.set_transaction_privacy(:'t_dav','hidden');
select pg_temp.as_user(:'E1');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_dav')::int, 0, 'Davi ocultou: Eva não vê mais');
select public.delete_transaction(:'t_tot');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t_tot')::int, 0, 'exclusão lógica some das leituras');
select pg_temp.as_none();
select pg_temp.eq((select count(*) from public.transactions where id=:'t_tot' and deleted_at is not null)::int, 1, 'registro preservado (exclusão lógica)');

-- 5. Saldos e transferências
select pg_temp.as_user(:'E1');
-- Conta Eva: 100000 - 10000 (família) - 5000 - 2000 (oculto) + 50000 = 133000  (o de 3000 foi excluído)
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'a1'), 133000::bigint, 'saldo da conta considera receitas e despesas');
select public.create_transfer(:'h','own',20000,pg_temp.sp_today(),:'a1',:'a1b',null,'reserva');
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'a1'), 113000::bigint, 'transferência própria debita origem');
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'a1b'), 20000::bigint, 'transferência própria credita destino');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where amount=20000)::int, 0, 'transferência não é despesa nem receita');
select pg_temp.expect_fail(format('select public.create_transfer(%L,''own'',100,current_date,%L,%L,null,null)', :'h', :'a1', :'a2'), 'transferência própria exige conta de destino própria/visível');
select pg_temp.expect_fail(format('select public.create_transfer(%L,''own'',100,current_date,%L,%L,null,null)', :'h', :'a2', :'a1b'), 'origem deve ser sua');
-- reembolso de Davi para Eva, sem conta de destino visível
select pg_temp.as_user(:'E2');
select public.create_transfer(:'h','reimbursement',2500,pg_temp.sp_today(),:'a2',null,:'E1','acerto do mercado');
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'a2'), 46700::bigint, 'reembolso debita a conta de origem (50000 - 700 - 100 - 2500)');
select pg_temp.eq((select count(*) from public.transfers)::int, 1, 'Davi vê o reembolso que fez');
select pg_temp.as_user(:'E1');
select pg_temp.eq((select count(*) from public.transfers where kind='reimbursement')::int, 1, 'Eva vê o reembolso recebido');
select pg_temp.eq((select count(*) from public.transfers where kind='own')::int, 1, 'Eva vê a própria transferência');
select pg_temp.as_user(:'E2');
select pg_temp.eq((select count(*) from public.transfers where kind='own')::int, 0, 'Davi não vê transferência própria da Eva');
select pg_temp.as_user(:'E3');
select pg_temp.eq((select count(*) from public.transfers)::int, 0, 'outsider não vê transferências');
-- saldos compartilhados
select pg_temp.as_user(:'E1');
select public.set_sharing(:'h',:'E2','balances','totals');
select pg_temp.as_user(:'E2');
select pg_temp.eq((select count(*) from public.account_balances(:'h'))::int, 3, 'com permissão de saldos Davi vê as contas da Eva');
select pg_temp.eq((select count(*) from public.accounts)::int, 3, 'e as contas listadas');

-- 6. Auditoria: histórico de gasto pessoal é privado, inclusive para o titular
select pg_temp.as_user(:'E1');
select pg_temp.eq((select count(*) from public.audit_log where entity='transactions' and entity_id=:'t_dav')::int, 0, 'titular NÃO vê histórico do gasto pessoal do Davi');
select pg_temp.eq((select count(*) from public.audit_log where entity='transactions' and entity_id=:'t_det')::int > 0, true, 'Eva vê o histórico do próprio gasto');
select pg_temp.eq((select count(*) from public.audit_log where entity='transactions' and entity_id=:'t_fam')::int > 0, true, 'histórico de gasto familiar é visível ao núcleo');
select pg_temp.eq((select count(*) from public.audit_log where entity='accounts' and entity_id=:'a2')::int, 0, 'titular não vê auditoria da conta do Davi');
select pg_temp.as_user(:'E2');
select pg_temp.eq((select count(*) from public.audit_log where entity='transactions' and entity_id in (:'t_det',:'t_hid',:'t_tot'))::int, 0, 'Davi não vê histórico de gastos pessoais da Eva (nem oculto)');
select pg_temp.eq((select count(*) from public.audit_log where entity='transactions' and entity_id=:'t_dav')::int > 0, true, 'Davi vê o histórico do próprio gasto');

\echo 'RLS v0.2: todos os cenários passaram'
