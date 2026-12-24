# Handoff

## Contexto
PH Growth Studio: plataforma de gestão da agência PH Growth (uso interno, futuro SaaS). Domínio previsto
`app.phgrowth.com.br`, Hostinger Business. pt-BR, BRL, America/Sao_Paulo, DD/MM/AAAA, 24 h.
Restrições: sem WordPress, Supabase, VPS, Redis, Docker ou workers permanentes; priorizar solução própria.
Protótipo visual aprovado: link no briefing original do projeto (não publicado aqui).
Processo: uma versão por vez; só avançar após aprovação do responsável.

## Estado
0.2.0 a 0.10.6 em produção na Hostinger (app.phgrowth.com.br), atualizada com `atualizar.sh`; 0.2 a 0.9 aprovadas, integração com a Meta validada em uso real.
Pendências em produção: SMTP não configurado; upload de 10 MB não confirmado; sem rotina de cópia dos backups para fora.
Versões 0.12.0 (painel de campanhas) e 0.13.0/0.14.x (relatório semanal com análise, `app/Services/WeeklyReport.php`): IA testada com chave real e aprovada; 0.11.1 aprovada. 0.15.x (comparação de períodos, `TrafficReport::comparison`) aprovada. Não iniciar a próxima sem aprovação. A análise de tráfego são regras em `app/Services/TrafficInsights.php`.
IA confirmada com chave real no relatório semanal; os outros provedores só com respostas simuladas.
Google Ads (0.16.x) e Gestor IA (0.17.0) aprovadas, com conta real. 0.18.0 (saúde da empresa: `app/Services/{TaxEstimate,CompanyHealth}.php`) aprovada (0.18.1). Portal do cliente adiado para a 2.0.

Concluído: ver CHANGELOG.md. Decisões: ver ARCHITECTURE.md. Pendências: docs/HOMOLOGACAO-V0.10.md e SECURITY.md.

## Próximos passos
1. Conferir com o contador a base do imposto (data da nota ou do recebimento).
2. Contratos: ficam manuais por ora (arquivo em Cliente → Arquivos ou no Drive); o responsável vai pensar no formato. Cobrança: não iniciada.
3. V1.0: automações, revisão de segurança, desempenho e documentação final.

## Para continuar o desenvolvimento
- Novo módulo: seguir a lista em "Isolamento entre organizações" (ARCHITECTURE.md).
- Nunca editar migrations já aplicadas; atualizar CHANGELOG, API, DATABASE e este arquivo.
- Antes de entregar: `php artisan test`, `vendor/bin/pint`, `npm run build`, `composer audit`, `npm audit`.
- `legacy/meu-caixa/` é outro projeto; não misturar.

## Integração com a Meta (0.10.0)

Conexão, anúncios e publicação de imagem confirmados em produção. Exclusão das redes também confirmada. Carrossel e Reels ainda não testados na Meta real.
Endpoints e campos conferidos no SDK oficial `facebook/php-business-sdk` 27.0.1.
Próximos: Google Ads e depois V1.0 (só com aprovação).
