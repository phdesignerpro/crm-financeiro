<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\ClientAccountController;
use App\Http\Controllers\Api\ClientActivityController;
use App\Http\Controllers\Api\ClientContactController;
use App\Http\Controllers\Api\ClientController;
use App\Http\Controllers\Api\ClientDocumentController;
use App\Http\Controllers\Api\ClientServiceController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\InvitationController;
use App\Http\Controllers\Api\MemberController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\ServiceController;
use Illuminate\Support\Facades\Route;

// API consumida pelo frontend (mesma origem): sessão em cookie + proteção CSRF do grupo "web".
// As rotas de autenticação (/api/auth/*) são registradas pelo Laravel Fortify.
Route::prefix('api')->group(function () {
    Route::get('csrf', fn () => response()->noContent());

    Route::middleware('throttle:20,1,invites')->group(function () {
        Route::post('invitations/lookup', [InvitationController::class, 'lookup']);
        Route::post('invitations/accept', [InvitationController::class, 'accept']);
    });

    Route::middleware(['auth', 'throttle:180,1,api', 'org'])->group(function () {
        Route::get('me', [AccountController::class, 'me']);
        Route::post('organizations/switch', [AccountController::class, 'switchOrganization']);
        Route::get('profile/sessions', [AccountController::class, 'sessions']);
        Route::delete('profile/sessions', [AccountController::class, 'destroyOtherSessions']);
        Route::delete('profile/sessions/{publicId}', [AccountController::class, 'destroySession']);

        Route::get('organization', [OrganizationController::class, 'show']);
        Route::patch('organization', [OrganizationController::class, 'update']);
        Route::get('organization/logo', [OrganizationController::class, 'logo']);
        Route::post('organization/logo', [OrganizationController::class, 'storeLogo']);
        Route::delete('organization/logo', [OrganizationController::class, 'destroyLogo']);

        Route::get('members', [MemberController::class, 'index']);
        Route::patch('members/{member}', [MemberController::class, 'update']);
        Route::get('invitations', [InvitationController::class, 'index']);
        Route::post('invitations', [InvitationController::class, 'store']);
        Route::delete('invitations/{invitation}', [InvitationController::class, 'destroy']);

        Route::apiResource('roles', RoleController::class)->except('show');
        Route::get('audit-logs', [AuditLogController::class, 'index']);

        Route::get('dashboard', DashboardController::class);
        Route::get('services', [ServiceController::class, 'index']);
        Route::post('services', [ServiceController::class, 'store']);
        Route::patch('services/{service}', [ServiceController::class, 'update']);

        Route::get('clients/assignees', [ClientController::class, 'assignees']);
        Route::apiResource('clients', ClientController::class);
        // scopeBindings: o item precisa pertencer ao cliente da URL.
        Route::prefix('clients/{client}')->scopeBindings()->group(function () {
            Route::post('contacts', [ClientContactController::class, 'store']);
            Route::patch('contacts/{contact}', [ClientContactController::class, 'update']);
            Route::delete('contacts/{contact}', [ClientContactController::class, 'destroy']);
            Route::post('accounts', [ClientAccountController::class, 'store']);
            Route::delete('accounts/{account}', [ClientAccountController::class, 'destroy']);
            Route::get('services', [ClientServiceController::class, 'index']);
            Route::post('services', [ClientServiceController::class, 'store']);
            Route::patch('services/{service}', [ClientServiceController::class, 'update']);
            Route::delete('services/{service}', [ClientServiceController::class, 'destroy']);
            Route::get('documents', [ClientDocumentController::class, 'index']);
            Route::post('documents', [ClientDocumentController::class, 'store']);
            Route::get('documents/{document}', [ClientDocumentController::class, 'download']);
            Route::delete('documents/{document}', [ClientDocumentController::class, 'destroy']);
            Route::get('activities', [ClientActivityController::class, 'index']);
            Route::post('activities', [ClientActivityController::class, 'store']);
        });
    });

    Route::any('{any}', fn () => abort(404))->where('any', '.*');
});

// Demais caminhos entregam o frontend compilado (React Router cuida das telas).
Route::fallback(function () {
    $index = public_path('app/index.html');

    abort_unless(is_file($index), 503, 'Frontend não compilado. Rode "npm run build" na pasta frontend.');

    return response(file_get_contents($index), 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache']);
});
