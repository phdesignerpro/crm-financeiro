# PH Family Finance — Arquitetura e proposta (Etapa 1, para aprovação)

Status: **proposta, nada implementado além do protótipo navegável** (`prototype/index.html`).
Os valores de custo e as condições de provedores externos (WhatsApp, Open Finance, preços de IA) são **estimativas de planejamento** e precisam ser confirmados nos sites oficiais antes de qualquer contratação.

> Observação sobre o repositório: este repositório já contém o "Meu Caixa" (Next.js, uso individual, `user_id = auth.uid()`). O PH Family Finance é multi-núcleo e tem outro modelo de dados. Proponho **não misturar**: código novo em `apps/family-finance` (ou repositório próprio), reaproveitando apenas ideias/trechos do `src/services/finance.ts` depois de revisados. Ver decisão D1.

---

## 0. Decisões que preciso de você (bloqueiam a v0.1)

| # | Decisão | Minha recomendação |
|---|---------|--------------------|
| D1 | Repositório | Novo repositório (ou pasta `apps/`), sem alterar o Meu Caixa |
| D2 | Reconhecimento de parcelas | **Cada parcela é despesa no mês da fatura em que cai**; o total parcelado aparece como *compromisso futuro*. Alternativa: reconhecer o total na data da compra |
| D3 | Gasto pessoal "só o total" | Soma entra no consolidado como **"Privado"**, sem descrição/categoria. Com 2 membros, o outro consegue deduzir o valor por subtração; o app avisa isso ao usuário (risco R3) |
| D4 | Provedor de IA inicial | Um provedor atrás de interface própria; trocável por configuração |
| D5 | Hospedagem | Supabase região São Paulo + Vercel (ou equivalente) |
| D6 | WhatsApp | Começar com **número exclusivo 1:1**; grupos só se a elegibilidade oficial for confirmada |
| D7 | Nome | "PH Family Finance" é provisório; checar disponibilidade de marca/domínio antes de comercializar |
| D8 | Cobrança SaaS | Fora do MVP; modelagem de `plans`/`subscriptions` já prevista |

---

## 1. Arquitetura completa

### 1.1 Visão em camadas

```mermaid
flowchart TB
  subgraph Cliente["Cliente (PWA, mobile-first)"]
    UI[Next.js App Router + Tailwind]
    SW[Service Worker: cache + fila offline de lançamentos]
  end
  subgraph App["Next.js server (Route Handlers / Server Actions)"]
    DOM[Domínio financeiro: funções puras e testadas]
    SVC[Serviços: lançamentos, cartões, importação, metas...]
    AIORCH[Orquestrador de IA: tools determinísticas]
    WH[Webhook WhatsApp]
  end
  subgraph Supa["Supabase (sa-east-1)"]
    AUTH[Auth]
    PG[(PostgreSQL + RLS)]
    ST[(Storage privado)]
    CRON[pg_cron / Edge Functions]
  end
  subgraph Ext["Externos (somente APIs oficiais)"]
    WA[WhatsApp Cloud API]
    LLM[Provedor(es) de IA]
    OCR[OCR convencional]
    OF[Open Finance via provedor autorizado - fase futura]
  end
  UI --> SVC
  SVC --> DOM
  SVC --> PG
  SVC --> ST
  AIORCH --> DOM
  AIORCH --> LLM
  WA --> WH --> SVC
  SVC --> OCR
  CRON --> SVC
  OF -.-> SVC
```

### 1.2 Princípios

1. **Dinheiro = inteiro em centavos** (`bigint`), nunca `float`. Datas de competência como `date`, instantes como `timestamptz`; exibição em `America/Sao_Paulo`.
2. **Domínio puro** (`/domain`): todo cálculo (consolidação, divisão, parcelas, faturas, projeções, metas) é função pura, sem I/O, com testes. A IA **só chama** essas funções (tool calling) e **explica** o resultado.
3. **Multi-núcleo desde o dia 1**: toda tabela de negócio tem `household_id`; RLS por participação no núcleo + regra de visibilidade por linha.
4. **Dados sensíveis só no servidor**: chaves de IA, WhatsApp e `service_role` jamais vão ao navegador. O cliente usa apenas a chave `anon` + RLS.
5. **Idempotência**: importações, webhooks e jobs usam chaves naturais/`fingerprint` com índice único.
6. **Auditoria**: alterações em lançamentos, permissões e conciliações geram registro em `audit_log` (gravado por trigger, imutável para o usuário).
7. **Lógica crítica em código, não em n8n**: n8n fica para cola (notificações, rotinas de e-mail/lembretes), nunca para regra financeira ou autorização.

### 1.3 Estrutura de pastas (proposta)

```
apps/family-finance/
  src/
    app/                    # rotas (route groups: (auth), (app), api)
    domain/                 # PURO: money, consolidation, splits, installments,
                            #   invoices, budgets, goals, projections, reconcile
    modules/                # accounts, transactions, cards, budgets, goals,
                            #   investments, imports, receipts, assistant,
                            #   whatsapp, reports, household, privacy
    ai/                     # providers/, tools/, prompts/, usage-meter
    lib/                    # supabase clients, env, logger, i18n pt-BR
    components/             # ui/, charts/, shell/
  supabase/migrations/      # SQL versionado (uma migração por versão)
  tests/                    # unit (domínio), rls (SQL), e2e (Playwright)
  docs/
```

---

## 2. Organograma dos módulos

```
PH Family Finance
├── Núcleo (household)
│   ├── Identidade e acesso (Auth, perfis, convites, telefone verificado)
│   ├── Permissões e privacidade (grants entre membros, nível por gasto)
│   └── Auditoria, exportação, exclusão de conta
├── 1 Dashboard
├── 2 Contas bancárias  ──► transferências, conciliação
├── 3 Receitas e despesas ──► recorrências, assinaturas, anexos, divisão
├── 4 Cartões de crédito ──► faturas, parcelas, projeção
├── 5 Orçamento
├── 6 Metas
├── 7 Patrimônio e investimentos
├── 8 Importação de faturas (PDF/CSV/OFX) ──► revisão, duplicidade
├── 9 Leitura de notas fiscais (OCR + IA) ──► conciliação com fatura
├── 10 WhatsApp ──► mesmo pipeline de 9 + consultas
├── 11 Assistente IA ──► tools sobre o domínio
├── 12 Relatórios e exportações
└── Plataforma SaaS (futuro): planos, cobrança, multi-núcleo por usuário
```

Dependências principais: 8, 9 e 10 compartilham o **pipeline de ingestão** (`ingest → normalize → dedupe → review → commit`); 11 e 10 compartilham as **tools** do assistente; tudo lê o **domínio** (consolidação).

---

## 3. Mapa de navegação

Mobile (barra inferior): **Início · Lançamentos · (+) · Cartões · Mais**. Botão flutuante secundário: câmera (fotografar comprovante).
Desktop: menu lateral com todos os itens.
Seletor global no topo: **Eu · Parceiro(a) · Família** (o seletor de "Parceiro(a)" respeita permissões).

```
/inicio                    Dashboard (por visão)
/lancamentos               lista, filtros, busca
   /lancamentos/novo       cadastro rápido (sheet)
   /lancamentos/[id]       detalhe, anexos, histórico, divisão
/cartoes
   /cartoes/[id]           fatura atual, futuras, parcelas, pagamento
/orcamento                 por categoria, individual/familiar
/metas                     lista, simulação, aportes
/patrimonio                evolução, alocação, ativos, simulações
/contas                    contas, saldos, transferências, conciliação
/importar                  PDF/CSV/OFX → revisão → confirmar
/assistente                chat IA (+ histórico)
/relatorios                mensal, anual, categoria, usuário, fluxo, export
/mais
   /mais/familia           membros, convites, permissões
   /mais/privacidade       níveis, o que o parceiro vê
   /mais/whatsapp          telefone verificado, número do assistente
   /mais/ia                orçamento mensal de IA e consumo
   /mais/dados             exportar, backup, excluir conta
   /mais/auditoria         histórico de alterações
```

---

## 4. Modelo de banco de dados

Convenções: `id uuid pk default gen_random_uuid()`, `household_id uuid not null`, `created_at/updated_at timestamptz`, valores monetários em `bigint` centavos, `currency char(3) default 'BRL'`. Exclusão lógica (`deleted_at`) para lançamentos.

### 4.1 Núcleo

| Tabela | Campos principais |
|---|---|
| `households` | name, plan_id, timezone |
| `profiles` | user_id (auth.users), display_name, phone_e164, phone_verified_at |
| `household_members` | household_id, user_id, role (`owner`/`member`), status |
| `invitations` | household_id, email, token_hash, expires_at |
| `sharing_grants` | household_id, grantor_id, grantee_id, scope (`balances`/`transactions`/`investments`/`goals`), level (`none`/`totals`/`detail`), revoked_at |

### 4.2 Financeiro

| Tabela | Campos principais |
|---|---|
| `accounts` | owner_id, name, kind (`checking`/`digital`/`wallet`/`investment`), opening_balance, opening_date, archived_at |
| `credit_cards` | owner_id, name, brand, limit, closing_day, due_day, pay_account_id |
| `categories` | parent_id, name, kind (`expense`/`income`), icon, is_system |
| `transactions` | **evento financeiro** (ver abaixo) |
| `transaction_splits` | transaction_id, member_id, share_bps (soma = 10000) ou amount fixo |
| `installment_plans` | transaction_template, total_amount, count, first_due, card_id |
| `installments` | plan_id, number, amount, invoice_id, due_date, status (`scheduled`/`posted`/`paid`/`anticipated`) |
| `invoices` | card_id, period_start, period_end (fechamento), due_date, total_posted, status (`open`/`closed`/`paid`), paid_by_transfer_id |
| `transfers` | from_account_id, to_account_id, amount, date, kind (`own`/`card_payment`/`reimbursement`/`settlement`) |
| `recurrences` | template, rrule, next_run, is_subscription |
| `budgets` | scope (`household`/`member`), member_id, category_id, month, limit_amount |
| `goals` | scope, member_id, name, target_amount, target_date, kind |
| `goal_contributions` | goal_id, amount, date, source_account_id |
| `investments` | owner_id, name, asset_class, institution, benchmark |
| `investment_movements` | investment_id, kind (`deposit`/`withdraw`/`yield`/`valuation`), amount, date |
| `documents` | storage_path, mime, sha256, uploaded_by, linked_transaction_id, retention |
| `reconciliations` | transaction_id, invoice_item_id, status, matched_by (`auto`/`user`), score |

**`transactions`** (coração do modelo):

```
id, household_id,
kind            expense | income                      -- transferências ficam em `transfers`
amount          bigint > 0
occurred_on     date      -- competência (data da compra)
posted_on       date      -- data no extrato/fatura (pode ser nula)
description, merchant, category_id
purchased_by    member    -- quem fez a compra
paid_by         member    -- quem efetuou o pagamento (derivado da fonte, editável)
beneficiary     member | null   -- a quem pertence; null = família
scope           personal | family
source_type     account | card | cash ;  source_id
privacy         detail | totals_only | hidden        -- só vale p/ scope=personal
status          realized | committed | pending_review
installment_id  null ou parcela
external_id     (FITID OFX, id do provedor)
fingerprint     hash(source, data, valor, merchant normalizado, nº parcela, ocorrência)
origin          manual | import | receipt | whatsapp | open_finance | recurrence
```

Índices únicos: `(household_id, source_id, external_id)` e `(household_id, source_id, fingerprint)` — garantem idempotência.

### 4.3 Importação, recibos, WhatsApp, IA, auditoria

| Tabela | Finalidade |
|---|---|
| `import_batches` | arquivo (sha256 único por cartão/período), formato, status, parser usado |
| `import_items` | linha bruta, normalizada, sugestão de categoria, `dup_status` (`none`/`exact`/`probable`/`receipt_match`), decisão do usuário |
| `receipts` | documento, extração (JSON), confiança, `engine` (`ocr`/`llm`), status de revisão |
| `whatsapp_identities` | member_id, phone_e164, verified_at, opt_in_at |
| `whatsapp_messages` | wa_message_id **único** (idempotência do webhook), direção, tipo, estado do fluxo, vínculo com receipt/transaction |
| `ai_usage` | household_id, user_id, feature, provider, model, tokens_in/out, cost_micros_brl, request_id |
| `ai_budgets` | household_id, month, limit_micros_brl, hard_stop |
| `audit_log` | actor_id, entity, entity_id, action, before, after, at, ip/origin |
| `plans` / `subscriptions` | SaaS (futuro) |

### 4.4 Segurança por linha (RLS)

- Função `is_member(household_id)` (`security definer`, `stable`) usada em todas as políticas.
- **Leitura de `transactions`**: `is_member(household_id)` **e** (`beneficiary_or_buyer = auth.uid()` **ou** `scope = 'family'` **ou** existe `sharing_grants` válido **e** `privacy = 'detail'`).
- Linhas `totals_only` **não** são legíveis na tabela por terceiros. O consolidado consome a view/função `family_totals(household, month)` (`security definer`) que devolve apenas `(mês, bucket, soma)` onde o bucket é `"Privado"` — nunca descrição, categoria ou itens.
- `hidden`: invisível a todos exceto o dono e **não entra** no consolidado.
- Escrita: somente o dono do lançamento (ou membro com `family` scope); `household_id` imutável.
- Storage: bucket privado; caminho `household_id/member_id/...`; URL assinada de curta duração.
- Testes de RLS em SQL (usuário A, B, usuário de outro núcleo) são parte da definição de pronto.

---

## 5. Regras de consolidação financeira

Cada regra vira função pura + teste.

| # | Regra | Como é aplicada |
|---|---|---|
| R1 | Transferência entre contas próprias **não é despesa nem receita** | Fica em `transfers`; só move saldo entre contas |
| R2 | **Pagamento de fatura não duplica** as compras | Pagamento = `transfers.kind='card_payment'` (saída da conta, baixa a fatura). A despesa já existe na compra |
| R3 | Despesa compartilhada **aparece uma vez** no consolidado | Consolidado soma `amount` do lançamento; divisão (`transaction_splits`) só distribui a *parte de cada membro* |
| R4 | Reembolso entre membros **não é receita** | `transfers.kind='reimbursement'/'settlement'`; reduz o saldo de acerto, não entra em receitas |
| R5 | Parcelamento tem **projeção futura** | `installments` agendadas; futuras = *compromisso*, não despesa realizada |
| R6 | Realizado ≠ comprometido | Dashboard separa "realizado no mês" de "comprometido nos próximos meses" |
| R7 | Visão individual = gastos pessoais + **minha parte** dos familiares | `minha_parte = round(amount × share)`; sobra de centavo vai ao pagador |
| R8 | Visão do parceiro respeita privacidade | `detail` visível; `totals_only` mascarado ("Privado"); `hidden` fora |
| R9 | Consolidado familiar inclui pessoais `detail` e `totals_only`; **exclui `hidden`** | Verificação: *Eu + Parceiro(a) visíveis = Família* |
| R10 | **Acerto de contas**: saldo = Σ(pago pelo membro nos gastos familiares) − Σ(parte do membro) − reembolsos recebidos | Exibido como "Fulano deve R$ X a Beltrano" |
| R11 | Importação **idempotente** | Índice único por `fingerprint`/`external_id`; reimportar o mesmo arquivo não cria nada |
| R12 | Despesa registrada por foto/WhatsApp **concilia** com a fatura | Match por valor + data (±3 dias) + similaridade do estabelecimento; vira `reconciled`, nunca soma duas vezes |
| R13 | Histórico preservado | Edição gera `audit_log`; exclusão é lógica; conciliações guardam quem/quando |
| R14 | Estorno/chargeback reduz a despesa original, não vira receita | `kind=expense` com valor negativo vinculado ao original |

Regime padrão do dashboard: **competência** (data da compra, parcelas por fatura — D2). Visão de **caixa** (quando o dinheiro sai da conta) disponível em relatórios.

---

## 6. Planejamento das integrações

### 6.1 Importação PDF / CSV / OFX
Pipeline: `upload → hash do arquivo → detectar formato → parser → normalizar → dedupe → sugerir categoria → revisão → commit`.
- **OFX/CSV**: parsers determinísticos (OFX usa `FITID` como `external_id`).
- **PDF**: 1º extração de texto + parsers por emissor (regex versionadas por banco); 2º fallback com IA **apenas** nas linhas/páginas que o parser não resolveu; PDF escaneado → OCR.
- Parcelas detectadas por padrões (`PARC 2/3`, `02/10`) e ligadas a um `installment_plan` existente quando houver.
- Duplicidade em 3 níveis: **exata** (fingerprint), **provável** (mesma data+valor, texto diferente), **conciliável** (comprovante pendente).
- Nunca grava sem a etapa de revisão.

### 6.2 Notas fiscais (câmera)
`foto → compressão no cliente → upload privado → OCR convencional → regras → se confiança baixa, IA com imagem → revisão → transação + documento vinculado`.
Opcional futuro: ler o **QR Code da NFC-e** (chave de acesso) para dados exatos; a consulta pública varia por estado, então entra só depois de validar viabilidade por UF.

### 6.3 WhatsApp
- **Somente WhatsApp Business Platform (Cloud API oficial)**. Sem bibliotecas não oficiais, sem automação de número pessoal.
- Número exclusivo do assistente; cada membro conversa 1:1. Identificação por **telefone verificado** (código enviado pelo app → confirmação no WhatsApp); mensagens de números não vinculados recebem apenas orientação de cadastro.
- Fluxo: webhook (assinatura validada, `wa_message_id` único) → fila → mídia baixada pela API → pipeline de 6.2/áudio→texto → resposta com **botões de confirmação** → só após "Sim" grava a transação.
- Consultas (saldo, orçamento, gastos do mês) usam as tools do assistente, sem inventar valores.
- Restrições a considerar: janela de atendimento de 24 h (fora dela só *templates* aprovados), verificação do negócio pela Meta, cobrança por tipo de conversa/mensagem.
- **Grupos**: a Cloud API passou a ter suporte a grupos para empresas, mas com **requisitos de elegibilidade e limites que preciso validar na documentação oficial e na sua conta antes de prometer**. Plano: spike na v1.0; se inviável, mantém o 1:1 (decisão D6).

### 6.4 Open Finance (fase futura)
- Consumo via **provedor autorizado** (agregador regulado), com consentimento do usuário e revogação no app. O sistema **nunca** vê nem guarda senha ou credencial bancária; guarda apenas o identificador do consentimento e tokens do provedor, criptografados.
- A arquitetura já prevê `origin = 'open_finance'` e `external_id`, passando pelo mesmo pipeline de dedupe/revisão.

### 6.5 IA
- `AiProvider` (interface) → adaptadores por provedor; roteamento por tarefa (barato para classificar, mais capaz para documentos complexos).
- **Tools determinísticas** expostas à IA: `get_period_totals`, `get_category_breakdown`, `compare_periods`, `get_budget_status`, `get_installment_commitments`, `get_goal_progress`, `simulate_purchase`, `simulate_goal`, `list_subscriptions`, `detect_anomalies`. A IA recebe o JSON retornado e redige a explicação; respostas com valores devem citar a tool usada.
- Guardrails: sem ações de movimentação de dinheiro, sem recomendação de produto financeiro, dados filtrados pelas permissões do usuário que perguntou, limites de tamanho de contexto.

### 6.6 n8n
Usar só para: lembretes de vencimento, resumo semanal por WhatsApp/e-mail, alertas de orçamento. Disparado por eventos do app; sem acesso direto ao banco com `service_role`.

---

## 7. Estimativa de custos operacionais

Premissas (família típica): ~150 lançamentos/mês, 2 faturas importadas/mês, ~20 comprovantes, ~200 mensagens de WhatsApp, ~60 perguntas ao assistente. **Valores de referência em USD, a confirmar nos sites oficiais**; câmbio de planejamento R$ 5,50/US$.

| Item | Início (1 família) | ~100 famílias |
|---|---|---|
| Supabase (Pro, inclui Auth/Storage/DB) | ~US$ 25/mês | ~US$ 25–75 |
| Hospedagem do app (Vercel Pro ou similar) | ~US$ 20/mês | ~US$ 20–50 |
| Domínio, e-mail transacional, monitoramento | ~US$ 5–15/mês | ~US$ 30–60 |
| IA (classificação, notas, assistente) | **~R$ 3–12/família/mês** com OCR convencional + roteamento | proporcional, controlado por orçamento |
| OCR convencional | frações de centavo por página; muitas vezes gratuito/baixo | baixo |
| WhatsApp Cloud API | mensagens de serviço (resposta dentro de 24 h) tendem a ser gratuitas; notificações ativas por *template* são cobradas por mensagem | depende do volume de templates |
| Open Finance (provedor) | n/a no MVP | tipicamente cobrança por conexão ativa; cotar |
| **Total inicial aproximado** | **≈ US$ 50–60 fixos + IA** (≈ R$ 300–350) | custo por família cai com escala |

Controles: `ai_budgets` com teto mensal e parada rígida, cache de respostas por hash de entrada, OCR antes de IA, lote noturno para classificação, limite de imagens/dia, modo manual sempre disponível.

---

## 8. Roadmap por versões

Cada versão entrega: objetivo, funcionalidades, código executável, migração SQL, `.env.example`, documentação, instruções, checklist de homologação, testes e limitações. Nada aprovado é removido.

| Versão | Objetivo | Entrega principal | Testes obrigatórios |
|---|---|---|---|
| **v0.1 Fundação** | Base segura e multi-núcleo | Auth, household, convite do 2º membro, design system claro/escuro, PWA shell, migrações base, RLS | RLS (3 usuários, 2 núcleos), formatação pt-BR |
| **v0.2 Contas e lançamentos** | Registrar o dia a dia | Contas, categorias, receitas/despesas, divisão, privacidade por gasto, cadastro rápido, transferências, seletor Eu/Parceiro/Família | Consolidação R1–R4, R7–R10, privacidade |
| **v0.3 Cartões** | Faturas e parcelas | Cartões, faturas, parcelas, projeção, pagamento de fatura | R2, R5, R6, cálculo de fechamento/vencimento |
| **v0.4 Dashboard e orçamento** | Visão gerencial | Dashboard completo, orçamentos, alertas, comparações | Orçamento×realizado, saldo projetado |
| **v0.5 Importação CSV/OFX** | Entrada em lote | Pipeline com revisão, dedupe, idempotência | Reimportação, duplicidade 3 níveis |
| **v0.6 Importação PDF** | Faturas em PDF | Parsers por emissor + fallback IA, parcelas detectadas | Conjunto de PDFs reais anonimizados |
| **v0.7 Notas fiscais** | Foto → lançamento | Câmera, OCR, IA sob demanda, revisão, conciliação com fatura | R12, medição de custo por nota |
| **v0.8 Metas e patrimônio** | Planejamento | Metas, aportes, simulações, investimentos, evolução patrimonial | Simulador de prazo, patrimônio individual×família |
| **v0.9 Assistente IA** | Conversa sobre os dados | Tools determinísticas, chat, insights, controle de custo | "Sem valores inventados" (testes com respostas conferidas) |
| **v1.0 WhatsApp** | Registro por mensagem | Verificação de telefone, foto/texto/áudio, confirmação, consultas | Idempotência do webhook, número desconhecido, janela de 24 h |
| **v1.1 Relatórios** | Fechar o ciclo | Relatórios mensais/anuais/por usuário, fluxo de caixa, exportações, backup/exclusão de conta | Totais batendo com o dashboard |
| **v1.2 Qualidade** | Prontidão para uso diário | Offline-first de lançamentos, push, desempenho, acessibilidade, auditoria visual | Responsividade, Lighthouse |
| **v2.x SaaS** | Outras famílias | Planos, cobrança, onboarding, Open Finance, suporte | Isolamento entre núcleos em escala |

---

## 9. Principais riscos técnicos

| # | Risco | Impacto | Mitigação |
|---|---|---|---|
| R1 | Parsing de PDFs muda por banco/layout | Alto | Parsers versionados + fallback IA + revisão obrigatória + corpus de PDFs de teste |
| R2 | Grupos de WhatsApp podem não ser elegíveis | Médio | 1:1 com número exclusivo como padrão; spike antes de prometer |
| R3 | Privacidade "só total" vaza por subtração com 2 membros | Médio | Aviso explícito ao usuário; opção `hidden`; agregação mínima |
| R4 | RLS mal escrita vaza dados entre famílias | Crítico | Testes SQL automatizados, revisão dupla, `security definer` mínimos |
| R5 | Custo de IA fora de controle | Médio | Orçamento com parada rígida, OCR primeiro, métricas por feature |
| R6 | Alucinação de valores pela IA | Alto | Tools determinísticas, validação de números citados, prompts que proíbem cálculo |
| R7 | Conciliação errada (duplicar/ocultar gasto) | Alto | Match só sugerido quando o score é alto, confirmação do usuário, desfazer |
| R8 | Arredondamento na divisão | Médio | Centavos inteiros; sobra atribuída ao pagador; testes por propriedade |
| R9 | Regras fiscais/regulatórias (LGPD, Open Finance, WhatsApp) | Alto | Consentimentos, política de retenção, exclusão/exportação, revisão jurídica antes do SaaS |
| R10 | Next.js desta versão difere do que conheço | Médio | Ler `node_modules/next/dist/docs/` antes de codificar, conforme `AGENTS.md` |
| R11 | Fuso horário/fechamento de fatura | Médio | Datas como `date`, testes de virada de mês e de dia de fechamento |
| R12 | Reaproveitar o Meu Caixa gera acoplamento | Baixo | Decisão D1 |

---

## 10. Proposta visual do dashboard

Direção: sóbria e premium. Base em **azul-petróleo** com detalhe **latão**; fundo porcelana frio no claro e petróleo noturno no escuro. Números grandes em serifa elegante, interface em sans humanista. Cores de membro (azul e rosa) usadas apenas para identificar *quem*; verde/âmbar/vermelho reservados para estado (dentro/atenção/estourado).

Ordem de leitura (mobile):
1. **Cartão principal**: saldo disponível, saldo projetado e, ao lado, patrimônio.
2. **Receita × despesa × taxa de economia** do mês, com *realizado* separado de *comprometido*.
3. **Distribuição de despesas** (rosca interativa) e **comparação com meses anteriores**.
4. **Próximos vencimentos** (faturas, boletos, parcelas).
5. **Orçamento**: barras com semáforo.
6. **Metas**: anéis de progresso.
7. **Insights de IA**: 2–3 frases, cada uma citando o cálculo que a originou.

Interações: seletor Eu/Parceiro/Família sempre visível; botão **+** (cadastro em 3 toques: valor, categoria, confirmar) e botão **câmera**; tocar no cadeado de um gasto troca o nível de privacidade.

Acessibilidade: contraste AA, estado nunca só por cor, alvos de toque ≥ 44 px, respeita `prefers-reduced-motion`.

---

## 11. Protótipo navegável do Premium Workspace

Arquivo: `prototype/index.html` (também publicado como artefato). É **estático e sem backend**: dados fictícios, nada é enviado ou salvo em servidor.

O que nele é **real** (calculado em tempo de execução a partir dos dados de exemplo): consolidação Eu/Parceiro/Família, privacidade por gasto, divisão e acerto de contas, faturas e projeção de parcelas, orçamento, simulação de metas, **leitor de CSV com detecção de duplicidade, parcelas e conciliação**, relatório por membro e as respostas do assistente.

O que é **ilustração, não integração**: leitura de nota fiscal por IA (a tela mostra valores de exemplo), fluxo do WhatsApp (conversa roteirizada), OFX/PDF (não lidos), IA conversacional (apenas perguntas pré-definidas respondidas por funções locais).

---

## Próximo passo

Aprove ou ajuste a arquitetura, as decisões D1–D8 e o protótipo. Com a aprovação, inicio a **v0.1 Fundação** com migrações, RLS e seus testes.
