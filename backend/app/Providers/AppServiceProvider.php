<?php

namespace App\Providers;

use App\Models\User;
use App\Services\Audit;
use App\Support\CurrentOrganization;
use App\Support\Permissions;
use Illuminate\Auth\Events\Failed;
use Illuminate\Auth\Events\Login;
use Illuminate\Auth\Events\Logout;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Events\TwoFactorAuthenticationConfirmed;
use Laravel\Fortify\Events\TwoFactorAuthenticationDisabled;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // "scoped" é reiniciado a cada requisição/job.
        $this->app->scoped(CurrentOrganization::class);
    }

    public function boot(): void
    {
        Model::preventLazyLoading(! $this->app->isProduction() && ! $this->app->runningInConsole());

        // Index utf8mb4 compatível também com MariaDB/MySQL mais antigos.
        Schema::defaultStringLength(191);

        foreach (Permissions::all() as $permission) {
            Gate::define($permission, function (User $user) use ($permission) {
                $context = app(CurrentOrganization::class);

                return $context->has() && $context->membership()->allows($permission);
            });
        }

        Password::defaults(fn () => Password::min(12)->letters()->mixedCase()->numbers());

        // O endereço vem da configuração, nunca do cabeçalho Host. O token fica no fragmento (não vai para logs).
        ResetPassword::createUrlUsing(fn (User $user, string $token) => rtrim(config('app.url'), '/')
            .'/redefinir-senha#'.http_build_query(['token' => $token, 'email' => $user->email]));

        $this->auditAuthentication();
    }

    private function auditAuthentication(): void
    {
        Event::listen(function (Login $event) {
            $event->user->forceFill(['last_login_at' => now()])->save();
            Audit::record('auth.login', user: $event->user);
        });

        Event::listen(function (Logout $event) {
            if ($event->user) {
                Audit::record('auth.logout', user: $event->user);
            }
        });

        Event::listen(function (Failed $event) {
            if ($event->user) {
                Audit::record('auth.failed', user: $event->user);
            }
        });

        Event::listen(function (PasswordReset $event) {
            DB::table('sessions')->where('user_id', $event->user->id)->delete();
            Audit::record('auth.password_reset', user: $event->user);
        });

        Event::listen(fn (TwoFactorAuthenticationConfirmed $e) => Audit::record('auth.2fa_enabled', user: $e->user));
        Event::listen(fn (TwoFactorAuthenticationDisabled $e) => Audit::record('auth.2fa_disabled', user: $e->user));
    }
}
