# Changelog

## 0.2.0 — Clientes e dashboard (aguardando homologação)

- Cadastro de clientes com CPF/CNPJ (inclusive alfanumérico), status, datas, responsáveis e anotações.
- Contatos, contas vinculadas, documentos privados (contratos restritos) e histórico de atividades.
- Catálogo de serviços e contratações com valor, cobrança, vigência e situação.
- Painel com indicadores de clientes e contratos, gráficos e filtros.
- Permissões novas: `clients.view`, `clients.manage`, `clients.financial`, `services.manage`.
- Exclusão de cliente é lógica (os dados são preservados).
- Telas carregadas sob demanda; limites de upload em `public/.user.ini`.

Atualização a partir da 0.1.0: duas migrations novas, sem alterar dados existentes. As funções padrão recebem
as permissões novas; funções personalizadas não mudam.

## 0.1.0 — Fundação

- Estrutura Laravel 13 + React/TypeScript/Vite/Tailwind, servidos na mesma origem.
- Autenticação por sessão: login, recuperação de senha, 2FA (TOTP e códigos de recuperação), gestão de sessões.
- Multiorganização com isolamento no backend; convites; funções padrão e personalizadas; exceções por usuário.
- Identidade visual por agência (nome, cor, logotipo, fuso).
- Auditoria, cabeçalhos de segurança, CSRF e limites de tentativas.
- Layout responsivo com modo claro e escuro.
- Comandos `app:install`, `app:doctor`, `app:reset-2fa`; um único Cron Job.
- O projeto anterior do repositório foi movido para `legacy/meu-caixa/`.
