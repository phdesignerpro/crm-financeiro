<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_analyses', function (Blueprint $table) {
            $table->unsignedBigInteger('ad_account_id')->nullable()->index();
            $table->date('period_from')->nullable();
            $table->date('period_to')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('ai_analyses', function (Blueprint $table) {
            $table->dropIndex(['ad_account_id']);
            $table->dropColumn(['ad_account_id', 'period_from', 'period_to']);
        });
    }
};
