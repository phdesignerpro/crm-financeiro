# Handoff

## Contexto
PH Growth Studio: plataforma de gestão da agência PH Growth (uso interno, futuro SaaS). Domínio previsto
`crm.phgrowth.com.br`, Hostinger Business. pt-BR, BRL, America/Sao_Paulo, DD/MM/AAAA, 24 h.
Restrições: sem WordPress, Supabase, VPS, Redis, Docker ou workers permanentes; priorizar solução própria.
Protótipo visual aprovado: link no briefing original do projeto (não publicado aqui).
Processo: uma versão por vez; só avançar após aprovação do responsável.

## Estado
Versão 0.1.0 implementada, **aguardando homologação**. Não iniciar a 0.2 sem aprovação.

Concluído: ver CHANGELOG.md. Decisões: ver ARCHITECTURE.md. Pendências: docs/HOMOLOGACAO-V0.1.md e SECURITY.md.

## Próximos passos
1. Visual atual **aprovado** pelo responsável: é a referência (tokens em `frontend/src/index.css`); não mudar sem autorização.
2. Homologar localmente e testar a implantação em subdomínio de teste.
3. Após aprovação, V0.2: clientes, serviços contratados, dashboard, histórico.

## Para continuar o desenvolvimento
- Novo módulo: seguir a lista em "Isolamento entre organizações" (ARCHITECTURE.md).
- Nunca editar migrations já aplicadas; atualizar CHANGELOG, API, DATABASE e este arquivo.
- Antes de entregar: `php artisan test`, `vendor/bin/pint`, `npm run build`, `composer audit`, `npm audit`.
- `legacy/meu-caixa/` é outro projeto; não misturar.
