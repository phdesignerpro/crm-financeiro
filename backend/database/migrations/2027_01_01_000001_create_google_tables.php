<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('google_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('client_id', 191);
            $table->text('client_secret');
            // Vazio até a pessoa autorizar no Google.
            $table->text('refresh_token')->nullable();
            // Horas entre sincronizações automáticas; 0 = somente manual.
            $table->unsignedSmallInteger('sync_every')->default(24);
            $table->timestamps();
        });

        // Conta administradora (MCC) pela qual a conta de anúncios é acessada.
        Schema::table('ad_accounts', fn (Blueprint $table) => $table->string('login_id', 20)->nullable());
    }

    public function down(): void
    {
        Schema::table('ad_accounts', fn (Blueprint $table) => $table->dropColumn('login_id'));
        Schema::dropIfExists('google_settings');
    }
};
