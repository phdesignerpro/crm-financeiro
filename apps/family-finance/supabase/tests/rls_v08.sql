\set ON_ERROR_STOP on
-- v0.7.1 (renda prevista): Jo e Kim (mesmo núcleo), Lia (de fora).
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000aa','jo8@ex.com','{"display_name":"Jo"}'),
 ('00000000-0000-0000-0000-0000000000ab','kim8@ex.com','{"display_name":"Kim"}'),
 ('00000000-0000-0000-0000-0000000000ac','lia8@ex.com','{}');
\set J '00000000-0000-0000-0000-0000000000aa'
\set K '00000000-0000-0000-0000-0000000000ab'
\set L '00000000-0000-0000-0000-0000000000ac'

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
select public.create_invitation(:'h','kim8@ex.com') as tok \gset
select pg_temp.as_user(:'K');
select public.accept_invitation(:'tok');
select pg_temp.as_user(:'J');
select public.create_account(:'h','Conta Jo','checking',100000,date '2026-01-01') as aj \gset
select public.create_card(:'h','Cartão Jo',500000,25,2,0) as cj \gset
select pg_temp.as_user(:'K');
select public.create_account(:'h','Conta Kim','checking',0,date '2026-01-01') as ak \gset
select pg_temp.as_user(:'J');

create or replace function pg_temp.bal(acc uuid) returns bigint language sql as $$ select balance from public.account_balances((select household_id from public.accounts where id = acc)) where account_id = acc $$;
create or replace function pg_temp.income(p jsonb) returns uuid language sql as $$ select public.create_transaction(p) $$;

-- ===== Receita prevista não mexe no saldo, nem com data passada =====
select pg_temp.eq(pg_temp.bal(:'aj'), 100000::bigint, 'saldo inicial');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',50000,'occurred_on','2026-01-10','description','Cliente A',
  'account_id',:'aj','scope','personal','status','expected')) as ra \gset
select pg_temp.eq(pg_temp.bal(:'aj'), 100000::bigint, 'prevista com data passada não entra no saldo');
select pg_temp.eq((select status from public.visible_transactions(:'h','2026-01-01','2026-12-31') where id = :'ra'), 'expected', 'status aparece em visible_transactions');

-- ===== Confirmar: data e valor reais =====
select pg_temp.expect_fail(format('select public.confirm_income(%L, current_date + 1)', :'ra'), 'data futura de recebimento');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2025-12-31'')', :'ra'), 'antes da abertura da conta');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-01-12'', 0)', :'ra'), 'valor zero');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-01-12'')', :'ra'), 'outro membro não confirma');
select pg_temp.as_user(:'J');
select public.confirm_income(:'ra', date '2026-01-12', 48000);
select pg_temp.eq(pg_temp.bal(:'aj'), 148000::bigint, 'confirmada entra no saldo com o valor real');
select pg_temp.eq((select occurred_on from public.transactions where id = :'ra'), date '2026-01-12', 'data real gravada');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-01-12'')', :'ra'), 'confirmar duas vezes');
select pg_temp.eq((select reopenable from public.visible_transactions(:'h','2026-01-01','2026-12-31') where id = :'ra'), true, 'confirmada pode ser reaberta');
select public.reopen_income(:'ra');
select pg_temp.eq(pg_temp.bal(:'aj'), 100000::bigint, 'reabrir tira do saldo');
select public.confirm_income(:'ra', date '2026-01-13');
select pg_temp.eq(pg_temp.bal(:'aj'), 148000::bigint, 'reconfirmar mantém valor (sem novo valor)');

-- ===== Repetição mensal (cliente recorrente) =====
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',30000,'occurred_on','2026-01-31','description','Cliente B',
  'account_id',:'aj','scope','personal','status','expected','repeat_months',3)) as rb \gset
select pg_temp.eq((select count(*) from public.transactions where description = 'Cliente B')::int, 3, 'três meses gerados');
select pg_temp.eq((select sum(amount) from public.transactions where description = 'Cliente B')::int, 90000, 'cada mês com o valor cheio');
select pg_temp.eq((select string_agg(occurred_on::text, ',' order by occurred_on) from public.transactions where description = 'Cliente B'), '2026-01-31,2026-02-28,2026-03-31', 'fim de mês preservado');
select pg_temp.eq(pg_temp.bal(:'aj'), 148000::bigint, 'previstas não mexem no saldo');

-- ===== Regras de validação =====
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''expected''))', :'h', :'aj'), 'despesa não fica prevista');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''expense'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''card_id'',%L,''scope'',''personal'',''repeat_months'',3))', :'h', :'cj'), 'repetir despesa em cartão (em conta passou a valer na v1.7)');
-- recorrente com a 1ª já recebida: 1ª confirmada, as demais previstas
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',10000,'occurred_on','2026-01-05','description','Salário fixo',
  'account_id',:'aj','scope','personal','repeat_months',3)) as rc \gset
select pg_temp.eq((select string_agg(status, ',' order by occurred_on) from public.transactions where description = 'Salário fixo'), 'confirmed,expected,expected', '1ª confirmada, demais previstas');
select pg_temp.eq(pg_temp.bal(:'aj'), 158000::bigint, 'só a 1ª recebida entra no saldo');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''expected'',''repeat_months'',99))', :'h', :'aj'), 'repetição acima de 36');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''talvez''))', :'h', :'aj'), 'status inválido');
select pg_temp.expect_fail(format('select public.create_transaction(jsonb_build_object(''household_id'',%L,''kind'',''income'',''amount'',100,''occurred_on'',''2026-01-10'',''description'',''x'',''account_id'',%L,''scope'',''personal'',''status'',''expected''))', :'h', :'ak'), 'conta de outro membro');
select pg_temp.expect_fail(format('update public.transactions set status = ''confirmed'' where id = %L', :'rb'), 'sem UPDATE direto na tabela');

-- ===== Privacidade: o parceiro vê a previsão mascarada, conforme a regra de sempre =====
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',77700,'occurred_on','2026-02-05','description','Cliente secreto',
  'account_id',:'aj','scope','personal','privacy','totals_only','status','expected')) as rs \gset
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',88800,'occurred_on','2026-02-06','description','Cliente oculto',
  'account_id',:'aj','scope','personal','privacy','hidden','status','expected')) as ro \gset
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-02-01','2026-02-28') where id = :'rs' and masked and description is null and status = 'expected')::int, 1, 'só o total: mascarada, com status');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-02-01','2026-02-28') where id = :'ro')::int, 0, 'oculta não aparece');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-02-05'')', :'rs'), 'parceiro não confirma a minha');
select pg_temp.as_user(:'L');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-01-01','2026-12-31'))::int, 0, 'estranho não vê nada');
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-02-05'')', :'rs'), 'estranho não confirma');
select pg_temp.as_none();
select pg_temp.expect_fail(format('select public.confirm_income(%L, date ''2026-02-05'')', :'rs'), 'anônimo não confirma');

-- ===== v0.7.3: editar lançamento =====
select pg_temp.as_user(:'J');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','income','amount',20000,'occurred_on','2026-03-10','description','Errado',
  'account_id',:'aj','scope','personal')) as re \gset
select pg_temp.eq(pg_temp.bal(:'aj'), 178000::bigint, 'antes de editar');
select public.update_transaction(:'re', jsonb_build_object('amount',25000,'occurred_on','2026-03-11','description','Certo'));
select pg_temp.eq((select description from public.transactions where id = :'re'), 'Certo', 'descrição editada');
select pg_temp.eq(pg_temp.bal(:'aj'), 183000::bigint, 'saldo recalcula com o novo valor');
select pg_temp.eq((select occurred_on from public.transactions where id = :'re'), date '2026-03-11', 'data editada');
select pg_temp.eq((select kind from public.transactions where id = :'re'), 'income', 'tipo não muda');
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',0,''occurred_on'',''2026-03-11'',''description'',''x''))', :'re'), 'valor zero');
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',1,''occurred_on'',''2026-03-11'',''description'','' ''))', :'re'), 'descrição vazia');
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',1,''occurred_on'',''2025-01-01'',''description'',''x''))', :'re'), 'antes da abertura da conta');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',1,''occurred_on'',''2026-03-11'',''description'',''invasor''))', :'re'), 'parceiro não edita lançamento pessoal alheio');
select pg_temp.as_user(:'L');
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',1,''occurred_on'',''2026-03-11'',''description'',''invasor''))', :'re'), 'estranho não edita');
select pg_temp.as_none();
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',1,''occurred_on'',''2026-03-11'',''description'',''invasor''))', :'re'), 'anônimo não edita');
-- família: divisão editável e validada; parcela de cartão só descrição/categoria
select pg_temp.as_user(:'J');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',10000,'occurred_on','2026-03-12','description','Mercado',
  'account_id',:'aj','scope','family','split_bps',jsonb_build_object(:'J',5000,:'K',5000))) as rf \gset
select public.update_transaction(:'rf', jsonb_build_object('amount',10000,'occurred_on','2026-03-12','description','Mercado 2','split_bps',jsonb_build_object(:'J',7000,:'K',3000)));
select pg_temp.eq((select share_bps from public.transaction_splits where transaction_id = :'rf' and member_id = :'J'), 7000, 'divisão editada');
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',10000,''occurred_on'',''2026-03-12'',''description'',''x'',''split_bps'',jsonb_build_object(%L,5000,%L,4000)))', :'rf', :'J', :'K'), 'divisão que não soma 100%');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',30000,'occurred_on','2026-03-15','description','TV',
  'card_id',:'cj','scope','personal','installments',3)) as rp \gset
select pg_temp.expect_fail(format('select public.update_transaction(%L, jsonb_build_object(''amount'',9999,''occurred_on'',''2026-03-15'',''description'',''TV''))', :'rp'), 'valor de parcela não muda');
select public.update_transaction(:'rp', jsonb_build_object('amount',10000,'occurred_on','2026-03-15','description','TV nova'));
select pg_temp.eq((select description from public.transactions where id = :'rp'), 'TV nova', 'descrição de parcela editável');

-- ===== v0.7.4: data da compra em parcela importada =====
select pg_temp.as_user(:'J');
select public.import_transactions(jsonb_build_object('household_id',:'h','source','pdf','file_name','f.pdf','file_sha256',repeat('b',64),'card_id',:'cj','scope','personal',
  'items', jsonb_build_array(
    jsonb_build_object('kind','expense','amount',30637,'occurred_on','2026-12-04','description','MOBLY 09/10','key','h:t1','purchase_date','2026-04-04'),
    jsonb_build_object('kind','expense','amount',30637,'occurred_on','2027-01-04','description','MOBLY 10/10','key','h:t2','purchase_date','2026-04-04'),
    jsonb_build_object('kind','expense','amount',1000,'occurred_on','2026-12-05','description','Loja à vista','key','h:t3')))) as ri \gset
select pg_temp.eq((select count(*) from public.transactions where card_id = :'cj' and purchase_date = date '2026-04-04')::int, 2, 'data da compra gravada nas parcelas');
select pg_temp.eq((select count(*) from public.transactions where description = 'Loja à vista' and purchase_date is null)::int, 1, 'compra à vista sem data da compra');
select pg_temp.eq((select purchase_date from public.visible_transactions(:'h','2027-01-01','2027-01-31') where description = 'MOBLY 10/10'), date '2026-04-04', 'visible_transactions devolve a data da compra');
select pg_temp.eq((select occurred_on from public.transactions where description = 'MOBLY 10/10'), date '2027-01-04', 'data contábil continua definindo a fatura');
select pg_temp.as_user(:'K');
select pg_temp.eq((select count(*) from public.visible_transactions(:'h','2026-01-01','2027-12-31') where description = 'MOBLY 10/10' or purchase_date is not null)::int, 0, 'parceiro não vê compra de cartão pessoal detalhada');
select pg_temp.as_user(:'J');

-- ===== v0.7.5: cota da leitura de fatura por IA (recurso separado das notas) =====
select pg_temp.as_user(:'J');
select public.reserve_ai_call(:'h','invoice_pdf','modelo-x',1) as ui1 \gset
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''invoice_pdf'',''modelo-x'',1)', :'h'), 'segunda leitura de fatura acima do teto');
select public.finish_ai_call(:'ui1', false, 0, 0);
select public.reserve_ai_call(:'h','invoice_pdf','modelo-x',1) as ui2 \gset
select pg_temp.eq((select count(*) from public.ai_usage where feature = 'invoice_pdf' and status <> 'failed')::int, 1, 'falha devolve a vaga da fatura');
select pg_temp.expect_fail(format('select public.reserve_ai_call(%L,''outra'',''m'',5)', :'h'), 'recurso desconhecido continua recusado');

-- ===== v0.7.6: remover pagamento de fatura =====
select pg_temp.as_user(:'J');
select pg_temp.eq((select count(*) from public.transfers where kind='card_payment' and deleted_at is null)::int, 0, 'sem pagamentos antes');
select public.pay_invoice(:'cj', date '2026-12-19', :'aj', 5000, date '2026-12-20') as pid \gset
select pg_temp.eq((select count(*) from public.transfers where kind='card_payment' and deleted_at is null)::int, 1, 'pagamento registrado');
select pg_temp.bal(:'aj') as bal_pago \gset
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.delete_card_payment(%L)', :'pid'), 'outro membro não remove o pagamento');
select pg_temp.as_none();
select pg_temp.expect_fail(format('select public.delete_card_payment(%L)', :'pid'), 'anônimo não remove pagamento');
select pg_temp.as_user(:'J');
select public.delete_card_payment(:'pid');
select pg_temp.eq((select count(*) from public.transfers where kind='card_payment' and deleted_at is null)::int, 0, 'pagamento removido');
select pg_temp.eq(pg_temp.bal(:'aj'), :'bal_pago'::bigint + 5000, 'remover devolve o valor à conta');
select pg_temp.expect_fail(format('select public.delete_card_payment(%L)', :'pid'), 'remover duas vezes falha');

-- ===== v0.7.7: desfazer exclusão =====
select pg_temp.as_user(:'J');
select public.create_transaction(jsonb_build_object('household_id',:'h','kind','expense','amount',700,'occurred_on','2026-12-10','description','Para excluir','account_id',:'aj','scope','personal')) as dx \gset
select public.delete_transaction(:'dx');
select pg_temp.eq((select count(*) from public.transactions where id = :'dx' and deleted_at is null)::int, 0, 'excluído some');
select pg_temp.as_user(:'K');
select pg_temp.expect_fail(format('select public.restore_transaction(%L)', :'dx'), 'outro membro não restaura');
select pg_temp.as_user(:'J');
select public.restore_transaction(:'dx');
select pg_temp.eq((select count(*) from public.transactions where id = :'dx' and deleted_at is null)::int, 1, 'restaurado volta');
select pg_temp.expect_fail(format('select public.restore_transaction(%L)', :'dx'), 'restaurar ativo falha');
\echo RLS v0.7.1: todos os cenários passaram
