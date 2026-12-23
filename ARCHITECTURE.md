# Arquitetura

```
Navegador ── HTTPS ──> Apache/LiteSpeed (public_html)
                          ├─ /app/*   arquivos compilados do React
                          └─ demais   index.php → Laravel (/api/*, e a página do SPA)
Cron (1 min) ─> schedule:run ─> fila no banco, limpezas, heartbeat
Laravel ─> MariaDB/MySQL
```

## Diretórios

```
backend/                 Laravel
  app/Actions/Fortify    senha e perfil
  app/Console/Commands   app:install, app:doctor, app:reset-2fa
  app/Http               controllers da API e middlewares (organização, cabeçalhos)
  app/Models             + Concerns/BelongsToOrganization
  app/Services           auditoria, provisionamento, regras de concessão, sessões
  app/Support            catálogo de permissões e contexto da organização
frontend/src             lib/ (API, sessão, tema) · components/ · pages/
scripts/                 geração do pacote de publicação
legacy/meu-caixa/        projeto anterior (fora do escopo)
```

## Decisões

| Decisão | Motivo |
|---|---|
| Mesma origem (Laravel serve o SPA) | Sem CORS e sem token no navegador |
| Sessão em cookie HttpOnly + CSRF, com Fortify | Recursos oficiais; 2FA e recuperação prontos e mantidos |
| Sem Sanctum por enquanto | Não há cliente de API além do próprio SPA; adicionar quando houver |
| Um banco, coluna `organization_id` | Simples de operar na hospedagem compartilhada e preparado para SaaS |
| Permissões próprias (catálogo em código) | Poucas regras, auditáveis e testadas; sem dependência extra |
| `Schedule::call` para fila | `Schedule::command` usa `proc_open`, que pode estar desativado |
| Datas em UTC, exibidas no fuso da agência | Evita erros de horário; agendamentos futuros ficam corretos |
| Frontend compilado antes do envio | O servidor não precisa de Node |

## Isolamento entre organizações

1. O middleware `org` define a organização pelo **vínculo ativo do usuário**, nunca por parâmetro do navegador.
2. Models com `BelongsToOrganization` filtram por ela e **lançam erro** se não houver contexto.
3. Registros de outra organização respondem 404 (inclusive por ID direto).
4. O banco impede um vínculo com função de outra organização (chave estrangeira composta).
5. Consultas entre organizações exigem `withoutGlobalScope('organization')` explícito.

**Todo novo módulo** deve: ter `organization_id` indexado, usar o trait, registrar permissões em
`app/Support/Permissions.php`, autorizar no controller e ter teste de isolamento.

## Clientes e dashboard

- Tabelas filhas usam chave composta `(client_id, organization_id)`; rotas aninhadas usam `scopeBindings`.
- Valores e contratos exigem `clients.financial`; o histórico nunca registra valores automaticamente.
- O painel calcula tudo em consultas SQL sobre o que está cadastrado. "Mensalidades contratadas" = serviços
  mensais ativos, vigentes na data final do filtro, de clientes ativos. Não é receita recebida, e como o
  status não tem histórico, datas passadas usam o status atual.
- O catálogo não tem exclusão: serviços são desativados.

"Workspace" e "organização" são a mesma entidade. Planos e assinaturas têm apenas o campo reservado `plan`.

## Compatibilidade com Hostinger Business

Compatível em princípio: PHP 8.3+, MariaDB/MySQL, Composer/SSH e Cron Jobs. **Confirmar no seu plano** (limites
variam e não foram testados em um servidor Hostinger): versão do PHP na web e no terminal, extensões, intervalo
mínimo do Cron, pasta raiz do subdomínio e envio SMTP. `php artisan app:doctor` verifica a maior parte.

Limites que afetam versões futuras: sem processos permanentes (publicações agendadas saem pelo Cron, com atraso de
até alguns minutos); vídeos grandes esbarram em limites de upload, tempo e disco; coleta de anúncios precisará ser
feita em lotes. A migração para VPS troca apenas a configuração (supervisor para a fila, Redis opcional).
