<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Mail;
use Throwable;

class ConfigureMailCommand extends Command
{
    protected $signature = 'app:configurar-email {--arquivo= : .env a alterar (padrão: o da instalação)}';

    protected $description = 'Configura o e-mail do sistema (SMTP da Hostinger) e envia um teste. A senha não aparece na tela.';

    public function handle(): int
    {
        $file = $this->option('arquivo') ?: base_path('.env');
        if (! is_file($file) || ! is_writable($file)) {
            $this->error('Arquivo .env não encontrado ou sem permissão de escrita.');

            return self::FAILURE;
        }

        $address = trim((string) $this->ask('Endereço que envia', 'nao-responda@phgrowth.com.br'));
        $password = (string) $this->secret('Senha dessa caixa de e-mail (não aparece enquanto digita)');
        $to = trim((string) $this->ask('Enviar o teste para qual e-mail?'));
        if (! filter_var($address, FILTER_VALIDATE_EMAIL) || ! filter_var($to, FILTER_VALIDATE_EMAIL) || $password === '' || preg_match('/[\r\n]/', $password)) {
            $this->error('Confira os e-mails e a senha.');

            return self::FAILURE;
        }

        config([
            'mail.default' => 'smtp', 'mail.mailers.smtp.scheme' => 'smtps', 'mail.mailers.smtp.host' => 'smtp.hostinger.com',
            'mail.mailers.smtp.port' => 465, 'mail.mailers.smtp.username' => $address, 'mail.mailers.smtp.password' => $password,
            'mail.from.address' => $address,
        ]);
        try {
            Mail::raw('Se você recebeu esta mensagem, o e-mail do PH Growth Studio está funcionando.', fn ($m) => $m->to($to)->subject('Teste de e-mail · PH Growth Studio'));
        } catch (Throwable $e) {
            // A mensagem do servidor pode repetir o que foi enviado: a senha é removida.
            $this->error('Não foi possível enviar: '.str_replace([$password, base64_encode($password)], '***', $e->getMessage()));
            $this->line('Nada foi alterado.');

            return self::FAILURE;
        }

        $this->write($file, [
            'MAIL_MAILER' => 'smtp', 'MAIL_SCHEME' => 'smtps', 'MAIL_HOST' => 'smtp.hostinger.com', 'MAIL_PORT' => '465',
            'MAIL_USERNAME' => $address, 'MAIL_PASSWORD' => $password, 'MAIL_FROM_ADDRESS' => $address,
        ]);
        if (! $this->option('arquivo')) {
            Artisan::call('config:cache');
        }
        $this->info("E-mail de teste enviado para {$to} e configuração salva.");

        return self::SUCCESS;
    }

    /** @param  array<string, string>  $values */
    private function write(string $file, array $values): void
    {
        $env = file_get_contents($file);
        foreach ($values as $key => $value) {
            $line = $key.'="'.str_replace(['\\', '"', '$'], ['\\\\', '\\"', '\\$'], $value).'"';
            $pattern = "/^{$key}=.*$/m";
            $env = preg_match($pattern, $env)
                ? preg_replace_callback($pattern, fn () => $line, $env)
                : rtrim($env, "\n")."\n{$line}\n";
        }
        file_put_contents($file, $env, LOCK_EX);
    }
}
