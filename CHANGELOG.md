# Changelog

## 1.0.0

- Backup diário (`backup.sh`), com 7 dias guardados e aviso no `app:doctor` se atrasar.
- `php artisan app:configurar-email`: configura o SMTP e testa, sem mostrar a senha.
- Compressão e cache de longa duração dos arquivos do sistema, para abrir mais rápido.
- Revisão de segurança e desempenho (ver SECURITY.md). Sem migração de banco.

## 0.21.0 — Celular

- Tabelas de usuários, auditoria, projetos e financeiro viram cartões em telas pequenas.
- Abas quebram em linhas em vez de ficarem escondidas; indicadores do CRM e da saúde da empresa em duas colunas; calendário de conteúdos compacto; logo no topo.
- Campos com 16px no celular, para o iPhone não dar zoom; ajustes em Funções, Organização e na janela de tarefa.
- Auditoria mostra o nome das ações do financeiro e das integrações.
- Sem migração de banco.

## 0.20.1

- Ícone da aba com o foguete da PH Growth, em arquivo novo para o navegador não mostrar o antigo.
- Sem migração de banco.

## 0.20.0 — Identidade PH Growth

- Logo da PH Growth no menu, nas telas de acesso e no ícone da aba; menu preto, destaques em vermelho e modo escuro neutro.
- A cor padrão passa a ser o vermelho da marca. Quem escolheu outra cor em Organização mantém a sua.
- Com migração de banco.

## 0.19.0 — Pastas do cliente

- Cliente → Arquivos (antes "Documentos"): atalhos para as pastas do Google Drive (pasta do cliente, materiais, documentos, calendário editorial, conteúdos, relatórios e outras). Só o link é guardado; o acesso continua controlado pelo Drive.
- Com migração de banco.

## 0.18.1

- Entradas recorrentes para clientes fixos: "Repetir todo mês" no lançamento (vale também para despesa). A aba "Despesas fixas" virou "Recorrentes", com entradas e saídas, cliente e nota fiscal.
- Aviso quando o cliente já tem mensalidade no contrato, para não cobrar em dobro.
- Com migração de banco.

## 0.18.0 — Saúde da empresa

- Financeiro → Saúde da empresa: entradas, imposto, custos fixos e variáveis, pró-labore, INSS, lucro, total para o dono, mínimo a faturar, caixa hoje e previsto.
- Receita com "Emite nota fiscal" e alíquota (padrão 6%); o imposto do mês vira uma despesa estimada com vencimento no dia 20 seguinte, ajustável ao valor real da guia. Receitas de serviços contratados já saem com nota.
- Despesas fixas anuais; categorias com grupo (fixo, variável, pró-labore, INSS, imposto) e novas categorias padrão.
- Lançamentos antigos continuam sem nota; há um botão para marcar o mês inteiro.
- Com migração de banco.

## 0.17.0 — Gestor de tráfego IA

- Tráfego → Gestor IA: diagnóstico por área, plano de ação explicado, termos para negativar, textos para testar e glossário. Lê na hora palavras-chave, índice de qualidade, termos pesquisados, anúncios, orçamento e conversões (Google), criativos, públicos e posicionamentos (Meta) e o HTML da página de destino. Só sugere; nada é alterado nas plataformas.
- Usa o provedor, a chave e o limite mensal do Intelligence; cada análise envia bem mais dados que a semanal e custa mais. Ainda não testado com conta e chave reais.
- Política de privacidade atualizada com os novos dados.
- Com migração de banco (`ai_analyses`: conta e período).

## 0.16.2

- Google Ads: vincular usa a mesma lista de contas exibida na tela, sem consultar o Google de novo; se a consulta falhar, mostra o motivo em vez de "conta não encontrada".
- Sem migração de banco.

## 0.16.1

- Páginas públicas `/sobre`, `/privacidade` e `/termos`, pedidas pela tela de consentimento do Google. E-mail de contato em `CONTACT_EMAIL` (padrão contato@phgrowth.com.br).
- Sem migração de banco.

## 0.16.0 — Google Ads

- Integrações: conexão com o Google Ads (OAuth), vínculo de contas (inclusive de conta administradora) com os clientes e escolha do que conta como lead. Compras entram como vendas e faturamento.
- Tráfego pago: "Buscar no Google", atualização automática pelo cron e inclusão no "Atualizar dados dos anúncios" do relatório semanal.
- Usa a Google Ads API v26, sem developer token (desativado pelo Google); o nível de acesso é o do projeto do Google Cloud. Ainda não testado com uma conta real.
- Com migração de banco (`google_settings` e `ad_accounts.login_id`).

## 0.15.1

- Tráfego pago: período, comparação, cliente e conta escolhidos valem para Resultados e Relatório semanal e continuam ao trocar de tela (enquanto a aba do navegador estiver aberta). Botão "Última semana completa" volta ao padrão do relatório.
- Sem migração de banco.

## 0.15.0 — Comparação de períodos

- Tráfego → Resultados e Relatório semanal: escolha com o que comparar (período anterior, mesmos dias do mês anterior ou datas livres). O texto avisa quando os períodos têm durações diferentes, e a IA recebe os dois períodos.
- Relatórios: datas de comparação opcionais; tela, PDF e link do cliente mostram a comparação, com leads e custo anteriores por campanha.
- Relatórios sem o limite de 3 meses por período.
- Sem migração de banco.

## 0.14.2

- Concordância no relatório quando o período não é de 7 dias ("do período anterior").

## 0.14.1

- Tráfego pago sem limite de período nos resultados e no relatório semanal; a busca na Meta divide períodos longos sozinha (a Meta guarda 37 meses). Datas com o ano em períodos longos.

## 0.14.0 — Análise do relatório semanal

- Botão "Gerar análise com IA": escreve a análise e os próximos passos a partir das campanhas do período e do anterior, das otimizações registradas e de uma observação opcional. Não envia o nome do cliente; usa o provedor, a chave e o limite do Intelligence. Ainda não testado com chave real.
- A análise automática (sem IA) agora diz como está o resultado e sugere próximos passos com base nas campanhas.
- Sem migração de banco.

## 0.13.0 — Relatório semanal para o cliente

- Aba "Relatório semanal" no Tráfego pago: mensagem pronta no formato da agência, com comparação com a semana anterior e análise por regras (sem IA), editável, com copiar e abrir no WhatsApp.
- Vem com a última semana completa (segunda a domingo); o período pode ser alterado. Avisa quando os dados da Meta podem estar incompletos.
- Sem migração de banco.

## 0.12.0 — Painel de campanhas

- Resultados do Tráfego pago em formato de painel: indicadores com tendência, gráfico de desempenho (diário, semanal ou mensal), funil, divisão da verba e resumo das campanhas com situação.
- Atalhos de período (7 dias, 30 dias, este mês, mês passado).
- Sem migração de banco.

## 0.11.1

- O menu lateral não mostra mais a barra de rolagem (continua rolando) e ficou mais compacto.
- As colunas do funil se ajustam à largura da tela; as barras de rolagem que restam são finas.

## 0.11.0 — Visual novo e análise de tráfego

- Menu lateral agrupado, com a agência, o usuário e o tema; barra superior com o nome da tela, busca rápida (Ctrl K) e data.
- Visão geral com indicadores, receita x despesa de 6 meses, próximas tarefas, projetos em andamento e operação por área. Os blocos anteriores continuam abaixo.
- Clientes em cartões (serviços e mensalidade), projetos em tabela, totais por etapa no CRM, lista "Conteúdos previstos" no calendário e item "Tarefas" no menu.
- Tráfego pago: análise do período por regras (sem IA), CPM e conversão de clique em lead, gráficos de custo por lead e de investimento por campanha, agrupamento por mês em períodos longos.
- Sem migração de banco.

## 0.10.6

- Janelas fecham ao clicar fora (com aviso se houver algo digitado) e pela tecla Esc.

## 0.10.5

- O histórico do conteúdo fica recolhido; os comentários continuam visíveis.
- "Publicar em" não aparece mais num conteúdo já publicado nas redes escolhidas.

## 0.10.4 — Apagar post das redes

- Botão "Apagar das redes" para o que o próprio sistema publicou (Instagram exige a permissão `instagram_manage_contents`).

## 0.10.3 — Imagem da publicação automática

- O link que a Meta usa para baixar imagens e vídeos passa a levar a assinatura no caminho (na Hostinger, o formato anterior respondia 403).
- Mensagens de erro longas não alargam mais a janela do conteúdo.

## 0.10.2 — Período mantido no Tráfego

- O período escolhido em Resultados não volta mais ao mês atual ao trocar de aba.

## 0.10.1 — Períodos antigos no Tráfego

- "Buscar na Meta" permite escolher o período (até um ano por vez, últimos 37 meses).
- Resultados aceitam períodos de até 3 anos e não somem com os campos de data quando há erro.

## 0.10.0 — Integração com a Meta

- Tela de Integrações: token da Meta cifrado, Página/Instagram e conta de anúncios por cliente.
- Publicação automática no Instagram e Facebook de conteúdo aprovado, no horário agendado.
- Resultados do Meta Ads por campanha e por dia, automáticos ou sob demanda.
- Permissão nova: `integrations.manage` (proprietário e administrador).

Atualização a partir da 0.9.0: uma migration nova.

## 0.9.0 — Relatórios e PH Growth Intelligence

- Relatório por cliente (tráfego, social media, entregas, manutenção) com versão do cliente e interna, em PDF.
- Link protegido para o cliente, com validade e cancelamento.
- Análise por IA (Anthropic, OpenAI ou Google), com evidências, limite mensal e registro de uso e custo.
- Chave de API cifrada no servidor; a IA não altera campanhas e o texto ao cliente é sempre revisado por uma pessoa.
- Permissões novas: `reports.view`, `reports.manage`, `ai.use`, `ai.manage`.

Atualização a partir da 0.8.0: uma migration nova e uma dependência PHP (`anthropic-ai/sdk`), já incluída no pacote.

## 0.8.0 — Sites e landing pages

- Cadastro de sites por cliente, com plataforma, hospedagem, responsável e local do acesso (sem senhas).
- Vencimentos de domínio, hospedagem e serviços, com avisos a 30 dias, 7 dias e no dia.
- Monitoramento pelo cron: no ar ou fora do ar (alerta após duas falhas) e validade do certificado SSL.
- Histórico de manutenções; alertas no painel e no sino.
- Permissões novas: `sites.view`, `sites.manage` (todas as funções padrão).

Atualização a partir da 0.7.0: uma migration nova. Nenhuma mudança no cron da hospedagem.

## 0.7.0 — Tráfego pago

- Contas de anúncios (Meta Ads e Google Ads) por cliente, com meta de custo por lead.
- Importação de relatórios CSV com prévia e escolha de colunas; reimportar não duplica; é possível apagar um período.
- Investimento, cliques, CTR, CPC, leads, CPL, vendas, CPA e ROAS, comparados ao período anterior, por campanha.
- Histórico de otimizações e resumo do mês no painel.
- Permissões novas: `traffic.view`, `traffic.manage` (todas as funções padrão).

Sincronização automática com as APIs não faz parte desta versão. Atualização a partir da 0.6.0: uma migration nova.

## 0.6.0 — Social media

- Calendário e lista de conteúdos por cliente; redes, formato, data, responsável e legenda.
- Fluxo: rascunho, revisão, com o cliente, ajustes, aprovado, agendado, publicado.
- Link de aprovação para o cliente, sem login, com validade e cancelamento.
- Biblioteca de arquivos por cliente (imagem, MP4 e PDF até 10 MB, ou link externo para vídeo).
- Avisos de aprovação e ajuste; indicadores no painel.
- Permissões novas: `social.view`, `social.manage` (todas as funções padrão).

Publicação automática via Meta não faz parte desta versão. Atualização a partir da 0.5.0: uma migration nova.

## 0.5.0 — Financeiro

- Receitas e despesas com categorias, vencimento, baixa, estorno e atraso.
- Mensalidades geradas dos serviços contratados e despesas fixas, sem duplicar (cron diário e botão).
- Resumo com lucro por mês, fluxo de caixa, inadimplência, despesas por categoria e resultado por cliente.
- Verba de anúncios separada de receita, despesa e lucro.
- Exportação em CSV e PDF; indicadores do mês no painel.
- Dia de vencimento no serviço contratado.
- Permissões novas: `finance.view`, `finance.manage` (só Proprietário e Administrador).

Atualização a partir da 0.4.0: uma migration nova, sem alterar dados existentes. No primeiro cron das 4h11,
são geradas as mensalidades do mês atual para os serviços já contratados.

## 0.4.0 — Projetos e tarefas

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
