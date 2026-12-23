# Handoff

## Contexto
PH Growth Studio: plataforma de gestão da agência PH Growth (uso interno, futuro SaaS). Domínio previsto
`app.phgrowth.com.br`, Hostinger Business. pt-BR, BRL, America/Sao_Paulo, DD/MM/AAAA, 24 h.
Restrições: sem WordPress, Supabase, VPS, Redis, Docker ou workers permanentes; priorizar solução própria.
Protótipo visual aprovado: link no briefing original do projeto (não publicado aqui).
Processo: uma versão por vez; só avançar após aprovação do responsável.

## Estado
0.2.0 a 0.5.0 aprovadas. Produção na Hostinger (app.phgrowth.com.br) atualizada para a 0.5.0 com `atualizar.sh`.
Pendências em produção: SMTP não configurado; upload de 10 MB não confirmado; sem rotina de cópia dos backups para fora.
Versão 0.6.0 (social media) implementada, **aguardando homologação**. Não iniciar a 0.7 sem aprovação.
Publicação automática (Meta) pendente: depende de app no Meta for Developers, verificação da empresa e permissões.

Concluído: ver CHANGELOG.md. Decisões: ver ARCHITECTURE.md. Pendências: docs/HOMOLOGACAO-V0.6.md e SECURITY.md.

## Próximos passos
1. Atualizar a instalação para a 0.6 com `atualizar.sh` e homologar.
2. Após aprovação, V0.7: tráfego pago. Exige developer token do Google Ads e app da Meta.

## Para continuar o desenvolvimento
- Novo módulo: seguir a lista em "Isolamento entre organizações" (ARCHITECTURE.md).
- Nunca editar migrations já aplicadas; atualizar CHANGELOG, API, DATABASE e este arquivo.
- Antes de entregar: `php artisan test`, `vendor/bin/pint`, `npm run build`, `composer audit`, `npm audit`.
- `legacy/meu-caixa/` é outro projeto; não misturar.
