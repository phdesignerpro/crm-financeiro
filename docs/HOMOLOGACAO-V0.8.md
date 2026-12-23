# Homologação da V0.8 — Sites e landing pages

- [ ] Cadastrar um site real de cliente e clicar em "Consultar agora": deve ficar "No ar" com a validade do SSL
- [ ] Cadastrar o próprio app.phgrowth.com.br
- [ ] Cadastrar um endereço que não existe e consultar duas vezes: alerta no sino e no painel
- [ ] Depois de 30 minutos, conferir a data da última consulta (cron funcionando)
- [ ] Adicionar um vencimento de domínio para os próximos dias e conferir o painel
- [ ] Marcar como renovado
- [ ] Registrar uma manutenção

## Limitações desta versão
- A consulta parte do próprio servidor: se a hospedagem cair, não há alerta. Sites na mesma hospedagem podem aparecer no ar mesmo inacessíveis de fora.
- Alertas só dentro do sistema (sem e-mail ou WhatsApp).
- Verifica a resposta do servidor, não o conteúdo da página; redirecionamentos contam como no ar.
- Somente IPv4.
- Vencimentos são digitados; não há consulta ao Registro.br nem à hospedagem.
