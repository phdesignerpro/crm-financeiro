<?php

use App\Http\Middleware\ResolveOrganization;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;

$app = Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(SecurityHeaders::class);
        $middleware->alias(['org' => ResolveOrganization::class]);
        // A organização precisa estar definida antes da resolução de {model} nas rotas.
        $middleware->prependToPriorityList(before: SubstituteBindings::class, prepend: ResolveOrganization::class);
        $middleware->redirectGuestsTo('/entrar');
        $middleware->redirectUsersTo('/');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();

// Na hospedagem o código fica em "ph-app", ao lado do public_html (vale também para o artisan/cron).
if (basename($app->basePath()) === 'ph-app' && is_dir($public = dirname($app->basePath()).'/public_html')) {
    $app->usePublicPath($public);
}

return $app;
