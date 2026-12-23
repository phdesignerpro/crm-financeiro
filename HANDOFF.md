# Handoff

## Contexto
PH Growth Studio: plataforma de gestão da agência PH Growth (uso interno, futuro SaaS). Domínio previsto
`app.phgrowth.com.br`, Hostinger Business. pt-BR, BRL, America/Sao_Paulo, DD/MM/AAAA, 24 h.
Restrições: sem WordPress, Supabase, VPS, Redis, Docker ou workers permanentes; priorizar solução própria.
Protótipo visual aprovado: link no briefing original do projeto (não publicado aqui).
Processo: uma versão por vez; só avançar após aprovação do responsável.

## Estado
0.2.0 a 0.8.0 aprovadas. Produção na Hostinger (app.phgrowth.com.br) atualizada para a 0.8.0 com `atualizar.sh`.
Pendências em produção: SMTP não configurado; upload de 10 MB não confirmado; sem rotina de cópia dos backups para fora.
Versão 0.9.0 (relatórios e IA) implementada, **aguardando homologação**. Não iniciar a 1.0 sem aprovação.
IA ainda não testada com chave real; adaptadores OpenAI e Gemini testados apenas com respostas simuladas.
Sincronização por API (Meta Ads, Google Ads) e publicação (Meta) pendentes: exigem app no Meta for Developers, verificação da empresa e developer token do Google Ads.

Concluído: ver CHANGELOG.md. Decisões: ver ARCHITECTURE.md. Pendências: docs/HOMOLOGACAO-V0.10.md e SECURITY.md.

## Próximos passos
1. Atualizar a instalação para a 0.9 com `atualizar.sh` e homologar (relatório real; IA se houver chave).
2. Após aprovação, V1.0: portal do cliente, automações, revisão de segurança, desempenho e documentação final.

## Para continuar o desenvolvimento
- Novo módulo: seguir a lista em "Isolamento entre organizações" (ARCHITECTURE.md).
- Nunca editar migrations já aplicadas; atualizar CHANGELOG, API, DATABASE e este arquivo.
- Antes de entregar: `php artisan test`, `vendor/bin/pint`, `npm run build`, `composer audit`, `npm audit`.
- `legacy/meu-caixa/` é outro projeto; não misturar.

## Integração com a Meta (0.10.0)

Conexão, anúncios e publicação de imagem confirmados em produção. Carrossel, Reels e exclusão ainda não testados na Meta real.
Endpoints e campos conferidos no SDK oficial `facebook/php-business-sdk` 27.0.1.
Próximos: Google Ads e depois V1.0 (só com aprovação).
