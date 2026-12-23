# Handoff

## Contexto
PH Growth Studio: plataforma de gestão da agência PH Growth (uso interno, futuro SaaS). Domínio previsto
`crm.phgrowth.com.br`, Hostinger Business. pt-BR, BRL, America/Sao_Paulo, DD/MM/AAAA, 24 h.
Restrições: sem WordPress, Supabase, VPS, Redis, Docker ou workers permanentes; priorizar solução própria.
Protótipo visual aprovado: link no briefing original do projeto (não publicado aqui).
Processo: uma versão por vez; só avançar após aprovação do responsável.

## Estado
Versão 0.2.0 implementada, **aguardando homologação**. Não iniciar a 0.3 sem aprovação.
A 0.1 teve o visual aprovado (é a referência; não mudar sem autorização) e o responsável autorizou iniciar a 0.2;
o checklist da 0.1 não foi marcado item a item.

Concluído: ver CHANGELOG.md. Decisões: ver ARCHITECTURE.md. Pendências: docs/HOMOLOGACAO-V0.2.md e SECURITY.md.

## Próximos passos
1. Homologar a 0.2 e testar a implantação em um subdomínio da Hostinger (ainda não feito).
2. Após aprovação, V0.3: leads, funil Kanban, propostas em PDF, follow-up, conversão em cliente.

## Para continuar o desenvolvimento
- Novo módulo: seguir a lista em "Isolamento entre organizações" (ARCHITECTURE.md).
- Nunca editar migrations já aplicadas; atualizar CHANGELOG, API, DATABASE e este arquivo.
- Antes de entregar: `php artisan test`, `vendor/bin/pint`, `npm run build`, `composer audit`, `npm audit`.
- `legacy/meu-caixa/` é outro projeto; não misturar.
