\set ON_ERROR_STOP on
-- v0.3: Gil e Hana (mesmo núcleo), Ivo (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1','gil@ex.com','{"display_name":"Gil"}'),
 ('00000000-0000-0000-0000-0000000000f2','hana@ex.com','{"display_name":"Hana"}'),
 ('00000000-0000-0000-0000-0000000000f3','ivo@ex.com','{}');
\set G '00000000-0000-0000-0000-0000000000f1'
\set H '00000000-0000-0000-0000-0000000000f2'
\set I '00000000-0000-0000-0000-0000000000f3'

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create or replace function pg_temp.as_none() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); execute 'reset role'; end $$;
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin begin execute sql; exception when others then return; end; raise exception 'FALHOU (deveria ser negado): %', label; end $$;
create or replace function pg_temp.eq(actual anyelement, expected anyelement, label text) returns void language plpgsql as $$
begin if actual is distinct from expected then raise exception 'FALHOU: % (obtido %, esperado %)', label, actual, expected; end if; end $$;
create or replace function pg_temp.sp_today() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
-- compra no cartão: tx(hid, amount, desc, card, scope, privacy, split, parcelas)
create or replace function pg_temp.ctx(hid uuid, amt bigint, descr text, card uuid, sc text, pv text, split jsonb, n int) returns uuid language sql as $$
  select public.create_transaction(jsonb_build_object('household_id',hid,'kind','expense','amount',amt,'occurred_on',pg_temp.sp_today(),
    'description',descr,'card_id',card,'scope',sc,'privacy',pv,'split_bps',split,'installments',n)) $$;
create or replace function pg_temp.rng(hid uuid) returns setof record language sql as $$ select 1 where false $$;

select pg_temp.as_user(:'G');
select public.create_household('Casa Gil') as h \gset
select public.create_invitation(:'h','hana@ex.com') as tok \gset
select pg_temp.as_user(:'H');
select public.accept_invitation(:'tok');

-- Contas e cartões
select pg_temp.as_user(:'G');
select public.create_account(:'h','Conta Gil','checking',1000000,pg_temp.sp_today()) as ag \gset
select public.create_card(:'h','Cartão Gil',1500000,25,2,20000) as cg \gset
select pg_temp.as_user(:'H');
select public.create_account(:'h','Conta Hana','digital',500000,pg_temp.sp_today()) as ah \gset
select public.create_card(:'h','Cartão Hana',900000,20,27,0) as ch \gset
select pg_temp.eq((select count(*) from public.credit_cards)::int, 1, 'Hana vê só o próprio cartão');
select pg_temp.expect_fail(format('select public.create_card(%L,''x'',100,32,1,0)', :'h'), 'dia de fechamento inválido');
select pg_temp.expect_fail(format('select public.create_card(%L,''x'',-1,10,1,0)', :'h'), 'limite negativo');
select pg_temp.as_user(:'I');
select pg_temp.eq((select count(*) from public.credit_cards)::int, 0, 'outsider não vê cartões');
select pg_temp.expect_fail(format('select public.create_card(%L,''x'',100,10,1,0)', :'h'), 'outsider não cria cartão no núcleo');

-- Compra à vista no cartão: NÃO mexe no saldo da conta (R2)
select pg_temp.as_user(:'G');
select pg_temp.ctx(:'h',30000,'Mercado no cartão',:'cg','family','detail',jsonb_build_object(:'G',5000,:'H',5000),1) as t1 \gset
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'ag'), 1000000::bigint, 'compra no cartão não debita a conta');
select pg_temp.eq((select card_id from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t1'), :'cg'::uuid, 'compra aponta o cartão');
select pg_temp.eq((select paid_by from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where id=:'t1'), :'G'::uuid, 'quem paga é o dono do cartão');

-- Compra parcelada: 10 parcelas de 10001 = 1000 x9 + 1001
select pg_temp.ctx(:'h',10001,'Notebook',:'cg','personal','detail',null,10) as tp \gset
select pg_temp.as_none();
select pg_temp.eq((select count(*) from public.transactions where description='Notebook')::int, 10, '10 linhas de parcela');
select pg_temp.eq((select sum(amount) from public.transactions where description='Notebook')::bigint, 10001::bigint, 'parcelas somam o total');
select pg_temp.eq((select amount from public.transactions where description='Notebook' and installment_number=10), 1001::bigint, 'sobra de centavo na última parcela');
select pg_temp.eq((select amount from public.transactions where description='Notebook' and installment_number=1), 1000::bigint, 'parcelas iguais');
select pg_temp.eq((select count(distinct occurred_on) from public.transactions where description='Notebook')::int, 10, 'uma parcela por mês');
select pg_temp.eq((select occurred_on from public.transactions where description='Notebook' and installment_number=2), (pg_temp.sp_today() + interval '1 month')::date, 'parcela 2 um mês depois');
select pg_temp.eq((select count(*) from public.installment_plans where installment_count=10)::int, 1, 'plano criado');
-- Hana (parceira) vê a parcela pessoal do Gil mascarada, sem cartão nem número
select pg_temp.as_user(:'H');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where masked and (card_id is not null or installment_number is not null or installment_count is not null))::int, 0, 'mascarado não vaza cartão nem parcelas');
select pg_temp.eq((select count(*) from public.installment_plans)::int, 0, 'parceira não lê planos do outro');

-- Validações
select pg_temp.as_user(:'G');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',current_date,''description'',''x'',''card_id'',%L,''scope'',''personal''))', :'h', :'cg'), 'receita em cartão');
select pg_temp.expect_fail(format('select pg_temp.ctx(%L,1000,''x'',%L,''personal'',''detail'',null,49)', :'h', :'cg'), 'mais de 48 parcelas');
select pg_temp.expect_fail(format('select pg_temp.ctx(%L,5,''x'',%L,''personal'',''detail'',null,10)', :'h', :'cg'), 'valor menor que as parcelas');
select pg_temp.expect_fail(format('select pg_temp.ctx(%L,1000,''x'',%L,''personal'',''detail'',null,2)', :'h', :'ch'), 'cartão de outro membro');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',1000,''occurred_on'',current_date,''description'',''x'',''account_id'',%L,''scope'',''personal'',''installments'',3))', :'h', :'ag'), 'parcelar em conta');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',1000,''occurred_on'',current_date,''description'',''x'',''account_id'',%L,''card_id'',%L,''scope'',''personal''))', :'h', :'ag', :'cg'), 'conta e cartão juntos');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',1000,''occurred_on'',current_date,''description'',''x'',''scope'',''personal''))', :'h'), 'sem conta nem cartão');
select pg_temp.expect_fail(format('select pg_temp.ctx(%L,1000,''dividido errado'',%L,''family'',''detail'',jsonb_build_object(%L,4000,%L,4000),3)', :'h', :'cg', :'G', :'H'), 'divisão inválida em parcelado desfaz tudo');
select pg_temp.as_none();
select pg_temp.eq((select count(*) from public.transactions where description='dividido errado')::int, 0, 'falha não deixa parcelas pela metade (atomicidade)');
select pg_temp.eq((select count(*) from public.installment_plans where description='dividido errado')::int, 0, 'nem plano órfão');

-- Pagamento de fatura (R2): sai da conta, não é despesa, não altera o total de despesas
select pg_temp.as_user(:'G');
select count(*) as n_before, coalesce(sum(amount),0) as exp_before from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where kind='expense' \gset
select public.pay_invoice(:'cg', date '2026-12-25', :'ag', 30000, pg_temp.sp_today());
select pg_temp.eq((select balance from public.account_balances(:'h') where account_id=:'ag'), 970000::bigint, 'pagamento debita a conta');
select pg_temp.eq((select coalesce(sum(amount),0) from public.visible_transactions(:'h', date '2000-01-01', date '2100-01-01') where kind='expense')::bigint, :'exp_before'::bigint, 'pagamento de fatura NÃO cria despesa');
select pg_temp.eq((select count(*) from public.transfers where kind='card_payment')::int, 1, 'dono vê o pagamento');
select pg_temp.expect_fail(format('select public.pay_invoice(%L, date ''2026-12-25'', %L, 100, current_date)', :'ch', :'ag'), 'não paga fatura de cartão alheio');
select pg_temp.expect_fail(format('select public.pay_invoice(%L, date ''2026-12-25'', %L, 100, current_date)', :'cg', :'ah'), 'não paga com conta alheia');
select pg_temp.expect_fail(format('select public.pay_invoice(%L, date ''2026-12-25'', %L, 0, current_date)', :'cg', :'ag'), 'pagamento de valor zero');
select pg_temp.expect_fail(format('select public.create_transfer(%L,''card_payment'',100,current_date,%L,null,%L,null)', :'h', :'ag', :'H'), 'card_payment só por pay_invoice');
select pg_temp.as_user(:'H');
select pg_temp.eq((select count(*) from public.transfers where kind='card_payment')::int, 0, 'parceira não vê pagamento de fatura do outro');
select pg_temp.as_user(:'I');
select pg_temp.eq((select count(*) from public.transfers)::int, 0, 'outsider não vê transferências');

-- Antecipação
select pg_temp.as_user(:'H');
select pg_temp.expect_fail(format('select public.anticipate_plan(%L, 0)', (select id from public.installment_plans limit 1)), 'sem planos visíveis para Hana (0 linhas)');
select pg_temp.as_user(:'G');
select id as plan from public.installment_plans where description='Notebook' \gset
select pg_temp.expect_fail(format('select public.anticipate_plan(%L, 99999)', :'plan'), 'desconto maior que o saldo');
select pg_temp.expect_fail(format('select public.anticipate_plan(%L, -1)', :'plan'), 'desconto negativo');
-- parcelas futuras: 9 x ~1000 (8 x 1000 + 1001 = 9001)
select public.anticipate_plan(:'plan', 1001) as ant \gset
select pg_temp.as_none();
select pg_temp.eq((select count(*) from public.transactions where installment_plan_id=:'plan' and deleted_at is null)::int, 2, 'sobram a parcela 1 e a cobrança antecipada');
select pg_temp.eq((select amount from public.transactions where id=:'ant'), 8000::bigint, 'antecipada = restante (9001) − desconto (1001)');
select pg_temp.eq((select count(*) from public.transactions where installment_plan_id=:'plan' and deleted_at is not null)::int, 9, 'parcelas antigas preservadas (exclusão lógica)');
select pg_temp.as_user(:'G');
select pg_temp.expect_fail(format('select public.anticipate_plan(%L, 0)', :'plan'), 'sem parcelas futuras depois de antecipar');

-- Auditoria do cartão é privada ao dono; titular do núcleo (Gil) não vê a de Hana
select pg_temp.as_user(:'G');
select pg_temp.eq((select count(*) from public.audit_log where entity='credit_cards' and entity_id=:'ch')::int, 0, 'titular não vê auditoria do cartão da parceira');
select pg_temp.eq((select count(*) from public.audit_log where entity='credit_cards' and entity_id=:'cg')::int > 0, true, 'dono vê a auditoria do próprio cartão');
select pg_temp.as_user(:'H');
select pg_temp.eq((select count(*) from public.audit_log where entity='transactions' and entity_id=:'tp')::int, 0, 'parceira não vê histórico da compra pessoal parcelada');

\echo 'RLS v0.3: todos os cenários passaram'
