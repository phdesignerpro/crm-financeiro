# Changelog

## 0.4.0 — Projetos e tarefas (aguardando homologação)

- Projetos ligados a clientes (ou internos), com responsável, prazo, percentual de conclusão e modelos reutilizáveis.
- Tarefas em quadro, lista e calendário; prioridade, subtarefas, checklist, dependências, recorrência e entregas.
- Comentários, anexos privados, histórico e horas (lançamento manual ou cronômetro).
- Avisos no sistema (atribuição e comentários) e entregas próximas no painel.
- Permissões novas: `projects.view`, `projects.work`, `projects.manage`. A função Colaborador ganha ver e atualizar.

Atualização a partir da 0.3.0: uma migration nova, sem alterar dados existentes.

## 0.3.0 — CRM comercial

- Funil Kanban com arrastar e soltar (e seletor de etapa para toque e teclado), busca e filtro por responsável.
- Leads com origem, valor, serviço de interesse, responsável, histórico de contatos e follow-up.
- Motivo obrigatório ao marcar uma perda; etapas do funil personalizáveis.
- Propostas com itens mensais e avulsos, numeração por agência e PDF gerado no servidor.
- Conversão do lead fechado em cliente, com contato e serviço contratado.
- Relatório de conversão, vendas fechadas, previsão ponderada, origens e motivos de perda.
- Indicadores comerciais no painel.
- Permissões novas: `crm.view`, `crm.manage`, `crm.settings` (Proprietário, Administrador e Gerente).
- Script `atualizar.sh`: atualização com backup em um comando.
- Dependência nova: `dompdf/dompdf`.

Atualização a partir da 0.2.0: uma migration nova, sem alterar dados existentes.

## 0.2.0 — Clientes e dashboard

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
