<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

class DoctorCommand extends Command
{
    protected $signature = 'app:doctor';

    protected $description = 'Verifica se o servidor atende aos requisitos (não exibe segredos).';

    private bool $failed = false;

    public function handle(): int
    {
        $this->check('PHP >= 8.3 (atual: '.PHP_VERSION.')', PHP_VERSION_ID >= 80300);

        foreach (['ctype', 'curl', 'dom', 'fileinfo', 'filter', 'gd', 'intl', 'mbstring', 'openssl', 'pdo_mysql', 'session', 'tokenizer', 'xml', 'zip'] as $extension) {
            $this->check("Extensão {$extension}", extension_loaded($extension));
        }

        foreach ([storage_path(), base_path('bootstrap/cache')] as $path) {
            $this->check("Gravável: {$path}", is_writable($path));
        }

        $this->check('APP_KEY definida', (string) config('app.key') !== '');
        $this->check('Frontend compilado (public/app/index.html)', is_file(public_path('app/index.html')));

        try {
            $version = DB::selectOne('select version() as v')->v ?? '?';
            $this->check("Conexão com o banco ({$version})", true);
        } catch (Throwable) {
            $this->check('Conexão com o banco', false);
        }

        if (app()->isProduction()) {
            $this->check('APP_DEBUG desligado', ! config('app.debug'));
            $this->check('APP_URL usa HTTPS', str_starts_with((string) config('app.url'), 'https://'));
            $this->check('Cookie de sessão somente HTTPS', (bool) config('session.secure'));
            $this->check('E-mail configurado (diferente de "log")', config('mail.default') !== 'log');
        }

        try {
            $last = Cache::get('cron.heartbeat');
            $this->check('Cron executando ('.($last ?: 'nunca').')', $last && now()->diffInMinutes($last, true) <= 5);
        } catch (Throwable) {
            $this->check('Cron executando', false);
        }

        if (app()->isProduction()) {
            $backup = storage_path('framework/ultimo-backup');
            $when = is_file($backup) ? trim((string) file_get_contents($backup)) : '';
            $this->check('Backup nas últimas 48 h ('.($when ?: 'nunca').')', $when !== '' && now()->diffInHours($when, true) <= 48);
        }

        return $this->failed ? self::FAILURE : self::SUCCESS;
    }

    private function check(string $label, bool $ok): void
    {
        $this->failed = $this->failed || ! $ok;
        $this->line(($ok ? '<info>[ok]</info>    ' : '<error>[falha]</error> ').$label);
    }
}
