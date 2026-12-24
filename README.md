# PH Growth Studio

Plataforma de gestão para agência de marketing digital (PH Growth). Versão atual: **0.15.0 — Comparação de períodos no relatório**.

Backend Laravel 13 (API), frontend React + TypeScript + Vite + Tailwind, banco MariaDB/MySQL. Sem Docker, Redis,
VPS ou serviços pagos. Português do Brasil, fuso `America/Sao_Paulo`.

## O que já existe

Login, recuperação de senha, verificação em duas etapas, sessões; organizações, usuários, convites, funções e
permissões (com exceções por usuário); identidade visual por agência; auditoria; layout responsivo claro/escuro.

Clientes (cadastro, CPF/CNPJ, contatos, responsáveis, contas, documentos privados, histórico), catálogo de
serviços, valores contratados e painel com filtros por período, cliente e tipo de serviço.

Para anexar arquivos de até 10 MB localmente, ajuste no `php.ini`: `upload_max_filesize=12M` e
`post_max_size=14M`.

## Rodar localmente

Requisitos: PHP 8.3+ (extensões `curl dom fileinfo gd intl mbstring openssl pdo_mysql xml zip`), Composer 2,
Node 20.19+ ou 22.12+, MariaDB 10.11+ ou MySQL 8+.

1. Crie o banco (e um usuário com acesso a ele):

```sql
CREATE DATABASE ph_studio CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

2. Backend:

```bash
cd backend
composer install
cp .env.example .env          # preencha DB_USERNAME e DB_PASSWORD
php artisan key:generate
php artisan migrate
php artisan app:install       # cria a agência e o seu usuário (pede a senha)
php artisan serve             # http://127.0.0.1:8000
```

3. Frontend (outro terminal):

```bash
cd frontend
npm install
npm run dev                   # abra http://localhost:5173
```

Acesse sempre por `http://localhost:5173` (é o `APP_URL` local, usado nos links de convite e de senha).
E-mails em modo local não são enviados: aparecem em `backend/storage/logs/`.

## Testes

Os testes usam um banco separado, **apagado a cada execução**: crie `ph_studio_test` e dê acesso ao mesmo usuário.

```bash
cd backend && php artisan test
```

```bash
cd frontend && npm run typecheck && npm run build
```

## Documentação

[Arquitetura](ARCHITECTURE.md) · [Banco](DATABASE.md) · [API](API.md) · [Segurança](SECURITY.md) ·
[Implantação](DEPLOYMENT.md) · [Homologação](docs/HOMOLOGACAO-V0.10.md) · [Roadmap](ROADMAP.md) ·
[Changelog](CHANGELOG.md) · [Handoff](HANDOFF.md)

`legacy/meu-caixa/` guarda o sistema que ocupava este repositório (finanças pessoais em Next.js). Não faz parte
do PH Growth Studio e foi apenas movido, sem alterações.
