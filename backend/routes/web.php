<?php

use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\ApprovalController;
use App\Http\Controllers\Api\AuditLogController;
use App\Http\Controllers\Api\ClientAccountController;
use App\Http\Controllers\Api\ClientActivityController;
use App\Http\Controllers\Api\ClientContactController;
use App\Http\Controllers\Api\ClientController;
use App\Http\Controllers\Api\ClientDocumentController;
use App\Http\Controllers\Api\ClientFolderController;
use App\Http\Controllers\Api\ClientServiceController;
use App\Http\Controllers\Api\CoachController;
use App\Http\Controllers\Api\CrmReportController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\FinanceEntryController;
use App\Http\Controllers\Api\FinanceHealthController;
use App\Http\Controllers\Api\FinanceReportController;
use App\Http\Controllers\Api\FinanceSetupController;
use App\Http\Controllers\Api\GoogleIntegrationController;
use App\Http\Controllers\Api\IntegrationController;
use App\Http\Controllers\Api\InvitationController;
use App\Http\Controllers\Api\LeadController;
use App\Http\Controllers\Api\MediaController;
use App\Http\Controllers\Api\MemberController;
use App\Http\Controllers\Api\NoticeController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\ProjectController;
use App\Http\Controllers\Api\ProjectTemplateController;
use App\Http\Controllers\Api\ProposalController;
use App\Http\Controllers\Api\PublicReportController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\ServiceController;
use App\Http\Controllers\Api\SiteController;
use App\Http\Controllers\Api\SocialAssetController;
use App\Http\Controllers\Api\SocialLinkController;
use App\Http\Controllers\Api\SocialPostController;
use App\Http\Controllers\Api\StageController;
use App\Http\Controllers\Api\TaskController;
use App\Http\Controllers\Api\TaskWorkController;
use App\Http\Controllers\Api\TrafficController;
use Illuminate\Support\Facades\Route;

// API consumida pelo frontend (mesma origem): sessão em cookie + proteção CSRF do grupo "web".
// As rotas de autenticação (/api/auth/*) são registradas pelo Laravel Fortify.
Route::prefix('api')->group(function () {
    Route::get('csrf', fn () => response()->noContent());

    // Aprovação pelo cliente: sem login, pelo código do link.
    Route::middleware('throttle:60,1,approval')->group(function () {
        Route::post('approval/lookup', [ApprovalController::class, 'show']);
        Route::post('approval/decide', [ApprovalController::class, 'decide']);
    });
    Route::get('approval/{link}/assets/{asset}', [ApprovalController::class, 'asset'])
        ->whereNumber(['link', 'asset'])->middleware(['signed:relative', 'throttle:300,1,approval-files'])->name('approval.asset');

    // Relatório do cliente: sem login, pelo código do link.
    Route::post('report-link/lookup', [PublicReportController::class, 'show'])->middleware('throttle:60,1,report-link');
    Route::get('report-link/{link}/pdf', [PublicReportController::class, 'pdf'])
        ->whereNumber('link')->middleware(['signed:relative', 'throttle:20,1,report-pdf'])->name('report-link.pdf');

    // Arquivo que a Meta baixa para publicar: endereço temporário, assinado no caminho.
    Route::get('media/{asset}/{expires}/{signature}/{name}', MediaController::class)->whereNumber(['asset', 'expires'])
        ->where(['signature' => '[a-f0-9]{64}', 'name' => 'imagem\.jpg|video\.mp4'])->middleware('throttle:600,1,media');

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

        Route::get('notices', [NoticeController::class, 'index']);
        Route::post('notices/read', [NoticeController::class, 'read']);

        Route::get('projects/options', [ProjectController::class, 'options']);
        Route::apiResource('projects', ProjectController::class);
        Route::post('projects/{project}/tasks', [TaskController::class, 'store']);
        Route::post('projects/{project}/template', [ProjectTemplateController::class, 'fromProject']);
        Route::apiResource('project-templates', ProjectTemplateController::class)->parameters(['project-templates' => 'template'])->except('show');
        Route::get('tasks', [TaskController::class, 'index']);
        Route::get('tasks/{task}', [TaskController::class, 'show']);
        Route::patch('tasks/{task}', [TaskController::class, 'update']);
        Route::delete('tasks/{task}', [TaskController::class, 'destroy']);
        Route::post('tasks/{task}/status', [TaskController::class, 'status']);
        Route::put('tasks/{task}/checklist', [TaskController::class, 'checklist']);
        Route::post('tasks/{task}/comments', [TaskWorkController::class, 'comment']);
        Route::post('tasks/{task}/attachments', [TaskWorkController::class, 'attach']);
        Route::get('attachments/{attachment}', [TaskWorkController::class, 'download']);
        Route::delete('attachments/{attachment}', [TaskWorkController::class, 'detach']);
        Route::post('tasks/{task}/time', [TaskWorkController::class, 'addTime']);
        Route::post('tasks/{task}/timer', [TaskWorkController::class, 'startTimer']);
        Route::get('timer', [TaskWorkController::class, 'running']);
        Route::post('timer/stop', [TaskWorkController::class, 'stopTimer']);
        Route::delete('time/{entry}', [TaskWorkController::class, 'removeTime']);

        Route::prefix('finance')->group(function () {
            Route::get('options', [FinanceEntryController::class, 'options']);
            Route::get('health', [FinanceHealthController::class, 'show']);
            Route::put('settings', [FinanceHealthController::class, 'save']);
            Route::post('invoice-month', [FinanceHealthController::class, 'invoiceMonth']);
            Route::get('entries', [FinanceEntryController::class, 'index']);
            Route::post('entries', [FinanceEntryController::class, 'store']);
            Route::patch('entries/{entry}', [FinanceEntryController::class, 'update']);
            Route::post('entries/{entry}/pay', [FinanceEntryController::class, 'pay']);
            Route::delete('entries/{entry}', [FinanceEntryController::class, 'destroy']);
            Route::post('generate', [FinanceEntryController::class, 'generate']);
            Route::get('export.csv', [FinanceEntryController::class, 'csv']);
            Route::get('summary', [FinanceReportController::class, 'summary']);
            Route::get('report.pdf', [FinanceReportController::class, 'pdf']);
            Route::get('recurrences', [FinanceSetupController::class, 'recurrences']);
            Route::post('recurrences', [FinanceSetupController::class, 'storeRecurrence']);
            Route::patch('recurrences/{recurrence}', [FinanceSetupController::class, 'updateRecurrence']);
            Route::delete('recurrences/{recurrence}', [FinanceSetupController::class, 'destroyRecurrence']);
            Route::post('categories', [FinanceSetupController::class, 'storeCategory']);
            Route::delete('categories/{category}', [FinanceSetupController::class, 'destroyCategory']);
        });

        Route::prefix('social')->group(function () {
            Route::get('options', [SocialPostController::class, 'options']);
            Route::apiResource('posts', SocialPostController::class);
            Route::post('posts/{post}/status', [SocialPostController::class, 'status']);
            Route::post('posts/{post}/schedule', [SocialPostController::class, 'schedule']);
            Route::delete('posts/{post}/schedule', [SocialPostController::class, 'unschedule']);
            Route::delete('posts/{post}/publications', [SocialPostController::class, 'unpublish']);
            Route::post('posts/{post}/comments', [SocialPostController::class, 'comment']);
            Route::get('assets', [SocialAssetController::class, 'index']);
            Route::post('assets', [SocialAssetController::class, 'store']);
            Route::get('assets/{asset}/file', [SocialAssetController::class, 'file']);
            Route::delete('assets/{asset}', [SocialAssetController::class, 'destroy']);
            Route::get('links', [SocialLinkController::class, 'index']);
            Route::post('links', [SocialLinkController::class, 'store']);
            Route::delete('links/{link}', [SocialLinkController::class, 'destroy']);
        });

        Route::prefix('traffic')->controller(TrafficController::class)->group(function () {
            Route::get('accounts', 'accounts');
            Route::post('accounts', 'storeAccount');
            Route::patch('accounts/{account}', 'updateAccount');
            Route::delete('accounts/{account}', 'destroyAccount');
            Route::post('accounts/{account}/import', 'import');
            Route::delete('accounts/{account}/metrics', 'clear');
            Route::get('accounts/{account}/notes', 'notes');
            Route::post('accounts/{account}/notes', 'storeNote');
            Route::delete('notes/{note}', 'destroyNote');
            Route::get('accounts/{account}/coach', [CoachController::class, 'show']);
            Route::post('accounts/{account}/coach', [CoachController::class, 'store'])->middleware('throttle:4,1,coach');
            Route::post('accounts/{account}/sync', 'sync')->middleware('throttle:10,1,meta-sync');
            Route::get('report', 'report');
            Route::get('weekly', 'weekly');
            Route::post('weekly/analysis', 'weeklyAnalysis')->middleware('throttle:5,1,ai');
        });

        Route::prefix('sites')->controller(SiteController::class)->group(function () {
            Route::get('options', 'options');
            Route::get('/', 'index');
            Route::post('/', 'store');
            Route::get('{site}', 'show')->whereNumber('site');
            Route::patch('{site}', 'update')->whereNumber('site');
            Route::delete('{site}', 'destroy')->whereNumber('site');
            Route::post('{site}/check', 'check')->whereNumber('site')->middleware('throttle:10,1,site-check');
            Route::post('{site}/renewals', 'storeRenewal')->whereNumber('site');
            Route::post('{site}/logs', 'storeLog')->whereNumber('site');
            Route::patch('renewals/{renewal}', 'updateRenewal');
            Route::post('renewals/{renewal}/renew', 'renew');
            Route::delete('renewals/{renewal}', 'destroyRenewal');
            Route::delete('logs/{log}', 'destroyLog');
        });

        Route::prefix('reports')->controller(ReportController::class)->group(function () {
            Route::get('/', 'index');
            Route::post('/', 'store');
            Route::get('{report}', 'show')->whereNumber('report');
            Route::patch('{report}', 'update')->whereNumber('report');
            Route::delete('{report}', 'destroy')->whereNumber('report');
            Route::post('{report}/refresh', 'refresh')->whereNumber('report');
            Route::post('{report}/analyze', 'analyze')->whereNumber('report')->middleware('throttle:5,1,ai');
            Route::get('{report}/pdf', 'pdf')->whereNumber('report');
            Route::post('{report}/links', 'createLink')->whereNumber('report');
            Route::delete('links/{link}', 'revokeLink');
        });
        Route::prefix('ai')->controller(AiController::class)->group(function () {
            Route::get('settings', 'show');
            Route::put('settings', 'update');
            Route::delete('settings', 'destroy');
            Route::post('models', 'models')->middleware('throttle:10,1,ai-models');
        });

        Route::prefix('integrations')->controller(IntegrationController::class)->group(function () {
            Route::get('/', 'show');
            Route::put('meta', 'connect')->middleware('throttle:10,1,meta');
            Route::delete('meta', 'disconnect');
            Route::get('meta/assets', 'assets')->middleware('throttle:20,1,meta-assets');
            Route::put('meta/page', 'linkPage');
            Route::delete('meta/page/{client}', 'unlinkPage')->whereNumber('client');
            Route::put('meta/account', 'linkAccount');
        });

        Route::prefix('integrations/google')->controller(GoogleIntegrationController::class)->group(function () {
            Route::get('/', 'show');
            Route::put('/', 'save')->middleware('throttle:10,1,google');
            Route::delete('/', 'disconnect');
            Route::post('authorize', 'authorizeUrl')->middleware('throttle:10,1,google');
            Route::get('callback', 'callback')->middleware('throttle:10,1,google');
            Route::get('accounts', 'accounts')->middleware('throttle:20,1,google-accounts');
            Route::put('account', 'linkAccount')->middleware('throttle:20,1,google-accounts');
        });

        Route::prefix('crm')->group(function () {
            Route::get('board', [LeadController::class, 'board']);
            Route::get('owners', [LeadController::class, 'owners']);
            Route::get('report', CrmReportController::class);
            Route::get('stages', [StageController::class, 'index']);
            Route::post('stages', [StageController::class, 'store']);
            Route::put('stages/order', [StageController::class, 'reorder']);
            Route::patch('stages/{stage}', [StageController::class, 'update']);
            Route::delete('stages/{stage}', [StageController::class, 'destroy']);
        });
        Route::apiResource('leads', LeadController::class)->except('index');
        Route::post('leads/{lead}/move', [LeadController::class, 'move']);
        Route::post('leads/{lead}/activities', [LeadController::class, 'activity']);
        Route::post('leads/{lead}/convert', [LeadController::class, 'convert']);
        Route::post('leads/{lead}/proposals', [ProposalController::class, 'store']);
        Route::patch('proposals/{proposal}', [ProposalController::class, 'update']);
        Route::post('proposals/{proposal}/status', [ProposalController::class, 'status']);
        Route::delete('proposals/{proposal}', [ProposalController::class, 'destroy']);
        Route::get('proposals/{proposal}/pdf', [ProposalController::class, 'pdf']);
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
            Route::get('folders', [ClientFolderController::class, 'index']);
            Route::post('folders', [ClientFolderController::class, 'store']);
            Route::patch('folders/{folder}', [ClientFolderController::class, 'update']);
            Route::delete('folders/{folder}', [ClientFolderController::class, 'destroy']);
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

// Páginas públicas, sem JavaScript: o Google as confere na tela de consentimento.
Route::view('sobre', 'legal.sobre');
Route::view('privacidade', 'legal.privacidade');
Route::view('termos', 'legal.termos');

// Demais caminhos entregam o frontend compilado (React Router cuida das telas).
Route::fallback(function () {
    $index = public_path('app/index.html');

    abort_unless(is_file($index), 503, 'Frontend não compilado. Rode "npm run build" na pasta frontend.');

    return response(file_get_contents($index), 200, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-cache']);
});
