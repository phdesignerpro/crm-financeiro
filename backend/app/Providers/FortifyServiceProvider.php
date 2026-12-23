<?php

namespace App\Providers;

use App\Actions\Fortify\ResetUserPassword;
use App\Actions\Fortify\UpdateUserPassword;
use App\Actions\Fortify\UpdateUserProfileInformation;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Fortify\Contracts\FailedPasswordResetLinkRequestResponse;
use Laravel\Fortify\Fortify;

class FortifyServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // E-mail inexistente responde igual a e-mail existente (evita enumeração de contas).
        $this->app->bind(FailedPasswordResetLinkRequestResponse::class, fn () => new class implements FailedPasswordResetLinkRequestResponse
        {
            public function toResponse($request)
            {
                return response()->json(['message' => trans('passwords.sent')]);
            }
        });
    }

    public function boot(): void
    {
        Fortify::updateUserProfileInformationUsing(UpdateUserProfileInformation::class);
        Fortify::updateUserPasswordsUsing(UpdateUserPassword::class);
        Fortify::resetUserPasswordsUsing(ResetUserPassword::class);

        RateLimiter::for('auth', fn (Request $request) => $request->is('api/auth/forgot-password', 'api/auth/reset-password')
            ? Limit::perMinute(6)->by('pwd|'.$request->ip())
            : Limit::perMinute(90)->by('auth|'.$request->ip()));

        RateLimiter::for('login', function (Request $request) {
            $email = Str::lower((string) $request->input(Fortify::username()));

            return [
                Limit::perMinute(5)->by($email.'|'.$request->ip()),
                Limit::perMinute(20)->by('ip|'.$request->ip()),
                Limit::perHour(30)->by('email|'.$email),
            ];
        });

        // Contador próprio: não pode ser consumido pelo uso normal da API.
        RateLimiter::for('confirm-password', fn (Request $request) => Limit::perMinute(6)->by('confirm|'.$request->user()?->id));

        RateLimiter::for('two-factor', fn (Request $request) => Limit::perMinute(5)->by(
            '2fa|'.($request->session()->get('login.id') ?? $request->ip())
        ));
    }
}
