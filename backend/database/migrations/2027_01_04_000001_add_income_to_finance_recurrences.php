<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('finance_recurrences', function (Blueprint $table) {
            $table->string('kind', 10)->default('expense');
            $table->foreignId('client_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('tax_rate', 5, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('finance_recurrences', function (Blueprint $table) {
            $table->dropConstrainedForeignId('client_id');
            $table->dropColumn(['kind', 'tax_rate']);
        });
    }
};
