# Banco de dados (V0.1)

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

## Regras para evoluir

- Alterações só por **novas** migrations; nunca editar uma já aplicada em produção.
- Produção: `php artisan migrate --force`. Nunca usar `migrate:fresh`, `refresh`, `reset` ou o seeder.
- Valores monetários futuros: `DECIMAL(14,2)` (nunca `FLOAT`).
