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
        Schema::create('finance_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->unique()->constrained()->cascadeOnDelete();
            $table->decimal('tax_rate', 5, 2)->default(6);
            $table->unsignedTinyInteger('tax_due_day')->default(20);
            // invoice: pela data da nota (mês de referência); receipt: pela data do recebimento.
            $table->string('tax_basis', 8)->default('invoice');
            $table->decimal('opening_balance', 14, 2)->nullable();
            $table->date('opening_date')->nullable();
            $table->timestamps();
        });

        Schema::table('finance_entries', function (Blueprint $table) {
            // Alíquota da nota; vazio = receita sem nota.
            $table->decimal('tax_rate', 5, 2)->nullable();
            // Preenchido só no lançamento de imposto estimado do mês.
            $table->date('tax_month')->nullable();
            $table->unique(['organization_id', 'tax_month']);
        });
        Schema::table('finance_categories', fn (Blueprint $table) => $table->string('cost_group', 10)->nullable());
        Schema::table('finance_recurrences', fn (Blueprint $table) => $table->string('frequency', 8)->default('monthly'));

        foreach (DB::table('organizations')->pluck('id') as $organization) {
            foreach (FinanceOptions::DEFAULT_CATEGORIES as [$kind, $name, $group]) {
                $where = ['organization_id' => $organization, 'kind' => $kind, 'name' => $name];
                if (! DB::table('finance_categories')->where($where)->exists()) {
                    DB::table('finance_categories')->insert($where + ['cost_group' => $group, 'created_at' => now(), 'updated_at' => now()]);
                } else {
                    DB::table('finance_categories')->where($where)->update(['cost_group' => $group]);
                }
            }
        }
    }

    public function down(): void
    {
        Schema::table('finance_recurrences', fn (Blueprint $table) => $table->dropColumn('frequency'));
        Schema::table('finance_categories', fn (Blueprint $table) => $table->dropColumn('cost_group'));
        Schema::table('finance_entries', function (Blueprint $table) {
            $table->dropUnique(['organization_id', 'tax_month']);
            $table->dropColumn(['tax_rate', 'tax_month']);
        });
        Schema::dropIfExists('finance_settings');
    }
};
