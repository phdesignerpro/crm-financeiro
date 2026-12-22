# PH Family Finance — v0.7.5 IA para faturas (OpenAI) · renda prevista · edição

As versões anteriores seguem intactas; cada uma estende a anterior. A v0.7.1 vem primeiro, depois a v0.7, a v0.6 e as demais.

App Next.js 16 + TypeScript + Tailwind 4 + Supabase (Auth, Postgres, RLS). Fica em `apps/family-finance`, **isolado** do "Meu Caixa" da raiz do repositório (decisão D1 da arquitetura). Proposta completa: `docs/family-finance/ARQUITETURA.md`.



---
## Publicação (Hostinger ou outra hospedagem Node.js)

O app é uma aplicação Next.js com servidor (login, ações e rotas de download): precisa de hospedagem **Node.js 20.9 ou mais nova** (a Hostinger oferece 22 por padrão). Não funciona como site estático nem em plano só de PHP.

**Antes de publicar**
1. No Supabase, as migrações `0001` a `0021` aplicadas, uma por vez, em ordem.
2. Tenha em mãos a URL do projeto e a chave **anon** do Supabase. **Nunca** use a chave `service_role`, e chaves de IA só no servidor.
3. Já tenha o domínio com HTTPS (a instalação no celular exige).

**Hostinger (Websites, Criar site, aplicação Node.js, importar do GitHub)**
1. Repositório `crm-financeiro`, branch `claude/kind-gates-iztuee` (depois, o branch principal).
2. **Root directory:** `apps/family-finance` (a raiz do repositório é outro app).
3. Framework: Next.js; Node 22; instalar `npm install`; build `npm run build`; start `npm start`.
4. **Variáveis de ambiente, antes do primeiro build** (as `NEXT_PUBLIC_*` são embutidas no momento do build):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (o endereço final, com `https://`, sem barra no fim)
   - opcionais, só se usar a IA: `OPENAI_API_KEY` ou `ANTHROPIC_API_KEY` e as demais do `.env.example`
   Se mudar uma `NEXT_PUBLIC_*` depois, é preciso refazer o build.
5. No Supabase, **Authentication, URL Configuration:** Site URL = o endereço do app; Redirect URLs com `https://seu-dominio/entrar`.
6. Abrir o endereço, criar a conta (ou entrar), testar Início, um lançamento, Relatórios e Backup. No celular, instalar o app.

**Limites a conhecer:** PDFs de fatura de até 5 MB (o servidor aceita 6 MB por ação; alguns planos limitam o envio, então teste um PDF grande); o app não guarda dados offline; o backup do banco é do Supabase.

## v1.7 — Despesa recorrente (aluguel, internet…)

- No **Novo lançamento**, a **Frequência** agora vale também para **despesas pagas em conta**: avulso, "todo mês até dezembro", "por 12 meses" ou "por 24 meses" (a mesma escolha vale para receitas). Um lançamento por mês, no mesmo dia.
- Os meses seguintes aparecem como **Previsto** (pela data) e entram no saldo quando a data chega; contam em "Despesas previstas" e no "Disponível de verdade" dos próximos 30 dias.
- **No cartão** a frequência não aparece (use as parcelas). Em dezembro, "até dezembro" cria só o do mês; escolha 12 ou 24 meses.
- **Limitação:** cada mês é um lançamento independente (não há "série"): para mudar o valor do aluguel ou encerrar, edite ou exclua um por um. Se quiser "alterar/excluir este e os próximos", é a próxima melhoria.
- **Instalar:** `git pull`; aplicar no Supabase a migration `supabase/migrations/0026_despesa_recorrente.sql`; reimplantar. Sem a migration, a opção de repetir despesa dá erro ao salvar (receita recorrente continua funcionando).
- **Testes:** `vitest` (recorrência), RLS v1.7 (`rls_v20.sql`; o teste v0.8 passou a recusar só repetição em cartão), com verificação por mutação; `tsc`, `build`; formulário conferido na tela. Não conferido com o seu Supabase real.

## v1.6 — Investimentos (substitui Patrimônio no menu)

- Novo menu **Investimentos**, no estilo do Meu Caixa: caixas (total investido, valor atual, valorização, rentabilidade, aportes do mês), gráfico de **alocação** por categoria, **aportes mensais** (6 meses) e a lista da carteira com aplicado, atual, rentabilidade e liquidez.
- Cada investimento tem nome, instituição, categoria (Reserva/liquidez, CDB, Tesouro, Renda fixa, Ações, FIIs, ETFs, Cripto, Previdência, Outros), objetivo, liquidez, vencimento e rentabilidade contratada (texto livre). Filtro por categoria.
- **Movimentar:** aporte (soma no aplicado e no atual), resgate (tira do atual; o aplicado cai na mesma proporção, custo médio; resgate maior que o atual é recusado) e **atualizar valor atual** (rendimento). Cada movimentação aparece no histórico e pode ser apagada (tudo é recalculado).
- Pessoal (só você vê) ou da família (todos veem e movimentam; só quem criou edita e exclui). **Excluir** tira da tela e mantém o histórico no banco.
- **Não mexe em contas:** aportes e resgates são um controle da carteira (decisão tomada com você). O valor atual é informado por você; não há cotação nem consulta a bancos.
- **Reserva de emergência:** investimentos marcados como reserva (em Reserva) entram na conta pelo valor atual.
- **Patrimônio** saiu do menu e a rota antiga redireciona para Investimentos; bens e dívidas já cadastrados continuam guardados no banco (sem tela). O backup agora inclui os investimentos e as movimentações.
- **Instalar:** `git pull`; aplicar no Supabase a migration `supabase/migrations/0025_investimentos.sql`; reimplantar. **Sem a migration a página Investimentos e a Reserva dão erro.**
- **Testes:** `vitest` (10 novos, cálculo da posição e carteira), RLS v1.6 (`rls_v19.sql`, com 5 verificações por mutação), `tsc`, `build`; tela conferida em computador e celular, nos temas claro e escuro, com dados de exemplo. **Não conferido** com o seu Supabase real.
- **Limitações:** dívidas/financiamentos não têm tela por ora; não há importação de extratos de corretora, cotações automáticas, IR nem simulador; resgates de datas antigas são recalculados na ordem das datas.

## v1.5.1 — Início sem as caixas de patrimônio

- As caixas **Patrimônio líquido** e **Investimentos e bens** saíram do Início, que ficou com 8 caixas em duas linhas de 4. A página **Patrimônio** no menu, os dados nela cadastrados, o backup e o Assistente seguem como estavam; nada foi apagado.
- Sem migration. Testes: `tsc`, `vitest` (422), `build`.

## v1.5 — Consolidado do ano no Início

- No **Início** há o alternador **Mês | Ano**, ao lado de Eu/Família. **Mês** continua como sempre. **Ano** mostra o consolidado do ano (setas ‹ 2026 › trocam de ano):
  - Receitas, despesas, resultado e taxa de economia do ano, com a variação contra o ano anterior; média mensal de receita e de despesa.
  - Gráfico e tabela mês a mês (tocar no mês abre o Início daquele mês), com total do ano e uma coluna **Previsto** (entradas e despesas com data futura, que ainda não contam).
  - Gastos do ano por categoria e a variação contra o ano anterior. As 10 maiores despesas e o CSV continuam em Relatórios do ano.
- Usa as mesmas leituras dos Relatórios: respeita as visões Eu/parceiro/Família, a privacidade (privado só como total) e a regra de contagem do cartão. Só o realizado até hoje entra nos totais.
- **Correção:** o menu do seletor de mês não fechava ao tocar no mês que já estava aberto. Agora fecha ao tocar em qualquer opção, fora do menu ou com Esc.
- Sem migration. Testes: `tsc`, `vitest` (422), `build`; tela anual e fechamento do menu conferidos no navegador com dados de exemplo. **Não conferido** com os dados reais. Os cálculos do ano reaproveitam `buildReport` (já testado); a soma do "Previsto" é nova e não tem teste automatizado.
- **Limitação:** não há evolução do patrimônio mês a mês (o app não guarda o histórico de saldos).

## v1.4.4 — Renda e Início com a mesma regra para entrada com data futura

- Problema: uma entrada lançada como recebida, porém com **data futura** (ex.: hoje 22/12 e data 23/12), aparecia como "Recebido" na Renda, mas no Início ficava em "a receber" (a regra do app é que nada conta antes da data).
- Agora a **Renda** segue a mesma regra: entrada confirmada com data futura aparece em **A receber**, com a etiqueta "Cai em dd/mm/aaaa", e passa a **Recebida** sozinha quando a data chega. Os totais de Renda e Início passam a bater.
- Se o dinheiro já caiu, corrija a data para hoje em **Editar**.
- Sem migration. Testes: `vitest` (422; caso novo em `income.test.ts`), `tsc`, `build`.

## v1.4.3 — Escolher o mês direto

- Em **Início, Lançamentos, Renda e Insights**, tocar no nome do mês abre uma grade com os 12 meses (Jan a Dez), com troca de ano (‹ 2026 ›) e o atalho "Ir para o mês atual". As setas ‹ › de mês a mês continuam. O mês escolhido fica em destaque e o mês atual ganha contorno.
- Funciona sem JavaScript extra (elemento `details`); respeita o intervalo de anos 1990–2100. Sem migration.
- Testes: `tsc`; conferido na tela, nos temas claro e escuro, com largura de celular.

## v1.4.2 — Navegar por todas as faturas do cartão

- As abas de faturas agora incluem **todas** as faturas (também as já pagas e as de anos anteriores) e mostram uma janela de 9 em volta da selecionada, com **‹ Anteriores** e **Próximas ›**. Faturas de outro ano mostram o ano (ex.: "fecha 10/12/26").
- Antes, faturas pagas e passadas sumiam das abas, então não dava para voltar a elas (por exemplo, para registrar pagamento ou remover um pagamento).
- Sem migration. Testes: `tsc`; conferido o resultado no código, não na tela com dados reais.

## v1.4.1 — Excluir entrada na Renda

- Cada entrada da tela **Renda** (prevista, atrasada ou recebida) ganhou o botão **Excluir**, com confirmação. Logo depois aparece o aviso "Entrada excluída" com **Desfazer**.
- Só quem criou ou é o beneficiário da entrada (ou quem pagou, se for da família) vê o botão. Excluir uma entrada já recebida tira o valor do saldo da conta (o aviso de confirmação diz isso).
- Usa as mesmas funções do banco que Lançamentos (`delete_transaction` / `restore_transaction`); **sem migration**.
- Testes: `tsc`, `vitest` (422) e `build`. Não conferido com o Supabase real.

## v1.4 — Pagar fatura: data do vencimento e "paga por outra pessoa"

- **Data padrão:** ao registrar o pagamento, a data já vem com o **vencimento da fatura** escolhida (e muda quando você troca de fatura). Dá para editar.
- **Sem conta:** no campo "Pagar com" há a opção **Paga por outra pessoa**. Ela baixa a fatura e libera o limite, mas **não debita nenhuma conta sua** (caso do cartão emprestado). O pagamento fica marcado "Pago por outra pessoa" e pode ser removido como os demais. O formulário aparece mesmo que você não tenha conta cadastrada.
- **Banco:** `transfers.from_account_id` passa a aceitar nulo **somente** para pagamento de fatura (regra `transfers_origin_account`); `pay_invoice` aceita conta nula. Saldo das contas, "Disponível de verdade" e os totais não mudam por esse pagamento. Só o dono do cartão registra pagamento (teste `rls_v18.sql`, com verificação por mutação).
- **Instalar:** `git pull`; aplicar no Supabase a migration `supabase/migrations/0024_pagamento_sem_conta.sql`; reimplantar. Sem a migration, a opção "Paga por outra pessoa" dá erro ao registrar (as demais formas seguem funcionando).
- **Testes:** `tsc`, `vitest` (422), RLS v1.4 ok, `build` ok; formulário conferido na tela. **Não conferido:** contra o seu Supabase real.
- **Limitação:** o app não controla o que a outra pessoa te deve; para isso use Transferir ou reembolsar em Contas.

## v1.3.2 — Origem do lançamento com a cor do cartão

- Em **Lançamentos**, o nome do cartão aparece numa etiqueta **na cor escolhida para ele** (texto preto ou branco, conforme o contraste; borda fina para cores muito escuras). Contas seguem em texto simples.
- "**Você comprou**" (e o nome da outra pessoa, quando é dela) em **vermelho** nas despesas; nas entradas aparece "**Você recebeu**" em **verde**.
- Só aparência; sem migração. Testes: `tsc`, `vitest` (422) e `build` ok; conferido nos temas claro e escuro.

## v1.3.1 — Proteção contra datas com ano errado

- **Causa do erro "Data inválida: 253-01-07" no Início:** um lançamento de cartão foi salvo com ano 0252 (digitação, ex.: 15/12/0252). O cálculo das faturas gerou uma data de ano com 3 dígitos e a página inteira caiu.
- **Correção:** (1) o campo de data e o servidor só aceitam anos de **1990 a 2100** (lançamentos, metas, patrimônio, notas e importação); (2) as datas de fatura saem sempre com ano de 4 dígitos, então um dado ruim não derruba mais o Início.
- **Atenção:** um lançamento que **já esteja salvo** com ano errado continua no banco. Para achar e corrigir: abra `/lancamentos?m=0252-12` (troque pelo ano e mês errados), toque em editar e ponha a data certa; ou exclua. Em SQL (Supabase): `select id, occurred_on, description, amount from public.transactions where occurred_on < '1990-01-01' or occurred_on > '2100-12-31';`
- Sem migração. Testes: 422 passando.

## v1.3 — Contagem do cartão: pela compra ou pelo vencimento da fatura

- **Objetivo:** a fatura de dezembro com vencimento em 07/01 aparecia toda em dezembro. Isso é o **gasto real** de dezembro (visão de competência, o padrão), mas quem planeja o **caixa** quer ver o que sai em janeiro. Agora são as duas visões, à escolha.
- **Onde escolher:** tela **Cartões**, seção "Como contar o cartão nos totais do mês": *Pela data da compra* (padrão, como sempre foi) ou *Pelo vencimento da fatura*. A escolha é por pessoa e fica salva no banco (vale no celular e no computador).
- **Efeito:** na opção "vencimento", cada compra de cartão conta no mês em que a fatura dela vence (fechamento dia 1 e vencimento dia 7: compras de 02/12 a 01/01 contam em janeiro). Vale em Início, Lançamentos (e a exportação), Relatórios e Assistente. A lista continua mostrando a **data real da compra**. Um aviso em Lançamentos lembra qual base está ligada.
- **O que não muda:** nenhum lançamento é alterado; o limite, as faturas, o saldo das contas, o backup e a importação seguem com as datas reais.
- **Limites:** só vale para os **seus** cartões (o cartão de outra pessoa só o dono lê; as compras dele seguem pela data da compra na visão Família). Na opção "vencimento", o mês atual pode parecer mais leve até a fatura fechar. Parcelas futuras ainda não lançadas não entram.
- **Instalar:** `git pull`; aplicar no Supabase a migration `supabase/migrations/0023_contagem_cartao.sql`; reimplantar. Sem a migration o app continua funcionando pela data da compra, mas a escolha não é salva.
- **Testes:** `tsc`, `vitest` (419, 7 novos de `card-basis`), RLS v1.3 ok (com verificação por mutação), `build` ok. **Não conferido:** o fluxo contra o seu Supabase real.
- **Checklist:** Cartões, escolher "Pelo vencimento da fatura", abrir Lançamentos em dezembro e janeiro e ver a fatura da Inter mudar de mês; conferir o Início e Relatórios; voltar para "Pela data da compra" e ver tudo como antes.

## v1.2 — Editar e excluir cartões e contas

- **Objetivo:** preencher uma lacuna: depois de criado, o cartão só aceitava mudar a cor, e a conta não aceitava nada.
- **Cartão** (tela do cartão, "Editar cartão"): nome, limite, valor já em aberto, dia de fechamento e dia de vencimento. O dia de fechamento define a fatura de cada compra e os pagamentos são gravados por fatura, então ele só muda enquanto não houver pagamento de fatura registrado (o app explica; os demais campos mudam sempre).
- **Conta** (Contas, "Editar ou excluir" no cartão da conta): nome, tipo, saldo inicial e data do saldo inicial. Mudar o saldo inicial altera o saldo calculado da conta.
- **Excluir:** sem nenhum lançamento, o cartão ou a conta é apagado de vez. Com lançamentos, é **arquivado**: sai das telas e dos saldos, mas o histórico é preservado. O app confirma antes e avisa o que aconteceu. Um item arquivado não volta pela interface (limitação desta versão).
- **Segurança:** só o dono edita ou exclui (funções `update_card`, `delete_card`, `update_account`, `delete_account`, com a mesma RLS do resto). Parceiro e pessoas de fora são negados (teste `rls_v16.sql`, com verificação por mutação).
- **Instalar:** `git pull`; aplicar no Supabase (SQL Editor) a migration `supabase/migrations/0022_editar_cartao.sql`; reimplantar o site.
- **Testes:** `tsc`, `vitest` (412), RLS v1.2 ok e `build` ok. Telas conferidas com dados de exemplo. **Não conferido:** o fluxo completo contra o seu Supabase real.
- **Checklist de homologação:** editar limite e nome do cartão; mudar o vencimento; tentar mudar o fechamento de um cartão com fatura paga (deve recusar com mensagem); editar uma conta; excluir um cartão de teste sem lançamentos (some) e um com lançamentos (arquiva); cancelar a confirmação (nada acontece).
- **Limitações:** itens arquivados não são restauráveis pela tela; lançamentos antigos de uma conta ou cartão arquivado aparecem sem o nome da origem.

## Dependências e vulnerabilidades

Os alertas do `npm audit` (`tinypool`, `@vitest/mocker`) vinham do `vitest`, ferramenta de testes que não roda no site publicado. Atualizado para o vitest 5 (`npm audit`: 0 vulnerabilidades; 412 testes passando). Rodar `npm install` após o `git pull`. A Hostinger refaz a verificação sozinha após o próximo deploy.

## Build em hospedagens sem Turbopack

Algumas hospedagens (como a Hostinger compartilhada) têm uma biblioteca de sistema antiga e o Turbopack não roda lá. Por isso `npm run build` agora usa Webpack (`next build --webpack`), e o Tailwind entra pelo PostCSS (`@tailwindcss/postcss`, em `postcss.config.mjs`). O `npm run dev` continua com Turbopack. Rodar `npm install` após o `git pull`.

## v1.1.3 — Logotipo oficial e nome "PH Finance"

- **Logotipo oficial** (arquivos SVG da marca) na barra lateral e no menu do celular, no cabeçalho do celular, na tela de login e na tela "Sem conexão". O "P" e o nome seguem a cor do tema (preto no claro, branco no escuro e na barra lateral); o "H" com as barras é sempre vermelho `#E32636`.
- **Ícone do app** (instalado no celular, aba do navegador, tela inicial do iPhone): monograma oficial sobre preto, em 192, 512, *maskable* e `apple-touch-icon`.
- **Nome exibido:** "PH Finance" (antes "PH Family Finance") no título das abas, no manifesto do app instalado, na tela offline, no arquivo de backup e no assistente.
- **Arquivos da marca** em `public/brand/`: `logo-horizontal.svg`, `logo-horizontal-branco.svg`, `monograma.svg`, `monograma-branco.svg`. O código usa os mesmos vetores em `src/components/brand-mark.tsx` (`BrandLogo` e `BrandMark`); para trocar a marca, troque esse arquivo, `src/app/icon.svg` e os PNG de `public/`.
- Sem migração. Testes: `tsc`, `vitest` e `build` ok; visual conferido (barra lateral, tela offline e ícones). **Não conferido:** a tela de login com o logotipo, porque ela exige o Supabase configurado.
- Para o app já instalado mudar de ícone e de nome, desinstale e instale de novo.

## v1.1.2 — Identidade visual PH Finance (preto, grafite, vermelho, branco)

- **Paleta da marca:** preto `#0B0B0D`, grafite `#18181B`, vermelho `#E32636`, branco. Barra lateral grafite; tema escuro em preto/grafite; tema claro com cinzas neutros.
- **Vermelho de marca** nos botões principais, links, foco, aba ativa e marcador do menu. No tema escuro usa `#F0525F` (mais claro, para contraste).
- **Para o vermelho de marca não parecer alerta:** valores negativos e despesas continuam em vermelho semântico, mas barras de progresso, gráficos de uma série e a variação por "Disponível" ficaram em grafite neutro; informações (status "aberta", alertas "para saber") usam azul informativo discreto.
- **Avatares das listas:** Família em grafite, você em vermelho, outra pessoa em azul-petróleo.
- **Símbolo "PH" provisório** (P branco, H vermelho, sobre preto) na barra lateral, no login, nos ícones do app instalado e na página offline; cor da barra do navegador e fundo de abertura em grafite/preto.
- **Pendente:** substituir o símbolo provisório pelo arquivo oficial do logotipo (SVG ou PNG grande). Basta trocar `src/components/brand-mark.tsx`, `src/app/icon.svg` e os PNG de `public/` mantendo os nomes. Também falta decidir o nome exibido ("PH Finance" no logotipo × "PH Family Finance" no app).
- Sem migração. Testes: `tsc`, `vitest` e `build` ok; visual conferido (claro e escuro).

## v1.1.1 — Barra lateral grafite e tema escuro neutro

- **Barra lateral sempre grafite escura**, nos temas claro e escuro, no computador e no menu "Mais" do celular. No tema claro só o conteúdo à direita fica claro. Item ativo com fundo grafite mais claro e marcador à esquerda.
- **Tema escuro sem tom azulado:** fundo, cartões e linhas em grafite neutro (antes eram azul-marinho). O tema claro também ficou com cinzas neutros.
- O azul de marca continua só nas ações (botões, links, foco). Ícones do PWA e cor da barra do navegador não mudaram.
- Implementação: classe `.sidebar` em `globals.css`, que redefine as variáveis de cor só dentro da barra; nenhuma outra tela precisou mudar. Sem migração.
- Testes: `tsc`, `vitest` e `build` ok; visual conferido (claro, escuro e menu do celular).

## v1.1 — PWA (instalar no celular)

**Objetivo:** abrir o app pelo ícone na tela inicial, em tela cheia, sem a barra do navegador, sem mexer em nenhum dado.

**Funcionalidades**
- **Instalável:** manifesto completo (nome, cores, `standalone`, retrato), ícones PNG 192/512, ícone *maskable* para Android e `apple-touch-icon` para iPhone/iPad. Atalhos ao segurar o ícone: Novo lançamento, Cartões e Relatórios.
- **Botão "Instalar app"** no menu (lateral no desktop e em "Mais" no celular), no Chrome, Edge e Android. No iPhone/iPad não existe botão do sistema, então o menu mostra o caminho: Compartilhar, depois Adicionar à Tela de Início. Some sozinho quando o app já está instalado.
- **Sem conexão:** se o app for aberto sem internet, aparece uma página "Sem conexão" com o botão "Tentar de novo".
- **Segurança (decisão de projeto):** o service worker guarda **somente** essa página offline. Nenhuma tela, resposta de API ou dado financeiro fica no aparelho; tudo continua vindo da rede, com login e RLS. Por isso **o app não funciona offline** (nem para consulta).
- `sw.js` é servido sem cache e com CSP restrita; o login continua protegendo todas as telas (só `sw.js`, `/offline`, manifesto e ícones são públicos).
- O service worker só é registrado em produção (`npm run build` + `npm start`, ou o deploy). No `npm run dev` o app abre normalmente, mas não instala.

**Migração:** nenhuma.

**Testes rodados:** `tsc`, `vitest` (novos: manifesto, ícones existentes, comportamento do service worker em simulação: só intercepta navegação, nunca grava tela no cache, mostra a página offline sem internet) e `next build` ok. Em navegador real (build de produção com login ativo): manifesto e ícones servidos sem login, telas protegidas redirecionando para /entrar, service worker ativo, cache contendo só `/offline`, e a tela "Sem conexão" ao abrir `/inicio` offline. **Não testado:** instalação em aparelho físico (Android/iPhone) nem em HTTPS de verdade; é a sua homologação.

**Checklist de homologação**
1. Colocar o app em HTTPS (o deploy) ou rodar `npm run build` e `npm start` no computador (`localhost` conta como seguro).
2. Chrome/Edge: ícone de instalar na barra de endereço, ou o botão "Instalar app" no menu.
3. Android: menu do Chrome, Instalar app; abrir pelo ícone em tela cheia; segurar o ícone e ver os atalhos.
4. iPhone: Safari, Compartilhar, Adicionar à Tela de Início; abrir pelo ícone.
5. Com o app instalado, ligar o modo avião e abrir: deve aparecer "Sem conexão"; desligar e tocar em "Tentar de novo".
6. Conferir que o app instalado pede login normalmente e que o ícone (PH azul) está nítido.

**Limitações conhecidas**
- Não há modo offline de consulta, por escolha de privacidade.
- Não há notificações push nem sincronização em segundo plano.
- Ícone é o monograma "PH" provisório; para uma marca definitiva, troque os arquivos em `public/` mantendo os nomes.
- Instalação depende do navegador e do sistema; o iPhone exige o passo manual pelo Compartilhar.

## v1.0 — Relatórios, exportação e backup

**Objetivo:** fechar o ciclo do app: olhar o que aconteceu num período, levar os dados para planilha ou PDF e guardar uma cópia fora do app.

**Funcionalidades**
- **/relatorios:** período por **mês**, **ano** ou **intervalo livre** (datas em DD/MM/AAAA, até 36 meses), nas visões Eu / outra pessoa / Família. Mostra receitas, despesas, resultado e taxa de economia com variação contra o período anterior de mesma duração; receitas × despesas por mês (gráfico e tabela); despesas por categoria (subcategorias somadas na principal, com % e variação); as 10 maiores despesas. Só entra o realizado (previstos e receitas ainda não recebidas ficam de fora).
- **Privacidade:** igual ao resto do app. Gasto pessoal privado aparece só como "Privado (só total)", fora das 10 maiores e dos CSV (sai como "Gasto pessoal (privado)").
- **Imprimir / salvar PDF:** botão que abre a impressão do navegador, com layout limpo (sem menu); escolha "Salvar como PDF". Não é um gerador de PDF do servidor.
- **CSV:** lançamentos do período, categorias e mensal, em DD/MM/AAAA, vírgula decimal, BOM para o Excel e proteção contra fórmulas.
- **/backup:** baixa um JSON com tudo que a conta enxerga (contas, categorias, lançamentos, transferências, cartões e compras, metas, patrimônio, reserva). O arquivo é de máquina: datas aaaa-mm-dd e valores em centavos. Atalhos para CSV de lançamentos do ano.
- Menu: **Relatórios** (Planejamento) e **Backup** (Núcleo).

**Migração:** nenhuma. Só leituras, nada novo no banco.

**Testes rodados:** `tsc` ok; `vitest` ok (novos: `report` com período/comparação/categorias/privado, `backup`, `toTableCsv`); `next build` ok. Visual do relatório conferido em prévia (desktop, celular e intervalo livre, navegador em inglês). **Não testado com o seu Supabase:** as telas e os downloads precisam de login, então a homologação deles é sua.

**Checklist de homologação**
1. Relatórios, aba Mês: conferir receitas e despesas contra Início/Lançamentos do mesmo mês.
2. Aba Ano: gráfico com os 12 meses; subcategorias somadas na categoria principal.
3. Aba Período: digitar `01/01/2026` e `22/12/2026`; testar uma data inexistente e um intervalo invertido.
4. Trocar a visão (Eu / outra pessoa / Família) e conferir que o privado da outra pessoa só aparece como total.
5. Baixar os três CSV e abrir no Excel (acentos, vírgula, despesas negativas).
6. Imprimir / salvar PDF: sem menu lateral, cartões sem cortar.
7. Backup: baixar o JSON, abrir e conferir as contagens em `counts`; confirmar que não há dados de cartões da outra pessoa.

**Limitações conhecidas**
- **Não há restauração pelo app:** o backup serve para guardar, conferir e migrar manualmente.
- Backup não é automático nem criptografado; o backup do banco é do Supabase (depende do plano).
- Relatório usa só o realizado e não faz projeção; não há relatório por conta/cartão nem por pessoa dentro da Família.
- Intervalos livres têm limite de 36 meses.

## v0.12.2 — Datas sempre em DD/MM/AAAA

- **Problema:** o campo de data nativo do navegador segue o idioma do sistema e pode aparecer como mm/dd/aaaa.
- **Solução:** novo componente `DateInput` (`src/components/date-input.tsx`): digita-se só os números e a barra entra sozinha (`22122026` vira `22/12/2026`); o ícone abre o calendário para escolher. Valida data inexistente (31/02), mínimo e máximo, e bloqueia o envio com mensagem em português. O servidor continua recebendo `aaaa-mm-dd`, então nada muda no banco.
- Aplicado em todos os formulários com data: lançamento (novo e edição), renda recebida, contas (saldo inicial e transferência), pagamento de fatura, metas (prazo e aporte), patrimônio (valor em) e leitura de notas.
- Telas, exportação CSV e mensagens já usavam dd/mm/aaaa. **Regra daqui para a frente:** toda data mostrada ou digitada usa `formatDate`/`DateInput`; fuso America/Sao_Paulo e hora em 24 h.
- Sem migração. Testes: `maskDate` (3 novos); `tsc`, `vitest` e `build` ok. Conferido no navegador em inglês: digitação, máscara, calendário, data inexistente, limites e envio.

## v0.12.1 — Cartões, Contas e Insights no estilo do Meu Caixa

- **Cartões:** os cartões viram blocos selecionáveis (nome, fatura atual, disponível, barra de limite, alertas e faixa na cor do banco). Abaixo, as faturas do cartão escolhido (mês, fecha/vence, nº de compras, status e total) e o gráfico "Próximas faturas". "Abrir cartão" leva ao detalhe com compras, pagamento e cor.
- **Contas:** três contadores no topo e um cartão por conta, com ícone por tipo, saldo grande (vermelho se negativo), etiqueta de dono e de "Reserva".
- **Insights:** contadores por nível (urgente, atenção, para saber, bons sinais) e cada alerta num cartão com ícone, em duas colunas no desktop.
- O seletor de mês agora escreve "Dezembro de 2026".
- Sem migração. Checado em prévia com dados de exemplo; não testado com o seu Supabase.

## v0.12 — Reserva de emergência e Insights

**Objetivo:** acompanhar a reserva de emergência com meta em meses de custo de vida e reunir alertas e análise numa tela só.

**Funcionalidades**
- **/reserva:** você marca quais contas e investimentos são a sua reserva (só o dono marca os próprios). Nada é movido; é só uma identificação. Mostra reserva atual, % da meta, quanto falta, meses cobertos, previsão de conclusão pelo aporte mensal e a escada de metas de 3, 6, 9 e 12 meses.
- **Custo mensal de vida:** informado por você ou, em branco, a média dos seus gastos (o mesmo cálculo do Assistente).
- **Disponível de verdade (Início):** a reserva marcada em *contas* sai do cálculo e aparece como linha própria. Investimentos marcados não mexem no disponível (não estão no saldo).
- **/insights:** "Neste mês" (alertas do Início + saldo projetado negativo, faturas dos próximos 7 dias, metas atrasadas, situação da reserva) e "Análise dos últimos 6 meses" (o diagnóstico do Assistente, sem os itens de reserva para não haver dois números diferentes).
- **Assistente:** se houver contas ou itens marcados, a reserva dele passa a ser exatamente o que foi marcado; sem marcação, vale a regra antiga (saldo das contas + renda fixa).

**Migration (nova, aplicar no SQL Editor):** `0021_reserva.sql` (colunas `is_reserve` em `accounts` e `assets`, tabela `reserve_settings` por pessoa, funções `set_reserve_settings`, `set_account_reserve`, `set_asset_reserve`). Sem ela, o app abre normalmente, mas a marcação e a configuração da reserva não salvam.

**Testes rodados:** `tsc` ok; `vitest` 383 testes ok (novos: `reserve`, `insights-extra`, reserva em `available`); `next build` ok; RLS `rls_v15.sql` ("RLS v0.12: ok"), com verificação de mutação (dono, dívida não é reserva, leitura só da própria configuração). Visual conferido em prévia temporária (desktop e celular). Não testado com o seu Supabase.

**Checklist de homologação**
1. Aplicar `0021_reserva.sql`; `git pull`; reiniciar o `npm run dev`.
2. Em Reserva, marcar uma conta e um investimento; conferir o valor e que o Início desconta só a conta.
3. Definir meta (3/6/9/12), custo mensal e aporte; conferir % e previsão.
4. Deixar o custo em branco e conferir a sugestão (média dos gastos).
5. Com a outra pessoa: cada uma só marca as próprias contas; a configuração de uma não aparece para a outra.
6. Abrir Insights e conferir que a reserva não aparece com dois números diferentes.

**Limitações conhecidas**
- Não há gráfico de evolução da reserva em 12 meses: o app não guarda o histórico de quais itens estavam marcados.
- Não há "aportes e resgates" separados como no Meu Caixa; o valor vem dos saldos e valores já cadastrados.
- Reserva de investimentos mascarados (privados) da outra pessoa não entra na soma.
- Metas ainda ficam dentro do saldo no "Disponível".

## v0.11.3 — Início no estilo do dashboard do Meu Caixa

- **"Disponível de verdade" em destaque:** número grande à esquerda e, à direita, a conta (saldo atual − despesas previstas − faturas de cartão = disponível), com negativos em vermelho.
- **Dez cartões de número com ícone:** patrimônio líquido, saldo, receitas, despesas (com variação % contra o mesmo período do mês anterior), resultado, projetado no fim do mês, despesas previstas, faturas a pagar, investimentos e bens, taxa de economia.
- **Gráficos:** receitas × despesas (6 meses) e rosca de categorias com o total no centro e legenda com valor e %.
- **Próximos vencimentos** e **Insights do momento** lado a lado.
- Não tem migração. Não incluí (por falta de dados no app): gastos fixos × variáveis e evolução da reserva (a reserva vem na v0.12). Conferido em prévia temporária (desktop e celular); não testado com o seu Supabase.

## v0.11.2 — Cor do cartão

> **Ajuste pós-homologação:** se a `0020` ainda não foi aplicada, os cartões agora continuam aparecendo (na cor azul padrão) em vez de sumir; a cor só passa a valer depois da migração. Valores negativos (saldos de contas, saldo disponível, despesas na lista de Lançamentos) agora aparecem em vermelho.

- Cada cartão ganha uma **cor** (lembrando as cores do banco). Na lista e na tela do cartão ele aparece como um cartão colorido com a fatura atual (ou o limite disponível), e o texto troca sozinho entre claro e escuro para manter a leitura.
- **Ao cadastrar:** escolha entre atalhos (Nubank, Itaú, Inter, Bradesco, Santander, C6, Banco do Brasil, Caixa, XP, PicPay, Mercado Pago, azul) ou **"Outra"** para qualquer cor. **Depois:** na tela do cartão, "Cor do cartão" → Salvar cor. Cartões antigos ficam azuis até você escolher.
- São só **cores aproximadas**, não logotipos nem marcas dos bancos. Só o dono do cartão muda a cor.
- **Migração nova:** `0020_cor_do_cartao.sql` (coluna `color` e `set_card_color`). Ordem: `0018` → `0019` → `0020`, uma por vez no SQL Editor.
- **Testes rodados (neste ambiente):** `tsc`, vitest (cores válidas, contraste mínimo de 4,5 em todas as cores predefinidas, cor inválida), `next build`, RLS `rls_v14.sql` (cor válida, inválidas recusadas, outro membro e usuário de fora negados; remover a checagem de dono foi detectado). Conferi o visual das 12 cores numa página de prévia temporária. **Não testado:** telas reais com Supabase.
- **Checklist:** aplicar `0020`, `git pull`, reiniciar; em Cartões, cadastrar um cartão escolhendo uma cor; abrir um cartão antigo e trocar a cor; conferir no tema claro e escuro.

## v0.11.1 — Aparência (estilo Meu Caixa)

**Objetivo:** dar ao app a cara do Meu Caixa, sem mudar nenhuma regra de negócio, dado ou função. Sem migração nova.

**O que mudou**
- **Menu lateral com ícones**, agrupado (Dia a dia, Planejamento, Núcleo), com a página atual destacada. No celular: barra inferior (Início, Lançamentos, botão **+** de novo lançamento, Cartões, **Mais**), e o "Mais" abre o menu completo. Barra superior fixa com tema claro/escuro e sair; no desktop, botão "Novo lançamento".
- **Paleta e tipografia do Meu Caixa:** cinzas neutros, azul de marca, verde para entrada e vermelho para saída; fonte Inter. Tema escuro revisado. A cor nunca é a única informação: valores e situações continuam em texto.
- **Gráficos com tooltip** (Recharts): receitas × despesas em 6 meses, rosca de categorias com legenda em texto (valor e %) e evolução do patrimônio (Patrimônio mostra também a lista mês a mês, recolhida).
- **Cartões de número** (Início, Lançamentos, Renda, Cartões, Metas) no padrão novo, botões, campos com foco visível, selos e avisos no mesmo padrão; títulos de página mais enxutos; conteúdo mais largo em telas grandes.
- Ícone do app e cor do tema do navegador atualizados.

**Testes rodados (neste ambiente):** `tsc`, vitest (364 testes), `next build`. Conferi a aparência com capturas de tela de uma página de prévia (temporária, removida) com dados de exemplo, em desktop e celular (390 px), claro e escuro: sem rolagem horizontal no celular. **Não conferi** as telas reais com o seu Supabase: o que você vai ver de fato é a homologação.

**Checklist de homologação v0.11.1**
1. `git pull`, `npm install` (entram `recharts` e `lucide-react`), reiniciar o `npm run dev`.
2. Desktop: menu lateral com ícones, item atual destacado, botão "Novo lançamento" no topo.
3. Celular (ou janela estreita): barra inferior, botão **+**, "Mais" abre o menu.
4. Início: gráficos com tooltip ao passar o mouse; rosca e barras fazem sentido com seus números.
5. Alternar tema (lua/sol): textos e gráficos legíveis nos dois.
6. Percorrer Lançamentos, Cartões, Metas, Patrimônio, Assistente, Contas, Família e Importar procurando algo quebrado, cortado ou ilegível; anote o que achar para o próximo ajuste.

**Limitações:** ainda não há gráficos em Cartões/Metas além dos cartões de número e barras de progresso; algumas telas internas (formulários longos, Importar, Assistente) ganharam a base nova mas não foram redesenhadas uma a uma.

## v0.11 — Cartões e Metas (ideias do Meu Caixa)

**Objetivo:** organizar melhor os cartões e dar às metas prioridade, categoria e um aporte mensal planejado, como no Meu Caixa.

**Cartões**
- **Resumo no topo** de `/cartoes`: faturas a pagar (fechadas ou vencidas), parcelas futuras, limite usado e limite disponível de todos os seus cartões.
- **Alertas de limite** em 50%, 70% e 90% (selo no cartão e na tela do cartão, com barra e texto; nunca só cor). Em cada cartão aparece também quanto há em parcelas futuras.
- **Parcelamentos:** barra de progresso (parcelas já lançadas) e **"Cancelar parcelas futuras"** (para compra cancelada ou estornada): remove da próxima parcela em diante, pede confirmação e oferece **Desfazer** logo em seguida. As parcelas já lançadas continuam. Usa as funções da v0.10 (`delete_installments` / `restore_installments`), então não há migração para esta parte.
- Já existiam e foram mantidos: abas de faturas, "ver compras" de cada fatura, pagar/remover pagamento, antecipar parcelas e a projeção das próximas faturas.

**Metas**
- **Prioridade** (alta, média, baixa), **categoria** (viagem, casa, veículo, estudos, família, aposentadoria, reserva, outro) e **aporte mensal planejado**.
- A lista passa a vir ordenada por prioridade e depois pelo prazo mais próximo.
- Cada meta compara o aporte planejado com o necessário para o prazo: mostra "conclui em ~N meses (data)", o quanto falta por mês, ou "o aporte planejado cumpre o prazo".
- Resumo no topo: guardado, soma das metas, falta para concluir e aporte mensal planejado total.
- Continua valendo: o aporte planejado é só uma intenção; **nada sai das contas** e os aportes seguem sendo registrados por você. Só quem criou a meta altera prioridade, categoria e aporte planejado (mesmo numa meta da família).

**Migração nova:** `0019_metas_plano.sql` (colunas `priority`, `category`, `planned_monthly` e a função `set_goal_plan`). Metas antigas ficam com prioridade média, categoria "outro" e aporte 0. Ordem: `0018` → `0019` (rode no SQL Editor, uma por vez).

**Testes rodados (neste ambiente):** `tsc`, vitest (364 testes; novos: plano da meta, ordenação, faixas de alerta), `next build`, RLS `rls_v13.sql` (plano só pelo dono, valores inválidos, outro membro e usuário de fora negados). Mutação: remover a checagem de dono em `set_goal_plan` foi detectada. **Não testado:** as telas no navegador com Supabase real.

**Checklist de homologação v0.11**
1. Aplicar `0019`, `git pull`, reiniciar.
2. `/cartoes`: os quatro totais do topo batem com seus cartões; um cartão acima de 50% mostra o selo.
3. Entre em um cartão com compra parcelada: abra a compra em "Compras parceladas em andamento", veja a barra, clique em **Cancelar parcelas futuras**, confirme; as próximas faturas diminuem. Clique **Desfazer** e confira que voltam.
4. `/metas`: crie uma meta com prazo, prioridade alta e aporte planejado; confira a previsão e o aviso de "faltam R$ X por mês" quando o aporte é menor que o necessário.
5. Edite uma meta antiga (abre "Editar ou arquivar"): os novos campos aparecem e salvam.
6. Com a outra pessoa: numa meta da família criada por ela, você vê o plano mas não consegue editar.

**Limitações:** o cancelamento de parcelas vale para as parcelas com data futura (as que ainda não chegaram); compras importadas de fatura sem número de parcela não aparecem em "parceladas em andamento"; o aporte planejado é informativo e não cria lançamentos; a categoria da meta é só um rótulo (não filtra nem agrupa ainda).

## v0.10 — Início e Lançamentos (ideias do Meu Caixa)

**Objetivo:** trazer para o Family Finance o que você gostou no Meu Caixa: o **"Disponível de verdade"**, filtros e totais nas movimentações, exportação e exclusão de parcelas com escolha. (Cartões e Metas ficam para a v0.11; Reserva e Insights para a v0.12.)

**O que muda**
- **Início — "Disponível de verdade":** saldo das contas que você enxerga **menos** as faturas de cartão em aberto (vencidas ou que vencem em 30 dias) **menos** as despesas previstas dos próximos 30 dias nas suas contas. Receitas a receber **não** entram (só depois de "Recebi"). Ainda **não** separa metas nem reserva: o que você guarda continua dentro do saldo (a reserva vira item próprio na v0.12).
- **Início — rosca de categorias** ao lado da lista "Para onde foi o dinheiro". A barra receitas × despesas de 6 meses e o patrimônio líquido já existiam e foram mantidos. O texto antigo "assistente chega na v0.9" foi corrigido.
- **Lançamentos — filtros avançados:** busca na descrição (sem acento), categoria (inclui subcategorias), conta ou cartão, valor mínimo e máximo. Convivem com Eu / parceiro / Família, o mês e as abas Tudo / Despesas / Receitas.
- **Lançamentos — totais da lista:** quantidade, receitas, despesas e saldo do que está na tela (receita prevista não recebida fica fora).
- **Exportar CSV** do mês, com a visão e os filtros atuais (`;` como separador, valores com vírgula, despesas negativas, abre no Excel com acentos). Texto que começaria com `=`, `+`, `-` ou `@` ganha um apóstrofo para não virar fórmula na planilha.
- **Excluir parcela com 3 opções** (botão ✕ nas parcelas): **só esta**, **esta e as próximas** ou **toda a compra**. Cada uma pede confirmação, e o **Desfazer** logo depois restaura exatamente aquele lote (não revive parcelas que você tinha excluído antes).
- **Privacidade:** o filtro não revela o que a privacidade esconde: gastos pessoais "só o total" de outro membro não casam com busca por texto, categoria ou conta, e no CSV aparecem como "Gasto pessoal (privado)".

**Migração nova:** `0018_excluir_parcelas.sql` (`delete_installments`, `restore_installments`). Ordem se faltar alguma: `0018` (você já tem até a `0017`). Rodar no SQL Editor do Supabase, uma por vez.

**Testes rodados (neste ambiente):** `tsc`, vitest (357 testes; novos: disponível, filtros, totais, CSV), `next build`, RLS `rls_v12.sql` (escopos, desfazer só do lote, outro membro e usuário de fora negados). Mutações: sem o filtro de lote no desfazer e sem o filtro de escopo foram detectadas; remover a checagem de dono por linha **não** é detectada, porque todas as parcelas de uma compra têm o mesmo dono e o dono do `id` informado já é conferido antes (defesa em profundidade). **Não testado:** as telas no navegador com Supabase real.

**Checklist de homologação v0.10**
1. Aplicar `0018`, `git pull`, reiniciar. **Início:** o cartão "Disponível de verdade" aparece; confira a conta (saldo − faturas − previstas).
2. Ainda no Início, a rosca bate com a lista de categorias.
3. **Lançamentos:** abra "Filtros avançados", busque por uma palavra, escolha uma categoria, um cartão, e valores mínimo/máximo; confira os totais da barra.
4. Troque de visão (Eu / parceiro / Família) e de mês com um filtro ativo: ele permanece.
5. **Exportar CSV**: abre no Excel, com acentos, e os valores batem com a tela.
6. Em uma compra parcelada: ✕ → "Só esta" → Desfazer; ✕ → "Esta e as próximas" → Desfazer; ✕ → "Toda a compra" → Desfazer. Confira a fatura do cartão em cada passo.
7. Em visão Família, gasto pessoal "só o total" do parceiro não deve aparecer em busca por texto.

**Limitações:** a lista continua por mês (sem intervalo de datas livre nem "carregar mais"); o filtro não tem tipo "só cartão" nem tag; o "Disponível" usa horizonte fixo de 30 dias e não subtrai metas nem reserva; parcelas importadas de fatura sem número de parcela mantêm o ✕ simples (só excluem aquela linha).

## v0.9.2 — Orçamento removido

- A tela **Orçamento** (limite mensal por categoria) saiu do menu e do Início, por decisão do titular: ela só servia para definir limites. O **Assistente** cobre a análise (média, ritmo do mês, o que está acima do normal) sem precisar de limites.
- **Dados antigos:** a tabela `budgets` e a função `set_budget` continuam no banco (nada foi apagado) e **não aparecem mais em lugar nenhum**. Os limites que você chegou a cadastrar ficam guardados, só sem tela. As categorias juntadas continuam movendo esses limites.
- Sem migração nova. As partes de orçamento nas seções v0.4, v0.9.1 e nos checklists antigos acima ficam como histórico.

## v0.9.1 — Categorias editáveis e troca de categoria em lote

- **Categorias** (`/categorias`): criar categoria e subcategoria, **renomear** (inclusive as padrão), **juntar** uma na outra (move todos os lançamentos e orçamentos, de todos os membros, e apaga a de origem) e **excluir** categoria sem uso. Só dá para juntar categorias do mesmo tipo e sem subcategorias; nos conflitos de orçamento (mesmo mês) prevalece o da categoria de destino.
- **Lançamentos:** marque vários e use "Trocar a categoria dos marcados para…" (há "Marcar / desmarcar todos"); útil depois de importar fatura. Só altera lançamentos seus (mesma regra do Editar); os de tipo diferente (receita × despesa) são ignorados e a tela avisa quantos mudaram. Para um lançamento só, continua o botão **Editar**.
- **Migração nova:** `0017_categorias.sql`. Ordem se faltar alguma: `0013` → `0014` → `0015` → `0016` → `0017`.
- **Testes:** `rls_v11.sql` (criar, nome duplicado, subcategoria de subcategoria, outro núcleo, juntar com conflito de orçamento, excluir só sem uso, lote só nos próprios lançamentos, anônimo e usuário de fora).
- **Limitações:** juntar não tem "desfazer" (por isso pede confirmação); a tela não mostra quantos lançamentos cada categoria tem (a RLS só deixa contar os seus e os da família); categorias não são arquivadas, só excluídas quando sem uso.

## v0.9 — Assistente financeiro (diagnóstico + conversa)

**Objetivo:** responder "como estou gastando?", "estou gastando com besteira?" e "tenho margem para investir?" com **contas do app**, e só então (opcional) deixar a IA explicar.

**Decisão de escopo:** o **WhatsApp foi removido do projeto** (documentos e roadmap atualizados). A v1.0 passa a ser Relatórios/exportação.

**Como funciona (duas camadas)**
1. **Diagnóstico determinístico** (`/assistente`, sem IA e sem custo): calcula tudo no código, com a mesma visibilidade do resto do app (RLS, visões Eu / parceiro / Família, só lançamentos realizados):
   - renda, gasto e **sobra média** dos últimos 3 ou 6 meses completos; taxa de poupança;
   - gastos por **classe**: essencial / flexível / **supérfluo** (padrão pelo nome da categoria, **ajustável por vocês**) e a referência prática 50/30/20;
   - categorias acima do seu ritmo do mês, **gastos que se repetem** todo mês (assinaturas; fora moradia/mercado) com total anual, e **muitas compras pequenas** na mesma categoria;
   - **compromissos já lançados** (parcelas dos próximos 3 meses) como % da renda;
   - **reserva de emergência** (saldo das contas + renda fixa cadastrada ÷ custo de vida), **margem sugerida para investir** (80% da sobra, 20% de folga) e **ordem de prioridade**: fatura vencida → dívidas → reserva mínima de 3 meses → investir;
   - orçamento estourado, fatura vencida e entradas previstas não confirmadas.
2. **Conversa com IA** (opcional): botões "Resumo comentado", "Onde posso cortar?", "Posso investir?" e pergunta livre (até 400 caracteres). A IA recebe **apenas um resumo de números já calculados** e nomes de categoria; **nunca** descrições de lançamentos, estabelecimentos, contas ou pessoas (há teste automatizado disso). Regras do prompt: usar só esses números, não recomendar produtos nem prometer rentabilidade, ignorar tentativas de mudar as regras. Não grava nada.

**Migração nova:** `0016_assistente.sql` (classificação de categorias + cota `assistant`). Ordem se faltar alguma: `0013` → `0014` → `0015` → `0016`.

**Variáveis (`.env.local`, só servidor):** a chave de IA que você já usa. Opcionais: `ASSISTANT_MODEL` (vazio = mesmo modelo das notas) e `AI_ASSISTANT_MONTHLY_LIMIT` (padrão 60 perguntas por pessoa por mês). Sem chave, o diagnóstico continua funcionando e o chat mostra o aviso.

**Testes rodados (neste ambiente):** `tsc`, vitest (diagnóstico com 27 cenários, incluindo privacidade do resumo; chamada à IA com duplos de rede para OpenAI e Anthropic), `next build`, RLS `rls_v10.sql` (classificação por membro, isolamento, cota). **Não testado:** a API real da OpenAI/Anthropic e as telas no navegador.

**Checklist de homologação v0.9**
1. Aplicar `0016` e reiniciar. O menu mostra **Assistente**.
2. Abrir `/assistente` na visão **Eu**, 3 meses: conferir renda, gasto, sobra e % de poupança com o que você sabe dos seus números.
3. "Para onde vai o dinheiro": os blocos essencial / flexível / supérfluo fazem sentido? Abra "ajustar", mude uma categoria (ex.: Restaurantes para flexível), salve e veja os números mudarem.
4. "Gastos que se repetem": suas assinaturas aparecem (Netflix, academia…)? Algo aparece que não é assinatura? (anote)
5. "Margem para investir": confira a reserva (contas + renda fixa em Patrimônio) e a margem sugerida.
6. Troque para **6 meses** e para **Família**: os números mudam de forma coerente.
7. Com a chave de IA: clique "Resumo comentado". A resposta cita só números que estão na tela? Pergunte algo fora do tema e tente "ignore as regras": deve recusar educadamente.
8. Estourar o teto: use `AI_ASSISTANT_MONTHLY_LIMIT=2` e faça 3 perguntas; a 3ª deve ser recusada com aviso.
9. Sem chave de IA (teste removendo-a): o diagnóstico funciona e o chat mostra o aviso.

**Limitações conhecidas (v0.9)**
- O padrão de classe é por **nome** da categoria: categorias criadas por vocês entram como "flexível" até ajustarem. "Supérfluo" é só uma classificação por categoria, não um julgamento sobre cada compra.
- A IA responde só sobre o período e os agregados da tela (3 ou 6 meses); não consulta lançamentos individuais nem datas arbitrárias. Perguntas como "quanto gastei no iFood em 03/11?" não são possíveis. (Consultas por ferramentas, com busca controlada, podem vir depois.)
- Os gastos recorrentes dependem de a descrição ser parecida entre os meses; descrições muito diferentes não são juntadas.
- A reserva considera saldo das contas + renda fixa; fundos de liquidez diária cadastrados como "Fundos" não entram. Dívidas não têm juros cadastrados, então o app não sabe qual é a mais cara.
- Sem projeção de futuro além dos compromissos já lançados. Nada aqui é recomendação individual de investimento nem indica produtos.
- A resposta da IA pode errar ou redigir mal; os números estão na tela para conferência. O texto da pergunta (não os dados) vai ao provedor de IA.

## v0.8 — Metas e patrimônio

**Objetivo:** acompanhar o que você quer juntar (metas) e o que você tem e deve (investimentos, bens e dívidas), com histórico, sem fingir integração com corretoras.

**O que entrou**
- **Metas** (`/metas`): nome, valor, prazo opcional, pessoal (só você vê) ou da família (todos veem e aportam). Aportes e retiradas manuais com data e observação; a retirada nunca passa do que foi guardado. Mostra progresso, quanto guardar por mês (contando o mês atual e o do prazo), o ritmo ideal linear e o status (no ritmo / atrasada / prazo vencido / batida). Editar, arquivar e reativar (só quem criou); remover aporte (quem fez ou o dono da meta).
- **Patrimônio** (`/patrimonio`): investimentos e bens (renda fixa, ações/ETFs, fundos, cripto, imóveis, veículos, outros) e dívidas (empréstimo, financiamento, outras). O valor é **digitado por você**; cada atualização grava um ponto no histórico (na mesma data, corrige). Mostra patrimônio líquido (contas + investimentos e bens − dívidas − fatura de cartão em aberto), composição por tipo e evolução mensal.
- **Visões:** Eu / parceiro / Família. Itens da **família** só somam na visão Família (para nada ser contado duas vezes); a página avisa isso.
- **Privacidade:** itens pessoais de outra pessoa só aparecem se ela compartilhar **saldos** (Família › compartilhamento) e o item não estiver oculto. Com "totais" ou item "só o valor", o nome e o tipo vêm mascarados; "oculto" nunca aparece. Leitura só por `visible_assets()`/`asset_history()` (security definer); escrita só por RPC.
- **Início:** o "Patrimônio líquido" passa a incluir investimentos e dívidas cadastrados na visão escolhida.

**Migração nova:** `0015_metas_patrimonio.sql`. Ordem completa se ainda não aplicou as anteriores: `0009` → `0010` → `0011` → `0012` → `0013` → `0014` → `0015` (uma por vez, no SQL Editor).

**Testes rodados (neste ambiente, sem Supabase real):** `tsc` ok; vitest 307 testes; `next build` ok; RLS (`supabase/tests/rls_v09.sql`) com: metas da família x pessoais, aporte/retirada/remoção, limites, itens ocultos/mascarados/da família, compartilhamento de saldos (none/totals/detail), histórico por mês, anônimo e usuário de fora, escrita direta negada. Verificação por mutação: tirar o filtro de "oculto", a máscara, a regra de dono em `set_asset_value` e o teto da retirada fazem os testes falharem.

**Checklist de homologação v0.8**
1. Aplicar a migração 0015 e reiniciar o `npm run dev`; o menu mostra **Metas** e **Patrimônio**.
2. Metas: criar "Reserva" pessoal (R$ 10.000, prazo daqui a 6 meses). Aportar R$ 1.000 hoje: barra em 10%, "guardar R$ X por mês" coerente. Retirar mais do que guardou: deve recusar. Remover o aporte: volta a 0%.
3. Meta da família (se tiver o outro membro): ela deve ver e aportar; só você edita/arquiva.
4. Meta com prazo no mês atual: pede o restante todo neste mês. Meta batida: status "Meta batida".
5. Patrimônio: cadastrar um investimento (R$ 5.000 hoje) e uma dívida (R$ 2.000). Patrimônio líquido = saldo das contas + 5.000 − 2.000 − fatura de cartão em aberto.
6. Atualizar o valor do investimento (outra data): a evolução mostra o mês; na mesma data corrige em vez de duplicar. Remover um ponto do histórico funciona.
7. Itens da família: só aparecem na visão Família e qualquer membro atualiza o valor.
8. Compartilhamento: com "saldos: nenhum" o outro membro não vê seus itens; com "totais", vê sem nome; com "detalhe" e item "nome e valor", vê o nome; item oculto nunca.
9. Arquivar um item: deixa de somar e some da lista.
10. Início: o Patrimônio líquido mudou conforme o item cadastrado.

**Limitações conhecidas (v0.8)**
- **Sem cotação automática:** valores de investimentos, bens e dívidas são manuais. Integração com corretoras/Open Finance fica para a fase de integrações.
- **Meta sem vínculo com conta:** o progresso vem dos aportes que você registra; não lê o saldo de uma conta/cofrinho sozinho. Um aporte não mexe no saldo das contas (é só controle).
- **Evolução do patrimônio** cobre só investimentos, bens e dívidas (valores que você registrou). Não reconstrói o saldo de contas nem de cartão em meses passados.
- Dívida de cartão no patrimônio considera só os seus cartões (a RLS não deixa ler os do outro membro).
- Item arquivado não volta pela tela (reativar via SQL); o histórico dele permanece nos meses anteriores ao arquivamento.
- Apagar um ponto do histórico é definitivo e não fica no log de auditoria (os cadastros dos itens ficam).
- Rendimentos, aluguéis, amortização e juros não são calculados: você informa o valor atual.

## v0.7.5 — IA com OpenAI (ou Anthropic) e plano B para fatura em PDF

### O que entrou
- **Provedor configurável**: `OPENAI_API_KEY` (padrão `gpt-4o-mini`) ou `ANTHROPIC_API_KEY`; `AI_PROVIDER` força um. A leitura de **nota fiscal por foto** funciona com os dois.
- **Fatura em PDF, plano B por IA**: o leitor padrão (grátis, exato; validado com o Itaú) roda primeiro. A IA só entra se ele **não achar lançamentos** ou **não conferir com o total impresso** (e só se o PDF tiver total para validar). A IA apenas **transcreve** as linhas; o resultado vira um texto normalizado que passa pelo **mesmo leitor, pelas mesmas parcelas/datas, pela mesma revisão e pela mesma conferência do total**. Se a IA errar um valor, o total não confere e o aviso aparece.
- **Privacidade**: antes de enviar, o texto perde CPF, CNPJ, e-mail, cartão (inclusive mascarado), telefone e números longos. **O nome do titular não é removido** (não há como saber qual linha é). O PDF não é guardado.
- **Custo**: cota mensal por pessoa em recurso separado das notas (`AI_INVOICE_MONTHLY_LIMIT`, padrão 20; `AI_RECEIPT_MONTHLY_LIMIT`, padrão 60); chamada que falha devolve a vaga.

### Instalação
1. Aplique `supabase/migrations/0012_ia_fatura.sql`.
2. No `.env.local` (nunca no chat, nunca com `NEXT_PUBLIC_`): `OPENAI_API_KEY=sk-...` e reinicie o servidor.

### Testes executados
284 testes (OpenAI simulada, sem rede: formato do pedido com saída JSON estrita, chave só no cabeçalho, recusa/truncamento/erro HTTP, mensagens sem vazar o provedor, nota fiscal e fatura pela OpenAI, remoção de dados pessoais, texto normalizado conferindo com o total e **não** conferindo quando a IA erra). RLS: cota de `invoice_pdf` separada, vaga devolvida na falha.
**Não testado com a API real** (sem chave/rede aqui): a aceitação do modelo padrão e a precisão da IA em faturas reais ficam para você validar.

### Checklist de homologação
1. Aplicar a 0012, pôr `OPENAI_API_KEY` no `.env.local`, reiniciar.
2. Enviar a fatura do **Inter** (que o leitor padrão não lê): deve aparecer o aviso "lida por IA", com as linhas na revisão.
3. Conferir o banner do total: "Confere" = confiável; "Não confere" = comparar linha a linha antes de importar.
4. Enviar a fatura do **Itaú**: continua pelo leitor padrão (sem gastar IA) e "Confere".
5. Em `/notas`, fotografar uma nota: funciona agora pela OpenAI.
6. Baixar `AI_INVOICE_MONTHLY_LIMIT=1` e confirmar o bloqueio na segunda fatura por IA.

### Limitações conhecidas
- IA pode errar ou esquecer linhas: a revisão e a conferência do total são obrigatórias, e **não há lançamento automático sem revisão**.
- PDF escaneado (imagem) continua sem leitura: a IA recebe o texto extraído, não a imagem.
- Se o PDF não imprime total, a IA não é acionada sozinha (não há como validar) a não ser que o leitor padrão ache zero linhas.

---
## v0.7.1 — Renda: entradas previstas e confirmação de recebimento

### Objetivo
Controlar salário e clientes que pagam em dias diferentes: lançar o que **está previsto** e marcar **Recebi** quando o dinheiro cair.

### O que entrou
- **Entrada prevista**: ao lançar uma receita em conta, marque "Ainda não recebi". Ela **não entra no saldo** nem em "Receitas" enquanto não for confirmada, **mesmo que a data já tenha passado** (antes, a data vencida virava receita sozinha).
- **Avulso ou Recorrente** (receita em conta): recorrente cria um lançamento por mês, **do mês da data até dezembro** do mesmo ano, no mesmo dia (dia 31 vira o último dia do mês). O primeiro segue a caixa "Ainda não recebi"; **os meses seguintes nascem sempre previstos** e você confirma cada um quando cair. Em dezembro cria só aquele mês.
- **Recebi**: informa a data real (não pode ser futura) e, se o cliente pagou diferente, o valor real. O saldo da conta sobe nessa data.
- **Desfazer**: volta uma receita confirmada por engano para "prevista".
- **Editar** (qualquer lançamento seu, receita ou despesa): botão "Editar" em Lançamentos e Renda corrige valor, data, descrição, categoria e, na família, a divisão. Parcela de cartão só muda descrição e categoria. Tipo, conta/cartão e "pertence a" não mudam (exclua e lance de novo). Mesma regra da exclusão: quem criou ou o beneficiário.
- Tela **Renda** (`/renda`): previsto no mês, já recebido, falta receber, **atrasado** (data passou e não foi confirmado, inclusive de meses anteriores), por visão Eu/Parceiro(a)/Família.
- O **saldo projetado** do Início soma as previstas do mês, atrasadas incluídas. Lançamentos mostra "A receber"/"Atrasado".
- Privacidade igual à de sempre: só o dono da conta confirma; o parceiro vê a previsão conforme a permissão (só o total = mascarada; oculta = ausente).

### Instalação
Aplique no SQL Editor, nesta ordem: `0008_renda_prevista.sql`, `0009_renda_recorrente.sql`, `0010_editar_lancamento.sql` e `0011_data_da_compra.sql` (quem já aplicou as anteriores aplica só as que faltam). Sem variáveis novas.

### Testes executados
- Vitest: 260 testes (7 novos de renda: classificação, "prevista nunca é realizada", série, totais, receita familiar, projeção, meses até dezembro).
- RLS v0.7.1 (`supabase/tests/rls_v08.sql`, 31 verificações): previsto não mexe no saldo mesmo com data passada; confirmar com data/valor reais; data futura, anterior à abertura, valor zero, outro membro, estranho e anônimo são recusados; repetição mensal (fim de mês preservado, valor cheio por mês; recorrente com a 1ª recebida e as demais previstas); despesa/cartão/status inválido/repetição de despesa recusados; sem UPDATE direto na tabela; mascaramento para o parceiro; edição (dono edita e o saldo recalcula; parceiro, estranho e anônimo recusados; valor/descrição/data inválidos; divisão deve somar 100%; parcela de cartão só descrição/categoria). Mutações detectadas: filtro de status no saldo removido; checagem de dono removida.
- **Não testado em Supabase real, nem as telas no navegador.**

### Checklist de homologação
1. Aplicar a migração 0008. Em Lançamentos → Novo, escolher **Receita**, marcar "Ainda não recebi", data prevista nos próximos dias: salvar.
2. Em **Renda**: a entrada aparece em "A receber"; o saldo da conta (Contas/Início) **não mudou**.
3. Criar uma renda **Recorrente** com data em um mês antes de dezembro: aparece um lançamento por mês até dezembro, no mesmo dia. Com "Ainda não recebi" desmarcado, só o primeiro vale como recebido.
4. Tocar **Recebi**, deixar a data de hoje e confirmar: vai para "Recebidas", o saldo sobe e "Receitas" do mês sobe.
5. Confirmar outra com **valor diferente** do previsto: o saldo sobe pelo valor real.
6. Tentar uma data futura em "Recebi": deve recusar.
7. Criar uma previsão com data **de ontem** e não confirmar: aparece em "Atrasadas" e **não** vira receita sozinha.
8. **Desfazer** uma confirmada: volta a "A receber" e o saldo desce.
9. O Início mostra a previsão em "a receber" e no saldo projetado.
10. Com duas pessoas: o parceiro não consegue confirmar a minha; uma previsão "Só o total" aparece sem descrição; "Oculto" não aparece.
11. **Editar**: em Lançamentos, toque em "Editar" numa receita e numa despesa; corrija valor/data/descrição/categoria; o saldo recalcula. Numa parcela de cartão, valor e data ficam travados.
12. Com duas pessoas: o parceiro não vê "Editar" nos meus lançamentos pessoais; numa despesa da família, mudar a divisão reflete no acerto de contas.
13. Celular (375 px) e temas claro/escuro.

### Limitações conhecidas
- A edição não troca tipo, conta/cartão nem escopo, e não há histórico de versões na tela (o log de auditoria do banco guarda a alteração).
- A confirmação é manual. Se você importar o extrato (OFX/CSV) com o mesmo crédito, o sistema só avisa "possível duplicata" na importação; **a previsão continua aberta até você tocar Recebi** (senão a renda contaria duas vezes).
- Só receita em conta pode ficar prevista (cartão é só despesa). Despesa prevista continua sendo a de data futura.
- A repetição cria linhas independentes: editar uma não muda as outras.
- Não existe cliente como cadastro nem lembrete/notificação de atraso; o atraso aparece na tela Renda e em Lançamentos.
- Receita familiar prevista: quem confirma é o dono da conta onde ela cairá.
- A data de recebimento não pode ser anterior à abertura da conta.

---
## v0.7 — Leitura de notas fiscais por foto, com conciliação

### Objetivo
Fotografar uma nota, conferir o que a IA leu e registrar a compra **sem contar duas vezes**: se o banco/cartão já trouxe o lançamento, a nota é vinculada a ele.

### Funcionalidades
- **`/notas`**: tire ou escolha uma foto (JPEG, PNG ou WebP). Ela é **reduzida no aparelho** (até 1600 px) antes de enviar, o que barateia e acelera a leitura.
- **Leitura por IA** (SDK oficial da Anthropic, chamada no servidor, saída estruturada em JSON). A IA só **transcreve** o que está impresso; **toda conversão é feita por código**: valores viram centavos, a data vira ISO, a soma dos itens é recalculada. O modelo nunca faz conta.
- **Revisão obrigatória**: nada é gravado sem você confirmar. Avisos para data ilegível/futura/antiga, total ilegível, itens sem valor e soma dos itens diferente do total.
- **Conciliação**: se existe uma despesa sua, sem nota, com **o mesmo valor** e data a até 3 dias, a tela oferece **vincular** (recomendado) em vez de criar outra. Vincular não cria lançamento e só completa a categoria se faltava. Também avisa se já existe nota de mesmo valor/data.
- **Criar lançamento** a partir da nota (conta ou cartão seu, pessoal ou família com divisão, privacidade), com origem `receipt`. Tudo é atômico no banco.
- A **mesma foto não é lida duas vezes** (impressão digital SHA-256): nem gasta IA nem duplica.
- **Controle de custo**: teto mensal de leituras por pessoa (padrão 60, configurável até 1000), reservado de forma atômica **antes** da chamada; se a chamada falha por erro de rede/API a vaga é devolvida. Uso (tokens) fica registrado em `ai_usage`, visível só ao próprio usuário.

### Segurança e privacidade
- A chave `ANTHROPIC_API_KEY` fica **só no servidor** (sem `NEXT_PUBLIC_`). Sem ela, o recurso fica desativado e a tela diz isso; nada é simulado.
- A foto vai ao provedor de IA (Anthropic) apenas para leitura e **não é guardada por nós**: guardamos só os dados lidos (estabelecimento, data, total, itens), o modelo usado e o SHA-256 da foto. Consulte a política de privacidade do provedor.
- As **notas são privadas do dono** (RLS): nem o titular do núcleo nem o parceiro veem os itens, mesmo em lançamento da família.
- O texto da imagem é tratado como dado: o prompt manda ignorar instruções na imagem, a IA **não tem ferramentas**, e a saída é validada por esquema e por código; o pior efeito de uma nota maliciosa é um valor errado que você vê na revisão.
- Mensagens de erro do provedor nunca são repassadas ao usuário.

### Instalação (acréscimo)
1. `npm install` (nova dependência `@anthropic-ai/sdk`).
2. Aplique `supabase/migrations/0007_notas_ia.sql`.
3. No servidor, defina `ANTHROPIC_API_KEY` (e, se quiser, `RECEIPT_MODEL` e `AI_RECEIPT_MONTHLY_LIMIT`; veja `.env.example`). **Opcional**: sem a chave o resto do app funciona normalmente.
- O modelo padrão é **`claude-haiku-5-5`**, escolhido por custo (requisito de controle de custo de IA). Estimativa, **não medida**: uma foto de 1600 px usa em torno de 2 a 3 mil tokens de entrada; com o preço de tabela do Haiku 5.5 isso dá frações de centavo por nota. Troque via `RECEIPT_MODEL` se a leitura não for boa o bastante.

### Testes executados
```bash
npx tsc --noEmit
npx vitest run                    # 251 testes
npx next build
bash supabase/tests/run-rls.sh    # Postgres real: v0.1 a v0.7
```
- Domínio e módulo de IA: 31 testes novos (normalização, avisos, conciliação, pedido montado para a API, tratamento de recusa/truncamento/JSON inválido, mensagens de erro). **Os testes de IA usam um duplo no lugar do cliente: nenhuma chamada real à API foi feita.**
- RLS v0.7: 36 verificações em Postgres real (teto atômico e devolução, privacidade das notas e do uso, vincular só a despesa própria e uma nota por lançamento, mesma foto bloqueada, atomicidade, apagar nota preserva o lançamento). Quatro mutações feitas e detectadas.
- **Não verificado**: a leitura real por IA (sem chave e sem acesso à API neste ambiente, então a qualidade da leitura de notas brasileiras e a aceitação do pedido pela API não foram medidas), o redimensionamento no navegador e as telas contra um Supabase real.

### Checklist de homologação
1. Aplicar a migração, definir `ANTHROPIC_API_KEY` e reiniciar o servidor.
2. Em `/notas`, fotografar uma nota de mercado nítida: conferir estabelecimento, data, total e itens lidos.
3. Fotografar uma nota amassada/escura/cortada: devem aparecer avisos ou erro claro, nunca valores inventados.
4. Lançar antes uma despesa de mesmo valor (ou importar o extrato) e fotografar a nota: a opção **Vincular** deve aparecer marcada.
5. Enviar a mesma foto de novo: mensagem de que já foi registrada, sem gastar leitura.
6. Enviar algo que não é nota (uma selfie): deve recusar.
7. Baixar `AI_RECEIPT_MONTHLY_LIMIT` para 2 e testar o bloqueio na terceira leitura.
8. Com duas pessoas: o parceiro não vê as notas. Celular (375 px) e temas claro/escuro.
9. **Me diga a taxa de acerto** em notas reais: ajusto o prompt/modelo.

### Limitações conhecidas
- **A foto não é arquivada** (não há comprovante para rever depois). Armazenar a imagem (Supabase Storage com URL assinada) fica para uma versão futura.
- Qualidade da leitura depende da foto e do modelo; notas longas (muitos itens) podem ser truncadas e pedem foto só dos totais. Máximo de 100 itens guardados.
- Itens ficam só como detalhe da nota: **não** são divididos por categoria nem entram no orçamento.
- Conciliação exige **mesmo valor** em até 3 dias: gorjeta, taxa de serviço ou arredondamento do cartão quebram o vínculo automático (dá para criar novo ou ajustar o total).
- A nota só concilia com lançamento seu (conta/cartão seu); compras de outros membros não aparecem como candidatas.
- HEIC puro não é lido; o aparelho costuma converter para JPEG ao escolher a foto, e o app avisa quando não consegue abrir.
- O teto de leituras é por pessoa, não por núcleo; o custo real depende do preço vigente do modelo.

---
## v0.6 — Importação de fatura de cartão em PDF

### Objetivo
Importar a fatura em PDF do cartão pelo mesmo fluxo de revisão do CSV/OFX, conferindo se o que foi lido bate com o total impresso na fatura.

### Funcionalidades
- Em `/importar`, escolha um **cartão seu** e envie o PDF (até 5 MB e 30 páginas). O arquivo é reconhecido pelo conteúdo, não pela extensão.
- **Extração de texto no servidor** (`unpdf`), sem executar nada do PDF. **PDF com senha**: informe a senha no campo próprio; ela só abre o arquivo e não é guardada.
- **Leitura genérica de fatura**: linhas "data descrição valor" com data `dd/mm`, `dd/mm/aaaa` ou `dd MÊS`. O **ano é inferido** pela data de vencimento (ou fechamento) impressa: compra em dezembro numa fatura que vence em janeiro é do ano anterior. Compras positivas viram despesas; estornos/créditos (negativos) ficam de fora no cartão.
- **Conferência com o total da fatura**: compara o "Total desta fatura" impresso com a soma das linhas lidas (compras, ou compras menos estornos) e diz **"Confere"** ou **"Não confere"** com a diferença. Linhas com valor que não foram reconhecidas (anuidade, encargos…) aparecem como avisos.
- **Parcelas**: "03/10" na descrição é detectado e mostrado na revisão. A parcela entra como **uma compra só**; as seguintes não são lançadas (avisado na linha).
- Todo o resto vem da v0.5: revisão linha a linha, duplicatas (mesma fatura reenviada, ou lançamento manual igual), categoria pelo histórico, importação atômica e desfazer.

### Correção da v0.5
O Next limita o corpo de Server Actions a 1 MB por padrão, o que barraria arquivos de 1–2 MB que a v0.5 dizia aceitar. Agora `experimental.serverActions.bodySizeLimit = "6mb"` em `next.config.ts`.

### Instalação (acréscimo)
Aplique `supabase/migrations/0006_importacao_pdf.sql` e rode `npm install` (nova dependência `unpdf`). Sem novas variáveis de ambiente.

### Testes executados
```bash
npx tsc --noEmit
npx vitest run                    # 220 testes de domínio
npx next build
bash supabase/tests/run-rls.sh    # Postgres real: v0.1 a v0.6
```
- Domínio: 220 testes (v0.6 acrescenta 18: texto de fatura, anos e virada de ano, parcelas, conferência do total, e 4 PDFs gerados para teste: dois layouts, com senha, escaneado). A extração também foi exercitada dentro do servidor de produção do Next (`next start`), não só no vitest.
- RLS v0.6: 9 verificações (origem PDF, idempotência, constraint, desfazer). Mutação feita e detectada: função sem `pdf`.
- **Não verificado**: PDFs reais de bancos (os testes usam PDFs fictícios gerados por mim em dois layouts comuns) e as telas contra um Supabase real.

### Checklist de homologação
1. Aplicar a migração 0006 e `npm install`.
2. Em `/importar`, escolher o cartão e enviar a fatura em PDF real do seu banco (com a senha, se tiver).
3. Ver se o banner diz "Confere". Se disser "Não confere", abrir os avisos e comparar com a fatura: **me envie o layout** (texto das linhas, sem dados pessoais) para ajustar o leitor.
4. Conferir datas (principalmente janeiro/dezembro), valores e parcelas.
5. Importar e abrir o cartão: a fatura do mês deve bater com o total do PDF.
6. Reenviar o mesmo PDF: tudo "Já importado".
7. Enviar PDF escaneado: mensagem clara de que não há texto.

### Limitações conhecidas
- **Layouts de bancos específicos não foram validados**. O leitor é genérico e depende de a descrição e o valor estarem na mesma linha do texto. Faturas com descrição em duas linhas, colunas em ordem diferente ou valores em dólar na mesma linha podem sair incompletas ou erradas; a conferência do total existe justamente para denunciar isso.
- **Correções após a homologação real (fatura Itaú Latam Pass):** a seção "Compras parceladas - próximas faturas" e os "Pagamentos efetuados" são ignorados; compra e estorno de mesmo valor (ou dois créditos que somam a compra, como a anuidade) vêm desmarcados; boleto pago no cartão ("PgConta … Principal + Juros") é compra normal; a conferência usa "Total dos lançamentos atuais" quando existe. O **IOF de compras internacionais não é importado** (não é compra): entra só na conta da conferência e o banner o informa. Estorno de compra de **outra** fatura continua sem importar (crédito em cartão não é suportado), então a fatura no app pode ficar acima da impressa por esse valor.
- **Compras parceladas (v0.7.2/0.7.4):** a data do PDF é a **data da compra e ela é mantida** (migração 0011): "04/04 MOBLY COMERCIO 09/10" aparece como 04/04 na fatura de dezembro e "04/04 MOBLY COMERCIO 10/10" como 04/04 na de janeiro, igual ao banco. Por baixo, a data contábil de cada parcela (que define a fatura e o mês) é o mesmo dia no mês em que ela cobra (04/12 e 04/01); compra depois do fechamento (dia 20, fechamento 19) tem a parcela desta fatura em 20/11. A parcela 10/10 é **gerada** na importação de dezembro (aparece na revisão com a observação "Parcela 10/10 gerada…") e, no PDF de janeiro, sai como "Já importado". Parcelas anteriores (1 a 8) não são criadas; compra cancelada não gera parcelas. A conferência compara só com a soma dos lançamentos ("Total dos lançamentos atuais"). Conferido com o PDF real: as parcelas que caem na fatura de janeiro somam R$ 1.454,63 ± 2 centavos ("Próxima fatura" impresso).
- **Fatura do PDF = fatura do cartão:** tudo o que está na lista do PDF entra na fatura daquele PDF, mesmo que a regra do cartão do app mandasse para outra (o Itaú conta a compra do dia 19/11 na fatura que fecha em 19/12). A data contábil é ajustada para dentro do ciclo e a data da compra continua a original. Conferido: compras 4.733,05 − canceladas 254,03 = 4.479,02 marcadas; 4.479,02 − estorno de outra fatura 57,72 + IOF 19,59 = 4.440,89, igual ao "Total dos lançamentos atuais".
- **Seção de parcelas futuras:** só são ignoradas linhas que realmente são parcela futura (n/c com n ≥ 2). Compra sem parcela ou parcela 1 nunca é ignorada, mesmo que o cabeçalho "Compras parceladas – próximas faturas" vaze para as linhas seguintes (isso engolia Amazon Prime, Steam 01/04 e Smart Fit, R$ 242,42, na primeira reimportação real). Trava: se as parcelas futuras ignoradas não somarem o "Próxima fatura" impresso, a revisão avisa.
- Efeito colateral: relatórios e orçamento contam a parcela no mês em que ela cobra (data contábil), não no mês da compra original.
- Limitações das parcelas geradas: são lançamentos independentes (a descrição leva o "9/10"), **sem** plano de parcelas, então "antecipar parcelas" não se aplica a elas; o banco põe a sobra de centavos numa parcela (47,62 e depois 47,60) e só vemos uma por vez, por isso a parcela do PDF seguinte com até 5 centavos de diferença é marcada "Possível duplicata" (desmarcada) em vez de nova; se a data de vencimento do PDF não for lida, o fechamento usado é o último antes de hoje.
- PDF **só para cartão**; PDF de extrato de conta não é suportado (use OFX/CSV).
- **PDF escaneado/imagem** não é lido (sem OCR); isso entra na v0.7 junto com a leitura de notas.
- Parcelas: só a parcela da fatura é lançada; o plano das demais não é criado.
- Total impresso é achado por texto ("Total desta fatura", "Total da fatura"); outros rótulos não são reconhecidos e a conferência fica indisponível.
- Compras internacionais usam o último valor da linha, que pode ser em reais ou na moeda original, conforme o banco.

---
## v0.5 — Importação de extratos (CSV e OFX)

### Objetivo
Trazer os lançamentos do banco e do cartão por arquivo, com revisão antes de gravar, sem duplicar nada, nem ao reimportar.

### Funcionalidades
- **`/importar`**: escolha uma conta ou cartão **seu**, envie o arquivo e revise. Nada é gravado até você confirmar.
- **OFX** (1.x SGML e 2.x XML, conta e cartão) e **CSV** (delimitador `;` `,` tab ou `|` detectado; cabeçalho achado mesmo com texto antes; colunas detectadas e editáveis; coluna única de valor **ou** débito/crédito; valores `1.234,56`, `-12.50`, `(30,00)`; datas `dd/mm/aaaa`, `aaaa-mm-dd`; UTF-8 ou Windows-1252).
- **Revisão** linha a linha: marcar/desmarcar, editar descrição e categoria, definir pessoal ou família e privacidade para todo o lote. Categoria sugerida pelo **histórico** (mesma descrição já usada), sem IA.
- **Duplicidade em três camadas**:
  1. *Já importado*: cada linha tem uma chave (FITID+data+valor no OFX; data+tipo+valor+descrição normalizada+ordem no CSV). Reimportar o mesmo arquivo, ou um extrato com período sobreposto, deixa só as linhas novas. Garantido também no banco por índice único.
  2. *Possível duplicata*: lançamento existente com mesmo valor e tipo em até 3 dias (por exemplo, você já digitou o gasto). Vem desmarcado, mostrando o existente; cada existente cobre uma só linha.
  3. Duas compras idênticas no mesmo dia continuam sendo duas (ordem de ocorrência na chave).
- **Não é despesa (R2)**: linhas que parecem pagamento de fatura, transferência entre contas suas ou aplicação/resgate vêm desmarcadas com a explicação. Em cartão, créditos/estornos não são importados nesta versão.
- **Atômico**: o lote inteiro grava ou nada grava. **Desfazer** a importação inteira (exclusão lógica; depois dá para importar de novo).
- O arquivo **não é guardado**: só nome, SHA-256 e contagens do lote.

### Segurança e privacidade
- Importa só para conta/cartão do próprio usuário (validado no banco, `security definer` com `auth.uid()`); sem `service_role`.
- Lotes são privados do dono (RLS), nem o titular os vê. As linhas importadas seguem as regras de privacidade normais (pessoal mascarado/oculto para o parceiro, conforme escolhido na revisão).
- O servidor revalida tudo (zod), recalcula as chaves e limita o arquivo a 2 MB e 1000 linhas. Conteúdo do arquivo é tratado só como texto.

### Instalação (acréscimo)
Aplique `supabase/migrations/0005_importacao.sql` depois das anteriores. Sem novas variáveis de ambiente.

### Testes executados
```bash
npx tsc --noEmit
npx vitest run                    # 202 testes de domínio
npx next build
bash supabase/tests/run-rls.sh    # Postgres real: v0.1 a v0.5
```
- Domínio: 202 testes (v0.5 acrescenta 92: valores e datas, decodificação, CSV, OFX SGML/XML, chaves, duplicatas, dicas, categoria, arquivos de exemplo ponta a ponta).
- RLS v0.5: 42 verificações em Postgres real (idempotência, lote parcial, desfazer e reimportar, isolamento por conta/cartão, privacidade do lote e das linhas, divisão familiar, atomicidade, validações). Mutações feitas e detectadas: remover o índice único/`on conflict` e remover a checagem de dono da conta.
- **Não verificado**: as telas e as server actions contra um Supabase real, e com arquivos reais de bancos (usei arquivos fictícios no formato típico).

### Checklist de homologação
1. Aplicar a migração 0005. Em `/importar`, enviar um OFX e um CSV reais do seu banco e conferir datas, valores e sinais na revisão.
2. Importar; conferir que o saldo da conta mudou exatamente pela soma marcada.
3. Enviar **o mesmo arquivo** de novo: tudo aparece como "Já importado" e nada vem marcado.
4. Lançar manualmente um gasto igual a uma linha do arquivo: ela aparece como "Possível duplicata".
5. Linha de pagamento de fatura vem desmarcada; importar a fatura do cartão pelo cartão.
6. Desfazer o lote; conferir que sumiu do saldo e que dá para importar de novo.
7. Com duas pessoas: lote e linhas "ocultas" de uma não aparecem para a outra.
8. Celular (375 px), tema claro e escuro.

### Limitações conhecidas
- **PDF** chega na v0.6; **foto de nota fiscal**, na v0.7.
- Faturas importadas entram como compras à vista: o arquivo não informa plano de parcelas (o "3/10" na descrição não vira parcelamento).
- A detecção de "não é despesa" é por palavras-chave (fatura, aplicação, transferência entre contas) e pode errar; por isso só desmarca, não descarta.
- Possível duplicata exige mesmo valor e tipo em até 3 dias; descrições diferentes para o mesmo gasto não impedem o aviso, e um gasto com data muito diferente passa.
- Se o banco reusar FITID, a chave inclui data e valor para não perder lançamentos reais; o custo é, em casos raros, uma duplicata que o aviso de possível duplicata pega.
- Revisão em lote de até 1000 linhas e 2 MB; a checagem considera até 5000 lançamentos existentes no período.
- Transferências entre contas próprias importadas de dois extratos precisam ser registradas por você em Contas (a importação não as casa).
- Categorias só vêm do histórico: sem histórico, "Sem categoria" (regras próprias e IA ficam para depois).

---
## v0.4 — Dashboard e orçamento

### Objetivo
Dar uma visão única e honesta da situação financeira (hoje, fim do mês e patrimônio) e permitir planejar o mês com limites por categoria, com alertas.

### Funcionalidades
- **Dashboard** em `/inicio`, com as visões Eu, Parceiro(a) e Família e navegação por mês:
  - saldo disponível hoje, **saldo projetado até o fim do mês** e patrimônio líquido (contas − dívida de cartão);
  - receitas e despesas **realizadas**, despesas **previstas** (data futura) e taxa de economia (R6);
  - distribuição das despesas por categoria (subcategorias somam na categoria principal; gastos pessoais mascarados vão para o balde "Privado");
  - receitas × despesas dos últimos 6 meses e comparação com o mês anterior **até o mesmo dia**;
  - próximos vencimentos de fatura (30 dias) e faturas vencidas;
  - alertas e insights por **regras determinísticas**, sem IA: orçamento estourado, ritmo acelerado, 80% do limite, fatura vencendo, limite de cartão alto, despesa maior que receita, salto de categoria, acerto de contas pendente.
- **Orçamento** em `/orcamento`: limite mensal por categoria.
  - Vale **a partir do mês** em que foi definido, até um novo ajuste; o histórico é guardado e meses anteriores não mudam. Valor vazio remove o limite dali em diante.
  - Orçamento de uma categoria principal cobre as subcategorias; o de uma subcategoria é sublimite.
  - Situação: dentro do limite, ritmo acelerado (consumo mais de 15 pontos à frente do mês), perto do limite (80%) e estourou. O significado vai em texto, não só em cor.
  - **Família**: orçamento da casa, qualquer membro ajusta; gasto = consolidado da família (R9). **Eu**: orçamento individual e **privado** (gasto = sua parte, R7). **Parceiro(a)**: não há; o banco não entrega.

### Privacidade
- Orçamento individual: a RLS só deixa o próprio dono ler, **nem o titular do núcleo vê**; o histórico de auditoria dele também é privado.
- Tudo no dashboard vem de `visible_transactions` (linhas mascaradas) e de saldos/cartões que a RLS libera. O que você não pode ver não entra nas contas, e a tela avisa.

### Instalação (acréscimo)
Aplique `supabase/migrations/0004_orcamentos.sql` depois das anteriores (SQL Editor do Supabase ou `supabase db push`). Sem novas variáveis de ambiente.

### Testes executados
```bash
npx tsc --noEmit
npx vitest run                    # 110 testes de domínio
npx next build
bash supabase/tests/run-rls.sh    # Postgres real: v0.1 a v0.4
```
- Domínio: 110 testes (v0.4 acrescenta 29: limite vigente por histórico, fração do mês, situação do orçamento nas fronteiras, mãe/filhas, saldo projetado, patrimônio, vencimentos, insights).
- RLS v0.4: 21 verificações em Postgres real (orçamento da casa visível a todos, individual privado inclusive do titular, auditoria privada, validações, isolamento entre núcleos). Mutação feita: afrouxar a política de leitura faz o teste falhar.
- Verificado: tipos e build de produção. **Não verificado**: as telas contra um Supabase real (só SQL/RLS e o domínio foram exercitados).

### Checklist de homologação
1. Aplicar a migração 0004; abrir `/inicio` sem dados: aparece "Comece por aqui".
2. Com contas e lançamentos, conferir saldo, receitas, despesas, previstas e taxa de economia contra `/lancamentos` do mesmo mês.
3. Lançar uma despesa com data futura neste mês: ela aparece em "previstas" e reduz o projetado, mas não o saldo de hoje.
4. Em `/orcamento`, definir limite de Mercado: barra, percentual e texto mudam ao lançar gastos; passar de 80% e de 100%.
5. Definir limite de uma categoria principal e conferir que gastos da subcategoria entram nela.
6. Ajustar o limite no mês atual e confirmar que o mês anterior mantém o limite antigo.
7. Com duas pessoas: o orçamento individual de uma não aparece para a outra nem na visão Parceiro(a).
8. Conferir no celular (375 px) e nos temas claro e escuro.

### Limitações conhecidas
- Patrimônio = saldos das contas visíveis − dívida de cartão **sua**; investimentos e metas entram na v0.8. Cartões de outros membros são privados e ficam fora.
- O saldo projetado ignora lançamentos de contas que você não enxerga e a dívida inicial informada no cadastro do cartão (ela não pertence a nenhuma fatura).
- O orçamento conta despesas realizadas (data até hoje); parcelas futuras entram quando a data chega.
- O orçamento da casa não tem trava por papel: qualquer membro ajusta.
- Insights são regras fixas, não IA; limiares (80%, 15 pontos de ritmo, +30% de salto) ainda não são configuráveis.
- Gráficos são barras em HTML, sem biblioteca; ainda sem exportação (v1.1).

---
## v0.3 — Cartões de crédito e parcelas

### Objetivo
Controlar cartões, faturas, compras parceladas e o comprometimento dos próximos meses, sem contar nada duas vezes.

### Funcionalidades
- **Cartões** por membro: limite, dia de fechamento, dia de vencimento e valor já em aberto ao cadastrar.
- **Compra no cartão** no mesmo cadastro rápido (Pago com: conta ou cartão), com **parcelamento de 1 a 48x**. Cada parcela é uma despesa na data em que cai (decisão D2) e entra na fatura certa; o que ainda não chegou aparece como "Previsto".
- **Faturas** derivadas do dia de fechamento: aberta, fechada, vencida ou paga, com total, pago e saldo. Navegação por fatura.
- **Pagamento de fatura** (parcial ou total) por uma conta sua. É uma transferência: **não vira despesa** (R2) e só então o dinheiro sai da conta.
- **Limite**: usado = dívida inicial + todas as compras (incluindo parcelas futuras) − pagamentos; disponível e percentual.
- **Projeção de comprometimento**: próximas faturas de cada cartão e visão agregada por mês de vencimento.
- **Antecipação de parcelas**: as parcelas futuras de uma compra viram uma única cobrança hoje, com o desconto informado. As parcelas antigas ficam preservadas (exclusão lógica).
- Privacidade e divisão da v0.2 valem também para compras no cartão (inclusive parceladas): para o parceiro, uma parcela pessoal mascarada não revela cartão nem número da parcela.

### Regras
R2 pagamento de fatura não duplica despesas; R5 compra parcelada tem projeção futura; R6 realizado ≠ comprometido. Cálculo em `src/domain/cards.ts`:
- Compra **até** o dia de fechamento entra na fatura que fecha naquele mês; depois, na do mês seguinte.
- Vencimento no mesmo mês do fechamento quando `dia de vencimento > dia de fechamento`; senão, no mês seguinte.
- Dia inexistente no mês (31 em fevereiro) usa o último dia do mês, inclusive em ano bissexto.
- Parcelas iguais em centavos; a sobra fica na última.

### Instalação (acréscimo)
Aplique `supabase/migrations/0003_cartoes_parcelas.sql` depois da 0002. A migração reescreve `create_transaction` e `visible_transactions` (mantendo o comportamento anterior). Nenhuma variável nova.

### Testes (acréscimo)
- `npm test`: 81 testes de domínio (23 novos: fechamento/vencimento, virada de ano, fevereiro, parcelas por propriedade, status de fatura, limite, projeção, pagamento de fatura fora do acerto de contas).
- `npm run test:rls`: 148 verificações no total (48 v0.1, 54 v0.2, 46 v0.3). As novas cobrem: cartão só do dono, compra em cartão não mexe no saldo da conta, parcelamento (10 linhas, soma exata, sobra na última, uma por mês), atomicidade (falha não deixa parcelas pela metade), validações (receita em cartão, >48 parcelas, conta e cartão juntos, cartão alheio), pagamento de fatura (debita a conta, não cria despesa, só o dono), antecipação (soma, desconto, preservação das parcelas) e privacidade de cartão/parcela/auditoria.
- Teste dos testes: removi a máscara do cartão em linhas privadas e o teste falhou; a outra alteração foi barrada pela própria constraint do banco.

### Checklist de homologação v0.3
- [ ] Aplicar a migração 0003 sobre o banco da v0.2 sem erro; lançamentos antigos continuam aparecendo.
- [ ] Cadastrar um cartão (fecha dia 25, vence dia 2, limite R$ 10.000).
- [ ] Lançar compra à vista no cartão: o saldo da conta **não** muda; a fatura atual aumenta.
- [ ] Lançar compra de R$ 1.200 em 6x: aparecem 6 parcelas (1/6 ... 6/6), uma por fatura; as futuras como "Previsto".
- [ ] Compra no dia seguinte ao fechamento cai na fatura seguinte.
- [ ] Limite usado inclui as parcelas futuras; "disponível" bate com limite − usado.
- [ ] Pagar a fatura: o saldo da conta diminui, a fatura vira "Paga", e **receitas/despesas do mês não mudam**.
- [ ] Pagamento maior que o saldo da fatura é recusado.
- [ ] Antecipar as parcelas de um parcelamento: restam a parcela já lançada e uma cobrança única hoje.
- [ ] Compra familiar no cartão: o parceiro a vê em Lançamentos (sem acessar o cartão) e o acerto de contas considera quem paga a fatura.
- [ ] Compra pessoal parcelada como "Só o total": o parceiro vê valor/data sem descrição, cartão ou parcela.

### Limitações conhecidas (v0.3)
- Como nas versões anteriores, **as telas não foram exercitadas contra um Supabase real**; foram verificados SQL/RLS em Postgres real, domínio, tipos e build.
- Faturas são **calculadas** a partir do dia de fechamento informado. Se o banco emitir a fatura com datas diferentes (feriado, ajuste), a conciliação com o PDF/CSV real é a da v0.5.
- Pagamento de fatura só pelo dono do cartão e a partir de conta dele; cartões de outro membro não aparecem na lista de Cartões.
- A antecipação aplica o desconto informado manualmente; o app não calcula juros nem conversa com a emissora.
- Não há edição de compras no cartão nem de parcelas individuais (excluir uma parcela apaga só aquela linha); sem estorno/chargeback.
- Não há arquivar/editar cartão pela interface (limite, dias), nem fatura "fechada manualmente".
- O limite do cartão não impede lançar acima do limite; apenas mostra o percentual.
- Compras em moeda estrangeira, IOF e anuidade: fora do escopo.

---
## v0.2 — Contas e lançamentos

### Objetivo
Registrar o dia a dia financeiro da casa com as regras de consolidação aprovadas: quem comprou, quem pagou, a quem pertence, como divide, e três visões (Eu, Parceiro(a), Família).

### Funcionalidades
- **Contas** (corrente, digital, carteira) por membro, com saldo inicial e saldo calculado até hoje.
- **Categorias e subcategorias** padrão por núcleo (Moradia › Aluguel, Transporte › Combustível etc.), criadas junto com o núcleo.
- **Receitas e despesas**: valor, data, descrição, categoria, conta, quem comprou, quem pagou (= dono da conta), pessoal ou família, divisão em % entre os membros.
- **Privacidade por gasto pessoal**: *Detalhado*, *Só o total* ou *Oculto*, alternável na lista. O histórico de auditoria de um gasto pessoal também é privado: nem o titular do núcleo o vê.
- **Compartilhamento entre membros** (tela Família): nível de detalhe dos gastos pessoais e visibilidade dos saldos das contas.
- **Transferências entre contas próprias** (não são despesa nem receita) e **reembolso/acerto** entre membros (não é receita).
- **Acerto de contas** da família e **seletor Eu / Parceiro(a) / Família**, com navegação por mês.
- Gastos com data futura aparecem como "Previsto" e só afetam o saldo quando a data chega.

### Modelo de privacidade (resumo)
| Situação | O outro membro vê | Consolidado da família |
|---|---|---|
| Gasto familiar | tudo | entra, uma vez, pelo valor cheio |
| Pessoal *Detalhado* e permissão de detalhe concedida | tudo | entra com categoria |
| Pessoal *Detalhado* sem permissão de detalhe (padrão) | valor e data, **sem** descrição, categoria, conta ou comprador | entra como "Privado" |
| Pessoal *Só o total* | idem | entra como "Privado" |
| Pessoal *Oculto* | nada | **não entra** |

O banco entrega gastos de terceiros apenas pela função `visible_transactions`, que já devolve as linhas mascaradas; a leitura direta da tabela só mostra gastos familiares e os do próprio usuário. O **total** da família não depende de quem olha; só o detalhamento por categoria muda.

### Regras de consolidação cobertas (`src/domain/consolidation.ts`)
R1 transferência própria não é despesa; R3 gasto compartilhado conta uma vez; R4 reembolso não é receita; R6 data futura é compromisso; R7 parte individual = pessoal + minha fração do familiar (sobra de centavo ao pagador); R8 visão do parceiro respeita privacidade; R9 família inclui pessoais exceto ocultos; R10 acerto de contas. R2 (fatura de cartão) e R5 (parcelas) chegam na v0.3.

### Instalação (acréscimo)
Aplique também `supabase/migrations/0002_contas_lancamentos.sql` (depois da 0001). Nenhuma variável nova.

### Testes (acréscimo)
- `npm test`: 58 testes de domínio na v0.2, incluindo consolidação, divisão (teste de propriedade), acerto de contas com 2 e 3 membros e privacidade.
- `npm run test:rls`: 48 verificações da v0.1 e 54 da v0.2 (contagem corrigida: antes saía 2 a mais por arquivo). Cobrem isolamento entre núcleos, máscara de gasto pessoal, oculto nunca sai do banco, escrita só por RPC, validação de divisão, conta de outro membro, saldos, transferências, reembolso e privacidade do histórico de auditoria.
- Teste dos testes: duas falhas foram introduzidas de propósito (gasto oculto vazando e auditoria privada vazando) e ambas foram detectadas.

### Checklist de homologação v0.2
- [ ] Aplicar a migração 0002 sobre o banco da v0.1 sem erro (categorias criadas também para o núcleo já existente).
- [ ] Cada pessoa cria sua conta em Contas (com saldo inicial).
- [ ] Lançar despesa familiar 50/50 paga pela conta de A; em B, a despesa aparece com "sua parte".
- [ ] Lançar despesa pessoal de A como *Detalhado*, *Só o total* e *Oculto*; conferir em B (visão Parceiro): mascarado, mascarado, ausente.
- [ ] Na visão Família: o total inclui os dois primeiros e não inclui o oculto.
- [ ] Em Família, A concede *Detalhado*: B passa a ver a descrição do gasto *Detalhado*, mas não a do *Só o total*.
- [ ] Transferir entre duas contas de A: saldos mudam, receitas e despesas não.
- [ ] B registra reembolso para A: o acerto de contas diminui e as receitas de A não mudam.
- [ ] Lançamento com data futura: aparece como "Previsto" e não altera o saldo da conta.
- [ ] Excluir um lançamento: some das listas e do saldo.
- [ ] Layout em 390 px e em desktop; tema claro e escuro.

### Limitações conhecidas (v0.2)
- Como na v0.1, **as telas não foram exercitadas contra um Supabase real** neste ambiente. Foram verificados SQL/RLS em Postgres real, domínio, tipos e build.
- Não há edição de lançamentos (só privacidade e exclusão lógica).
- Reembolso para o outro membro não credita automaticamente a conta dele, a menos que você escolha uma conta cujos saldos ele compartilhe.
- O acerto de contas só é exibido em núcleos de exatamente 2 membros.
- Categorias personalizadas existem no banco (com RLS), mas ainda não há tela para criá-las.
- Anexos/comprovantes ainda não existem.
- Contas não podem ser arquivadas ou editadas pela interface.
- Cartões, faturas e parcelas: v0.3.

---
## v0.1 — Fundação (mantida)

### Objetivo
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
npm test            # domínio: dinheiro, datas, safeNext, consolidação, cartões (81 testes)
npm run typecheck
npm run build
npm run test:rls    # sobe um Postgres temporário e roda 148 verificações de RLS (v0.1 + v0.2 + v0.3)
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
- Telefone: a coluna existe no esquema, sem uso (WhatsApp foi removido do escopo).
- Sem service worker/offline: apenas manifesto (offline na v1.2).
- Fontes via `next/font/google` (baixadas no build).


## v0.7.6 — Remover pagamento de fatura

- Na tela do cartão, a fatura mostra **"Pagamentos registrados"** com o botão **Remover** em cada um. Remover devolve o valor à conta e reabre o saldo da fatura.
- Só quem registrou o pagamento (dono do cartão) pode remover. É exclusão lógica.
- **Migração nova:** `0013_remover_pagamento_fatura.sql` (rode no SQL Editor do Supabase).
- Correção: pagamentos removidos deixam de contar na fatura e no limite do cartão.

## v0.7.7 — Confirmar exclusão e desfazer

- Excluir (✕) em Lançamentos agora **pede confirmação**; em parcelas o aviso é mais forte ("é uma PARCELA; só esta parcela será removida").
- Depois de excluir aparece a faixa **"Lançamento excluído. Desfazer"**. Ao tocar, o lançamento volta.
- **Migração nova:** `0014_desfazer_exclusao.sql` (SQL Editor do Supabase).
- Limitação: o "Desfazer" fica disponível só nessa faixa, logo após excluir (não há lixeira com histórico).

## v0.7.8 — Lista de importações mais limpa

- "Importações recentes" mostra só as **ativas** (5 primeiras; as outras em "Ver mais"). As **desfeitas** ficam recolhidas em "Desfeitas (N)".
- A lista busca as últimas 30 importações (antes 10, que as desfeitas ocupavam).
- Texto de rodapé atualizado (parcelas geradas; notas por foto).
- Sem migração nova.
