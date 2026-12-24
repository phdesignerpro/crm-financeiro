# Banco de dados

| Tabela | Conteúdo | Pontos importantes |
|---|---|---|
| `organizations` | Agências (workspaces) | `slug` único; `primary_color`, `logo_path`, `timezone`, `plan`, `settings` |
| `users` | Contas (e-mail único global) | hash bcrypt; segredo 2FA criptografado; `current_organization_id` |
| `memberships` | Usuário ↔ organização | único por par; `role_id`, `is_active`, `granted`/`revoked` (exceções) |
| `roles` | Funções por organização | `permissions` (JSON); `is_system` para as padrão |
| `invitations` | Convites | só o SHA-256 do token; expira em 7 dias; uso único |
| `audit_logs` | Auditoria | somente inclusão pela aplicação; retenção configurável |
| `sessions`, `password_reset_tokens`, `cache*`, `jobs*`, `failed_jobs` | Infraestrutura do Laravel | |

Relações: `organizations` 1—N `roles`, `memberships`, `invitations`, `audit_logs`; `users` 1—N `memberships`.
`memberships(role_id, organization_id)` referencia `roles(id, organization_id)`.

## Clientes (V0.2)

| Tabela | Conteúdo | Pontos importantes |
|---|---|---|
| `services` | Catálogo da agência | nome único por organização; `type`; `is_active` |
| `clients` | Clientes | `document` sem máscara; `status`; exclusão lógica (`deleted_at`) |
| `client_contacts`, `client_accounts` | Contatos e contas | sem senhas |
| `client_services` | Contratações | `amount DECIMAL(14,2)`, `billing`, `status`, vigência |
| `client_documents` | Metadados dos arquivos | arquivo em `storage/app/private`; `category` |
| `client_activities` | Histórico | automático (`system`) e manual |
| `client_membership` | Responsáveis internos | |

## Regras para evoluir

- Alterações só por **novas** migrations; nunca editar uma já aplicada em produção.
- Produção: `php artisan migrate --force`. Nunca usar `migrate:fresh`, `refresh`, `reset` ou o seeder.
- Valores monetários futuros: `DECIMAL(14,2)` (nunca `FLOAT`).

## CRM (V0.3)

- `pipeline_stages`: etapas por organização (`kind` = open, won, lost; `probability` usada na previsão).
- `leads`: exclusão lógica; `closed_at` marca ganho ou perda; `client_id` impede conversão repetida.
- `lead_activities`: histórico de contatos e movimentações.
- `proposals`: número sequencial único por organização; itens em JSON; totais calculados no servidor.

## Projetos e tarefas (V0.4)

- `projects` e `tasks` (exclusão lógica; um nível de subtarefa em `parent_id`; checklist em JSON).
- `task_dependencies`, `task_events` (comentários e histórico), `task_attachments`, `time_entries`.
- `project_templates` (tarefas em JSON com prazo relativo) e `notices` (avisos por usuário).
- Recorrência: a próxima tarefa é criada ao concluir a atual (`recurrence_spawned` impede duplicar).

## Financeiro (V0.5)

- `finance_entries` (`kind` = income, expense, ad_spend; exclusão lógica; `competence` = 1º dia do mês).
- `finance_recurrences` (despesas fixas) e `finance_categories`; `client_services.due_day`.
- V0.18: `finance_settings` (alíquota, dia, base do imposto, saldo inicial); `finance_entries.tax_rate` e `tax_month` (a despesa estimada do mês, única por organização); `finance_categories.cost_group`; `finance_recurrences.frequency`; V0.18.1: `finance_recurrences.kind`, `client_id`, `tax_rate`.
- V0.19: `client_folders` (nome e link https por cliente).
- Índices únicos (contrato, mês) e (despesa fixa, mês) impedem geração repetida.

## Social media (V0.6)

- `social_posts` (exclusão lógica; datas em UTC), `social_assets`, `social_post_assets`, `social_events`.
- `social_approval_links`: guarda só o SHA-256 do código, com validade e cancelamento.

## Tráfego pago (V0.7)

- `ad_accounts`, `ad_campaigns`, `ad_metrics` (uma linha por campanha e dia, única), `ad_notes`.
- Indicadores (CTR, CPL, ROAS etc.) não são gravados: são calculados na consulta.

## Sites (V0.8)

- `sites` (cadastro e último resultado do monitoramento), `site_renewals`, `site_logs`.

## Relatórios e IA (V0.9)

- `reports` (fotografia dos números em JSON), `report_links` (só o hash do código).
- `ai_settings` (chave cifrada com `APP_KEY`), `ai_analyses` (resultado, tokens, custo e erros).

## Integração com a Meta (0.10.0)

- `meta_settings`, `social_channels` (tokens cifrados) e `social_publications` (única por conteúdo e rede).
- Novas colunas: `social_posts.auto_publish`, `ad_accounts.lead_event/synced_at/sync_error`, `ad_campaigns.external_id`.

## Google Ads (0.16.0)

- `google_settings` (uma por organização): client ID, chave secreta e token de renovação cifrados, frequência de atualização.
- `ad_accounts.login_id`: conta administradora usada para acessar a conta de anúncios.

## Gestor de tráfego IA (0.17.0)

- `ai_analyses` ganhou `ad_account_id`, `period_from` e `period_to`.
