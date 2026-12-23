# Homologação da V0.1

Marque cada item. Se algo falhar, anote a tela, o que fez e o que esperava.

- [ ] Instalação local concluída seguindo o README
- [ ] Login com senha correta; senha errada é recusada em português
- [ ] "Esqueci minha senha": o link (no log local) cria uma nova senha
- [ ] Ativar 2FA, sair e entrar com o código; testar um código de recuperação
- [ ] Ver e encerrar sessões (use outro navegador)
- [ ] Convidar um colaborador e aceitar o convite
- [ ] Colaborador não vê Usuários, Funções nem Auditoria (também digitando o endereço)
- [ ] Criar função personalizada e criar uma exceção de permissão para um usuário
- [ ] Desativar um usuário: ele perde o acesso
- [ ] Alterar nome, cor, logotipo e fuso da agência
- [ ] Conferir a auditoria
- [ ] Modo claro e escuro; computador, tablet e celular
- [ ] **Identidade visual: comparar com o protótipo aprovado**
- [ ] (Antes de produção) Instalação de teste na Hostinger, e-mail, Cron, backup e restauração

Aprovação: ______________  Data: ___/___/______

## Limitações e problemas conhecidos

- O visual **não foi comparado ao protótipo aprovado** (o endereço estava bloqueado no ambiente de desenvolvimento);
  foi feito a partir das diretrizes escritas.
- Não testado em servidor Hostinger nem em MySQL 8 (testado em MariaDB 10.11 e PHP 8.3).
- O envio real de e-mail por SMTP não foi testado.
- Os itens "Próximas versões" do menu são apenas indicativos; o dashboard chega na V0.2.
- Novas organizações (para futuro SaaS) não são criadas pela interface.
- Não há troca de e-mail da conta nem 2FA obrigatório.
- Se o único proprietário perder o 2FA e os códigos: `php artisan app:reset-2fa email` no servidor.
