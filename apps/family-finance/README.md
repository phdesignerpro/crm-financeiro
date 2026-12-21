# PH Family Finance — v0.1 Fundação

App Next.js 16 + TypeScript + Tailwind 4 + Supabase (Auth, Postgres, RLS). Fica em `apps/family-finance`, **isolado** do "Meu Caixa" da raiz do repositório (decisão D1 da arquitetura). Proposta completa: `docs/family-finance/ARQUITETURA.md`.

## Objetivo
Base segura e multi-núcleo sobre a qual os módulos financeiros serão construídos: contas de usuário, núcleo familiar, convite do segundo membro, permissões de compartilhamento, auditoria e isolamento total entre famílias.

## Funcionalidades desta versão
- Cadastro e login por e-mail/senha (Supabase Auth), sessão renovada no `proxy.ts`.
- Criação do núcleo familiar (quem cria é o **titular**).
- Convite por link: gerado só pelo titular, vale 7 dias, funciona somente para o e-mail informado, uso único, revogável. O token em texto puro é mostrado uma vez; no banco fica só o hash SHA-256.
- Remoção de membro pelo titular (revoga automaticamente permissões compartilhadas).
- Tabela `sharing_grants` (quem compartilha o quê com quem) com RLS; a interface de permissões entra na v0.2.
- Log de auditoria gravado por trigger, imutável, com visibilidade restrita.
- Design system do Premium Workspace (tokens claro/escuro), manifesto PWA, telas em pt-BR.
- Domínio puro e testado: dinheiro em centavos (`parseBRL`, `formatBRL`, `splitByBps`), datas `dd/mm/aaaa` e fuso `America/Sao_Paulo`, `safeNext`.

Não há telas financeiras ainda (começam na v0.2). Nada é simulado: sem Supabase configurado o app mostra uma página de configuração.

## Instalação
Requisitos: Node 22+, um projeto Supabase (idealmente região São Paulo).

```bash
cd apps/family-finance
npm install
cp .env.example .env.local   # preencha URL e chave anon do Supabase
```

1. No Supabase, rode `supabase/migrations/0001_fundacao.sql` (SQL Editor ou `supabase db push`).
2. Authentication → URL Configuration: defina *Site URL* igual a `NEXT_PUBLIC_APP_URL` e adicione `<URL>/entrar` às Redirect URLs.
3. Authentication → Providers → Email: mantenha a confirmação de e-mail ligada e a senha mínima em 10 caracteres.
4. `npm run dev` e abra http://localhost:3000.

A chave `service_role` **não é usada** e nunca deve receber prefixo `NEXT_PUBLIC_`.

## Testes
```bash
npm test            # domínio: dinheiro, datas, safeNext (38 testes)
npm run typecheck
npm run build
npm run test:rls    # sobe um Postgres temporário e roda 50 verificações de RLS
```
`test:rls` precisa dos binários do PostgreSQL (14+); como root usa o usuário `postgres`. Ele simula o schema `auth` do Supabase (`supabase/tests/auth_stub.sql`), aplica as migrações e executa `supabase/tests/rls.sql` com quatro usuários em dois núcleos.

### Testes realizados nesta entrega
| Área | Resultado |
|---|---|
| Dinheiro: parse/format pt-BR, divisão em centavos (inclui teste de propriedade com 2000 casos: soma das partes = total) | passou |
| Datas: dd/mm/aaaa, horário 24 h, virada do dia em São Paulo (03:00 UTC) | passou |
| `safeNext` contra redirecionamento aberto | passou |
| RLS: isolamento entre famílias, papéis, convite (e-mail errado, reuso, expirado, revogado), escrita direta bloqueada, permissões, auditoria imutável, usuário removido, anônimo | passou |
| Teste dos testes: ao trocar a política de `household_members` por `using (true)` o teste de RLS **falha** como esperado | confirmado |
| `tsc --noEmit`, `next build`, servidor de produção sem Supabase (página de configuração, cabeçalhos de segurança, manifesto) | passou |

## Checklist de homologação (a executar por você, com um projeto Supabase real)
- [ ] Migração aplica sem erro em um projeto novo.
- [ ] Criar conta A, confirmar e-mail, entrar; cair em "Crie o núcleo".
- [ ] Criar núcleo; ver Início com 1 membro.
- [ ] Em Família, convidar o e-mail da conta B; copiar o link.
- [ ] Abrir o link em outra sessão: sem login vai para cadastro; criar conta B com **o mesmo e-mail**; aceitar; B vê o núcleo com 2 membros.
- [ ] Tentar aceitar o mesmo link com outro e-mail: deve recusar.
- [ ] B não vê o botão de convidar nem remover.
- [ ] Criar conta C com outro núcleo: C não vê nada do núcleo de A e B.
- [ ] A remove B: B volta para "Crie o núcleo" e não acessa mais nada.
- [ ] Tema claro/escuro alternam e persistem; layout correto em 390 px de largura.
- [ ] Conferir em Authentication → Logs que não há erros de política.

## Limitações conhecidas
- **Fluxos de tela não foram exercitados contra um Supabase real neste ambiente** (sem acesso a um projeto). O que foi verificado: SQL/RLS contra Postgres real, domínio, tipos e build. Os formulários e server actions seguem a API oficial, mas a homologação acima é necessária.
- O harness de RLS usa um `auth` simulado; comportamentos específicos do Supabase (ex.: papéis gerenciados, `auth.uid()` via JWT) devem ser reconferidos na homologação.
- Convites não são enviados por e-mail (link copiado manualmente).
- Um usuário pode pertencer a mais de um núcleo no banco, mas a interface usa o mais antigo; o seletor de núcleo vem com o SaaS.
- Sem recuperação de senha, MFA, exportação de dados e exclusão de conta (previstas para v1.1).
- Telefone/WhatsApp: a coluna e a verificação existem no esquema, mas só o servidor poderá gravá-las (v1.0).
- Sem service worker/offline: apenas manifesto (offline na v1.2).
- Fontes via `next/font/google` (baixadas no build).
