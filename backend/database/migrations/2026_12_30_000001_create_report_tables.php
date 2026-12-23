<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id');
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->string('title', 191);
            $table->date('period_from');
            $table->date('period_to');
            // Texto revisado por uma pessoa; é o único que o cliente lê.
            $table->text('summary')->nullable();
            $table->json('data');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['id', 'organization_id']);
        });

        Schema::create('report_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('report_id');
            $table->foreign(['report_id', 'organization_id'])->references(['id', 'organization_id'])->on('reports')->cascadeOnDelete();
            $table->char('token_hash', 64)->unique();
            $table->dateTime('expires_at');
            $table->dateTime('revoked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('ai_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('provider', 10);
            $table->text('api_key');
            $table->string('key_hint', 8);
            $table->string('model', 100);
            $table->unsignedSmallInteger('monthly_limit')->default(30);
            // R$ por milhão de tokens, informados pela agência para estimar o gasto.
            $table->decimal('price_input', 10, 2)->nullable();
            $table->decimal('price_output', 10, 2)->nullable();
            $table->timestamps();
        });

        Schema::create('ai_analyses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            // Sem chave estrangeira: o custo continua registrado se o relatório for excluído.
            $table->unsignedBigInteger('report_id')->nullable()->index();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('provider', 10);
            $table->string('model', 100);
            $table->string('status', 8);
            $table->json('result')->nullable();
            $table->unsignedInteger('input_tokens')->default(0);
            $table->unsignedInteger('output_tokens')->default(0);
            $table->decimal('cost', 10, 4)->nullable();
            $table->string('error', 191)->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'created_at']);
        });

        $grants = [
            'owner' => ['reports.view', 'reports.manage', 'ai.use', 'ai.manage'],
            'admin' => ['reports.view', 'reports.manage', 'ai.use', 'ai.manage'],
            'manager' => ['reports.view', 'reports.manage', 'ai.use'],
            'member' => ['reports.view'],
        ];
        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), $grants[$role->key] ?? [])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['ai_analyses', 'ai_settings', 'report_links', 'reports'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
