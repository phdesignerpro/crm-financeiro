# Implantação na Hostinger Business

> Este roteiro ainda não foi executado em um servidor Hostinger. Faça a primeira instalação em um subdomínio de
> teste e anote diferenças. Os nomes de menus do hPanel podem mudar.

## Requisitos

PHP 8.3+ (web e terminal), extensões `ctype curl dom fileinfo filter gd intl mbstring openssl pdo_mysql session
tokenizer xml zip`, MariaDB/MySQL, acesso SSH, Cron Jobs, SSL. Composer só é necessário se você não usar o ZIP de
produção (que já traz `vendor/`). Node não é necessário no servidor.

## Estrutura no servidor

```
domains/app.phgrowth.com.br/
  ph-app/        código, .env e storage (fora da web)
  public_html/   index.php, .htaccess e app/
```

Confirme no hPanel qual é a pasta raiz do subdomínio. `ph-app` precisa ficar **ao lado** dela. Se o subdomínio
apontar para uma pasta dentro do `public_html` do site principal, crie-o como site separado.

## Primeira instalação

1. hPanel: crie o subdomínio, ative o SSL, selecione PHP 8.3+, crie o banco e o usuário e uma caixa de e-mail.
2. Envie `ph-growth-studio-vX.Y.Z-producao.zip` e extraia em `domains/app.phgrowth.com.br/` (os arquivos ocultos,
   como `.htaccess`, precisam ir junto).
3. No SSH:

```bash
cd ~/domains/app.phgrowth.com.br/ph-app
cp .env.production.example .env
php artisan key:generate
```

4. Edite `.env` (banco e SMTP) e rode:

```bash
chmod 600 .env
php artisan migrate --force
php artisan config:cache && php artisan route:cache
php artisan app:install
```

5. Cron Job (hPanel → Avançado → Cron Jobs), a cada minuto, ajustando usuário e caminho do PHP:

```
/usr/bin/php /home/USUARIO/domains/app.phgrowth.com.br/ph-app/artisan schedule:run >/dev/null 2>&1
```

6. Após 2 minutos: `php artisan app:doctor`. Teste login e "Esqueci minha senha" (confere o e-mail) e ative o 2FA.

## Atualização

Envie o ZIP de produção para a pasta inicial da conta (`~`) e rode no SSH:

```bash
unzip -p ~/ph-growth-studio-vX.Y.Z-producao.zip atualizar.sh > ~/atualizar.sh && bash ~/atualizar.sh ~/ph-growth-studio-vX.Y.Z-producao.zip
```

O script grava o backup do banco, do `.env` e dos arquivos em `~/backups/`, coloca o sistema em manutenção,
copia a versão nova, aplica as migrations e roda o `app:doctor`. Se algo falhar, o sistema fica em manutenção:
não rode `php artisan up` antes de entender o erro.

Para voltar atrás: reinstale o ZIP anterior e, se a versão nova alterou o banco, restaure o backup.
Os backups ficam no mesmo servidor: copie-os periodicamente para fora e apague os antigos.

Anexos de até 10 MB dependem de `upload_max_filesize` ≥ 12M e `post_max_size` ≥ 14M. O pacote traz
`public_html/.user.ini` com esses valores; confirme em hPanel → Configuração PHP.

## E-mail

No servidor, dentro de `ph-app`: `php artisan app:configurar-email`. Pede o endereço, a senha da caixa (não aparece)
e um destinatário de teste; só grava no `.env` se o teste for enviado.

## Backup e restauração

`ph-app/backup.sh` grava banco e arquivos em `~/backups/diario/AAAA-MM-DD/` (7 dias) e o mais recente em
`~/backups/ultimo.tar`. Agende no hPanel → Cron Jobs, uma vez por dia:

```
/bin/bash /home/USUARIO/domains/app.phgrowth.com.br/ph-app/backup.sh
```

O `app:doctor` acusa se o último backup tem mais de 48 h.

**Cópia fora da Hostinger** (faça toda semana, no seu computador):

```
scp -P PORTA USUARIO@SERVIDOR:backups/ultimo.tar "PASTA_PRIVADA/backup.tar"
```

O arquivo contém dados de clientes: não compartilhe a pasta. Ele **não** inclui o `.env`; guarde uma cópia do
`.env` (ou ao menos a `APP_KEY`) num gerenciador de senhas. Sem a `APP_KEY` não se recuperam 2FA e tokens.

**Restaurar:** `tar -xf backup.tar`, `gunzip -c banco.sql.gz | mysql -u USUARIO_DB -p NOME_DB`,
`tar -xzf arquivos.tar.gz -C ph-app`, recoloque o `.env` e rode `php artisan config:cache`.

## Gerar o pacote

```bash
./scripts/build-release.sh
```

## Problemas comuns

| Sintoma | Verifique |
|---|---|
| Erro 500 | `ph-app/storage/logs`; versão do PHP; permissões de `storage` e `bootstrap/cache` |
| "Frontend não compilado" (503) | `public_html/app/index.html` existe? |
| "A página expirou" no login | `APP_URL` correto e acesso por HTTPS |
| E-mails não chegam | SMTP no `.env`, Cron ativo (os e-mails saem pela fila), SPF/DKIM do domínio |

## Monitoramento de sites

Usa o mesmo cron de `schedule:run` e a extensão `curl`; precisa de saída HTTP/HTTPS liberada no servidor.
Consulta até 15 sites a cada 5 minutos, cada um a cada 30 minutos, o que atende cerca de 90 sites.

## Inteligência artificial

Precisa de saída HTTPS para o provedor escolhido (`api.anthropic.com`, `api.openai.com` ou
`generativelanguage.googleapis.com`). A análise é uma requisição de até 150 segundos.
Trocar o `APP_KEY` invalida a chave salva: cadastre-a novamente.

## Integração com a Meta

- `APP_URL` precisa ser o endereço público com HTTPS: a Meta baixa os arquivos dele.
- Saída HTTPS para `graph.facebook.com` e cron de um em um minuto (já usado).
