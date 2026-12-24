# API interna

Mesma origem, JSON, sessão em cookie. Requisições que alteram dados enviam `X-XSRF-TOKEN` (cookie obtido em
`GET /api/csrf`). Erros: 401 sem sessão · 403 sem permissão · 404 inexistente ou de outra organização ·
419 CSRF · 422 validação (`errors`) · 423 confirmar senha · 429 excesso de tentativas. Não há tokens para
integrações externas nesta versão.

## Autenticação (Fortify), prefixo `/api/auth`

| Método e rota | Corpo |
|---|---|
| POST `/login` | `email`, `password` → `{two_factor}` |
| POST `/two-factor-challenge` | `code` ou `recovery_code` |
| POST `/logout` | |
| POST `/forgot-password` | `email` |
| POST `/reset-password` | `token`, `email`, `password`, `password_confirmation` |
| PUT `/user/profile-information` | `name` |
| PUT `/user/password` | `current_password`, `password`, `password_confirmation` |
| POST `/user/confirm-password` | `password` |
| POST, DELETE `/user/two-factor-authentication` | exige senha confirmada |
| POST `/user/confirmed-two-factor-authentication` | `code` |
| GET `/user/two-factor-qr-code`, `-secret-key`, `-recovery-codes` | exige senha confirmada |

## Aplicação, prefixo `/api`

| Método e rota | Permissão |
|---|---|
| GET `/me`; POST `/organizations/switch` (`organization_id`) | autenticado |
| GET, DELETE `/profile/sessions`; DELETE `/profile/sessions/{id}` | autenticado |
| GET `/organization`, `/organization/logo` | `organization.view` (logo: qualquer membro) |
| PATCH `/organization` (`name`, `primary_color`, `timezone`); POST, DELETE `/organization/logo` | `organization.manage` |
| GET `/members?search=&page=` | `users.view` |
| PATCH `/members/{id}` (`role_id`, `is_active`, `granted`, `revoked`) | `users.manage` |
| GET `/invitations` | `users.view` |
| POST `/invitations` (`email`, `role_id`), DELETE `/invitations/{id}` | `users.manage` |
| POST `/invitations/lookup`, `/invitations/accept` (`token`, …) | pública, com o token |
| GET `/roles` | `roles.view` ou `users.manage` |
| POST `/roles`, PATCH/DELETE `/roles/{id}` (`name`, `permissions`) | `roles.manage` |
| GET `/audit-logs?page=` | `audit.view` |
| GET `/up` (fora de `/api`) | verificação de saúde |

## Clientes (V0.2)

| Método e rota | Permissão |
|---|---|
| GET `/dashboard?from=&to=&client_id=&service_type=` | `clients.view` (valores: `clients.financial`) |
| GET `/services`; POST, PATCH `/services[/{id}]` (`name`, `type`, `is_active`) | `clients.view`; `services.manage` |
| GET `/clients?search=&status=&page=`, GET `/clients/{id}` | `clients.view` |
| POST, PATCH, DELETE `/clients[/{id}]`; GET `/clients/assignees` | `clients.manage` |
| POST, PATCH, DELETE `/clients/{id}/contacts[/{id}]` | `clients.manage` |
| POST, DELETE `/clients/{id}/accounts[/{id}]` | `clients.manage` |
| GET `/clients/{id}/services` | `clients.view` |
| POST, PATCH, DELETE `/clients/{id}/services[/{id}]` | `clients.manage` e `clients.financial` |
| GET, POST, PATCH, DELETE `/clients/{id}/folders[/{id}]` | `clients.view` (ler), `clients.manage` (alterar) |
| GET `/clients/{id}/documents[/{id}]` | `clients.view` (contratos: `clients.financial`) |
| POST, DELETE `/clients/{id}/documents[/{id}]` (multipart `title`, `category`, `file`) | `clients.manage` |
| GET, POST `/clients/{id}/activities` (`type`, `body`) | `clients.view`; `clients.manage` |

## CRM (V0.3)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/crm/board`, `/crm/owners`, `/crm/report`, `/crm/stages` | `crm.view` |
| POST, PATCH, PUT, DELETE | `/api/crm/stages…` | `crm.settings` |
| POST, PATCH, DELETE | `/api/leads…` (`move`, `activities`, `proposals`) | `crm.manage` |
| POST | `/api/leads/{id}/convert` | `crm.manage` e `clients.manage` (mais `clients.financial` para criar o serviço) |
| GET | `/api/leads/{id}` | `crm.view` |
| PATCH, DELETE, POST | `/api/proposals/{id}`, `/proposals/{id}/status` | `crm.manage` |
| GET | `/api/proposals/{id}/pdf` | `crm.view` |

Valores de leads e propostas são visíveis a quem tem `crm.view`.

## Projetos e tarefas (V0.4)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/projects…`, `/projects/options`, `/tasks…`, `/project-templates`, `/attachments/{id}`, `/timer` | `projects.view` |
| POST, PUT, DELETE | `/api/tasks/{id}/status`, `checklist`, `comments`, `attachments`, `time`, `timer`; `/timer/stop`, `/time/{id}` | `projects.work` |
| POST, PATCH, DELETE | `/api/projects…`, `/tasks/{id}`, `/project-templates…` | `projects.manage` |
| GET, POST | `/api/notices`, `/notices/read` | próprios avisos |

## Financeiro (V0.5)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/finance/options`, `entries`, `summary`, `recurrences`, `export.csv`, `report.pdf`, `health` | `finance.view` |
| POST, PATCH, DELETE | `/api/finance/entries…`, `generate`, `recurrences…`, `categories…`, `settings`, `invoice-month` | `finance.manage` |

## Social media (V0.6)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/social/options`, `posts…`, `assets…`, `links` | `social.view` |
| POST, PATCH, DELETE | `/api/social/posts…`, `assets…`, `links…` | `social.manage` |
| POST | `/api/approval/lookup`, `/approval/decide` | público, pelo código do link |
| GET | `/api/approval/{link}/assets/{asset}` | URL assinada, válida por 2 horas |

## Tráfego pago (V0.7)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/traffic/accounts`, `accounts/{id}/notes`, `report?client_id&account_id&from&to&compare_from&compare_to`, `weekly` (mesmos parâmetros) | `traffic.view` |
| POST, PATCH, DELETE | `/api/traffic/accounts…`, `notes/{id}` | `traffic.manage` |
| POST | `/api/traffic/accounts/{id}/import` (multipart: `file`, `dry_run`, `mapping`, `format`) | `traffic.manage` |
| DELETE | `/api/traffic/accounts/{id}/metrics` (`from`, `to`) | `traffic.manage` |
| POST | `/api/traffic/weekly/analysis` (5 por minuto; aceita `compare_from`, `compare_to`) | `ai.use` |

## Sites (V0.8)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/sites/options`, `/api/sites`, `/api/sites/{id}` | `sites.view` |
| POST, PATCH, DELETE | `/api/sites…`, `renewals/{id}`, `renewals/{id}/renew`, `logs/{id}` | `sites.manage` |
| POST | `/api/sites/{id}/check` (10 por minuto) | `sites.manage` |

## Relatórios e IA (V0.9)

| Método | Rota | Permissão |
|---|---|---|
| GET | `/api/reports`, `/api/reports/{id}`, `{id}/pdf?internal=1` | `reports.view` |
| POST, PATCH, DELETE | `/api/reports…`, `{id}/refresh`, `{id}/links`, `links/{id}` | `reports.manage` |
| POST | `/api/reports/{id}/analyze` (5 por minuto) | `ai.use` |
| GET, PUT, DELETE, POST | `/api/ai/settings`, `/api/ai/models` | `ai.manage` |
| POST | `/api/report-link/lookup` | público, pelo código do link |
| GET | `/api/report-link/{link}/pdf` | URL assinada, válida por 1 hora |

## Integrações (0.10.0)

| Método | Rota | Permissão |
|---|---|---|
| GET, PUT, DELETE | `/api/integrations`, `/api/integrations/meta…` | `integrations.manage` |
| POST, DELETE | `/api/social/posts/{id}/schedule` | `social.manage` |
| POST | `/api/traffic/accounts/{id}/sync` | `traffic.manage` |
| GET, POST | `/api/traffic/accounts/{id}/coach` (POST: `from`, `to`, `notes`, `page`; 4 por minuto) | `traffic.view`; POST também `ai.use` |
| GET, PUT, DELETE | `/api/integrations/google` | `integrations.manage` |
| POST | `/api/integrations/google/authorize` (devolve a URL do Google) | `integrations.manage` |
| GET | `/api/integrations/google/callback` (retorno do OAuth, confere o `state` da sessão) | `integrations.manage` |
| GET, PUT | `/api/integrations/google/accounts`, `/api/integrations/google/account` | `integrations.manage` |
| GET | `/api/media/{asset}/{validade}/{assinatura}/{nome}` | público, endereço temporário assinado |

Desde a 0.10.4: `DELETE /api/social/posts/{id}/publications` (`social.manage`) apaga o post das redes.
