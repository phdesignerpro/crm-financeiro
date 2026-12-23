<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id');
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->unsignedBigInteger('assignee_id')->nullable();
            $table->foreign('assignee_id')->references('id')->on('memberships')->nullOnDelete();
            $table->string('name', 120);
            $table->string('url', 500);
            $table->string('type', 10)->default('site');
            $table->string('platform', 80)->nullable();
            $table->string('hosting', 120)->nullable();
            // Onde o acesso está guardado (nunca a senha).
            $table->string('access_location', 191)->nullable();
            $table->text('notes')->nullable();
            $table->boolean('monitor')->default(true);
            $table->dateTime('checked_at')->nullable();
            $table->unsignedSmallInteger('http_status')->nullable();
            $table->unsignedInteger('response_ms')->nullable();
            $table->string('check_error', 191)->nullable();
            $table->unsignedSmallInteger('failures')->default(0);
            $table->dateTime('down_since')->nullable();
            $table->date('ssl_expires_on')->nullable();
            $table->unsignedSmallInteger('ssl_notice')->nullable();
            $table->timestamps();
            $table->unique(['id', 'organization_id']);
            $table->index(['monitor', 'checked_at']);
        });

        Schema::create('site_renewals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('site_id');
            $table->foreign(['site_id', 'organization_id'])->references(['id', 'organization_id'])->on('sites')->cascadeOnDelete();
            $table->string('kind', 10);
            $table->string('description', 191)->nullable();
            $table->date('due_date');
            $table->unsignedSmallInteger('period_months')->nullable();
            // Menor prazo (em dias) já avisado para o vencimento atual.
            $table->unsignedSmallInteger('notice')->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'due_date']);
        });

        Schema::create('site_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('site_id');
            $table->foreign(['site_id', 'organization_id'])->references(['id', 'organization_id'])->on('sites')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->date('date');
            $table->text('body');
            $table->timestamps();
        });

        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), ['sites.view', 'sites.manage'])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['site_logs', 'site_renewals', 'sites'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
