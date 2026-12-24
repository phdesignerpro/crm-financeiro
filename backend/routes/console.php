<?php

use App\Services\FinanceGenerator;
use App\Services\Google\AdSync as GoogleAdSync;
use App\Services\Meta\AdSync;
use App\Services\Meta\Publisher;
use App\Services\SiteMonitor;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schedule;

/*
 * Um único Cron Job (`schedule:run` a cada minuto) executa tudo. Usamos `call` em vez de `command`
 * porque `command` abre processos com proc_open, que pode estar desativado em hospedagem compartilhada.
 */
Schedule::call(fn () => Cache::forever('cron.heartbeat', now()->toIso8601String()))
    ->everyMinute()->name('heartbeat');

Schedule::call(fn () => Artisan::call('queue:work', ['--stop-when-empty' => true, '--max-time' => 50, '--tries' => 3, '--backoff' => 60]))
    ->everyMinute()->name('queue')->withoutOverlapping(5);

// Mensalidades e despesas fixas do mês. Idempotente: pode rodar várias vezes.
Schedule::call(fn () => app(FinanceGenerator::class)->currentMonthForAll())
    ->dailyAt('04:11')->timezone('America/Sao_Paulo')->name('finance')->withoutOverlapping();

// Publicação dos conteúdos agendados e sincronização dos anúncios (Meta e Google).
Schedule::call(fn () => app(Publisher::class)->publishDue())
    ->everyMinute()->name('publish')->withoutOverlapping(10);

Schedule::call(fn () => app(AdSync::class)->syncDue())
    ->hourlyAt(23)->name('meta-sync')->withoutOverlapping(30);

Schedule::call(fn () => app(GoogleAdSync::class)->syncDue())
    ->hourlyAt(41)->name('google-sync')->withoutOverlapping(30);

// Sites monitorados (lote pequeno para caber na hospedagem compartilhada) e avisos de vencimento.
Schedule::call(fn () => app(SiteMonitor::class)->checkDue())
    ->everyFiveMinutes()->name('sites')->withoutOverlapping(10);

Schedule::call(fn () => app(SiteMonitor::class)->reminders())
    ->dailyAt('08:07')->timezone('America/Sao_Paulo')->name('site-reminders')->withoutOverlapping();

Schedule::call(function () {
    $days = (int) config('app.audit_retention_days');

    DB::table('audit_logs')->where('created_at', '<', now()->subDays($days))->delete();
    DB::table('invitations')->where('expires_at', '<', now()->subDays(30))->delete();
    Artisan::call('auth:clear-resets');
    Artisan::call('queue:prune-failed', ['--hours' => 720]);
})->dailyAt('03:17')->timezone('America/Sao_Paulo')->name('prune')->withoutOverlapping();
