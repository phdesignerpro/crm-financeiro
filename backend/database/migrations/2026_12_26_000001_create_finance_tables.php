<?php

use App\Support\FinanceOptions;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('client_services', fn (Blueprint $table) => $table->unsignedTinyInteger('due_day')->nullable()->after('billing'));

        Schema::create('finance_categories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('kind', 8);
            $table->timestamps();
            $table->unique(['organization_id', 'kind', 'name']);
            $table->unique(['id', 'organization_id']);
        });

        Schema::create('finance_recurrences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('description', 191);
            $table->unsignedBigInteger('category_id')->nullable();
            $table->foreign(['category_id', 'organization_id'])->references(['id', 'organization_id'])->on('finance_categories');
            $table->decimal('amount', 14, 2);
            $table->unsignedTinyInteger('due_day');
            $table->date('start_month');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('finance_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 8); // income, expense, ad_spend
            $table->string('description', 191);
            $table->unsignedBigInteger('category_id')->nullable();
            $table->foreign(['category_id', 'organization_id'])->references(['id', 'organization_id'])->on('finance_categories');
            $table->unsignedBigInteger('client_id')->nullable();
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->foreignId('client_service_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('recurrence_id')->nullable()->constrained('finance_recurrences')->nullOnDelete();
            $table->date('competence');
            $table->date('due_date');
            $table->date('paid_at')->nullable();
            $table->decimal('amount', 14, 2);
            $table->string('payment_method', 16)->nullable();
            $table->string('notes', 1000)->nullable();
            $table->timestamps();
            $table->softDeletes();
            // Uma geração por contrato/despesa fixa por mês, mesmo com cron e botão juntos.
            $table->unique(['client_service_id', 'competence']);
            $table->unique(['recurrence_id', 'competence']);
            $table->index(['organization_id', 'kind', 'competence']);
            $table->index(['organization_id', 'kind', 'due_date']);
            $table->index(['organization_id', 'paid_at']);
        });

        foreach (DB::table('organizations')->pluck('id') as $organizationId) {
            foreach (FinanceOptions::DEFAULT_CATEGORIES as [$kind, $name]) {
                DB::table('finance_categories')->insert([
                    'organization_id' => $organizationId, 'kind' => $kind, 'name' => $name,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        }

        foreach (DB::table('roles')->where('is_system', true)->whereIn('key', ['owner', 'admin'])->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), ['finance.view', 'finance.manage'])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['finance_entries', 'finance_recurrences', 'finance_categories'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::table('client_services', fn (Blueprint $table) => $table->dropColumn('due_day'));
    }
};
