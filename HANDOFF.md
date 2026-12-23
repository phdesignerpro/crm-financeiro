# Handoff

## Contexto
PH Growth Studio: plataforma de gestão da agência PH Growth (uso interno, futuro SaaS). Domínio previsto
`app.phgrowth.com.br`, Hostinger Business. pt-BR, BRL, America/Sao_Paulo, DD/MM/AAAA, 24 h.
Restrições: sem WordPress, Supabase, VPS, Redis, Docker ou workers permanentes; priorizar solução própria.
Protótipo visual aprovado: link no briefing original do projeto (não publicado aqui).
Processo: uma versão por vez; só avançar após aprovação do responsável.

## Estado
0.2.0 aprovada e instalada na Hostinger (app.phgrowth.com.br; `app:doctor` todo ok, inclusive cron).
Na instalação: DNS do domínio em transição do Registro.br para a Hostinger; SMTP e upload de 10 MB ainda não testados.
Versão 0.3.0 (CRM) implementada, **aguardando homologação**. Não iniciar a 0.4 sem aprovação.

Concluído: ver CHANGELOG.md. Decisões: ver ARCHITECTURE.md. Pendências: docs/HOMOLOGACAO-V0.3.md e SECURITY.md.

## Próximos passos
1. Atualizar a instalação para a 0.3 com `atualizar.sh` e homologar.
2. Após aprovação, V0.4: projetos, tarefas, checklists, templates, calendário, horas.

## Para continuar o desenvolvimento
- Novo módulo: seguir a lista em "Isolamento entre organizações" (ARCHITECTURE.md).
- Nunca editar migrations já aplicadas; atualizar CHANGELOG, API, DATABASE e este arquivo.
- Antes de entregar: `php artisan test`, `vendor/bin/pint`, `npm run build`, `composer audit`, `npm audit`.
- `legacy/meu-caixa/` é outro projeto; não misturar.
