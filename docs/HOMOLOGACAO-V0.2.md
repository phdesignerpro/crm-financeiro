# Homologação da V0.2

- [ ] Atualização a partir da V0.1 mantém usuários e configurações
- [ ] Cadastrar serviços no catálogo
- [ ] Cadastrar cliente; CPF/CNPJ inválido e duplicado são recusados
- [ ] Editar cliente, trocar status e responsáveis
- [ ] Adicionar contatos e contas
- [ ] Contratar serviços e conferir os valores
- [ ] Anexar um contrato e um documento; baixar e excluir
- [ ] Registrar atividades e conferir o histórico
- [ ] Painel: números conferem com o cadastro; filtros por período, cliente e tipo
- [ ] Renovações vencidas e próximas aparecem
- [ ] Colaborador consulta clientes, mas não vê valores nem contratos e não edita
- [ ] Modo claro e escuro; computador, tablet e celular
- [ ] (Antes de produção) Instalação na Hostinger, upload de 10 MB, e-mail, Cron, backup e restauração

Aprovação: ______________  Data: ___/___/______

## Limitações e problemas conhecidos

- O painel mostra só clientes e contratos. Receitas, despesas e lucro (V0.5), propostas (V0.3), projetos e
  tarefas (V0.4), publicações e campanhas (V0.6/0.7) e alertas de domínio (V0.8) dependem desses módulos.
- "Mensalidades contratadas" não é valor recebido; em datas passadas usa o status atual.
- "Contas e integrações" é um registro manual; não há conexão com Meta ou Google ainda.
- Um contrato anexado como "Documento" fica visível a quem não tem permissão financeira.
- Anotações e atividades manuais são visíveis a quem vê o cliente: não escrever valores ali.
- Não há restauração de cliente excluído pela tela, importação ou exportação de clientes.
- Sem antivírus nos anexos.
- Não testado em servidor Hostinger, em MySQL 8 nem com envio real de e-mail.
