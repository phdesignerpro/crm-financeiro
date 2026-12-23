<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\InvitationController;
use App\Http\Controllers\Api\MemberController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\RoleController;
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
    });

    Route::any('{any}', fn () => abort(404))->where('any', '.*');
});

// Demais caminhos entregam o frontend compilado (React Router cuida das telas).
Route::fallback(function () {
    $index = public_path('app/index.html');

    abort_unless(is_file($index), 503, 'Frontend não compilado. Rode "npm run build" na pasta frontend.');

    return response(file_get_contents($index), 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache']);
});
