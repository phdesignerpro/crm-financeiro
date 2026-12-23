<?php

use Illuminate\Foundation\Application;
use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

// Na hospedagem, o código fica fora do public_html, na pasta irmã "ph-app" (ver DEPLOYMENT.md).
$base = is_dir(__DIR__.'/../ph-app') ? __DIR__.'/../ph-app' : __DIR__.'/..';

// Determine if the application is in maintenance mode...
if (file_exists($maintenance = $base.'/storage/framework/maintenance.php')) {
    require $maintenance;
}

// Register the Composer autoloader...
require $base.'/vendor/autoload.php';

// Bootstrap Laravel and handle the request...
/** @var Application $app */
$app = require_once $base.'/bootstrap/app.php';

// Mantém public_path() apontando para a pasta realmente servida.
$app->usePublicPath(__DIR__);

$app->handleRequest(Request::capture());
