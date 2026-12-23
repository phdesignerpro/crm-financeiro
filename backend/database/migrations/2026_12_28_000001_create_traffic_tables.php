<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ad_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id');
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->string('platform', 8);
            $table->string('name', 120);
            $table->string('external_id', 64)->nullable();
            $table->decimal('target_cpl', 12, 2)->nullable();
            $table->timestamps();
            $table->unique(['id', 'organization_id']);
            $table->unique(['client_id', 'platform', 'name']);
        });

        Schema::create('ad_campaigns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('account_id');
            $table->foreign(['account_id', 'organization_id'])->references(['id', 'organization_id'])->on('ad_accounts')->cascadeOnDelete();
            $table->string('name', 191);
            $table->timestamps();
            $table->unique(['id', 'organization_id']);
            $table->unique(['account_id', 'name']);
        });

        Schema::create('ad_metrics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('campaign_id');
            $table->foreign(['campaign_id', 'organization_id'])->references(['id', 'organization_id'])->on('ad_campaigns')->cascadeOnDelete();
            $table->date('date');
            $table->decimal('spend', 14, 2)->default(0);
            $table->unsignedBigInteger('impressions')->default(0);
            $table->unsignedBigInteger('clicks')->default(0);
            // Google Ads reporta conversões fracionadas.
            $table->decimal('leads', 12, 2)->default(0);
            $table->decimal('sales', 12, 2)->default(0);
            $table->decimal('revenue', 14, 2)->default(0);
            $table->timestamps();
            $table->unique(['campaign_id', 'date']);
            $table->index(['organization_id', 'date']);
        });

        Schema::create('ad_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('account_id');
            $table->foreign(['account_id', 'organization_id'])->references(['id', 'organization_id'])->on('ad_accounts')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->date('date');
            $table->text('body');
            $table->timestamps();
        });

        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), ['traffic.view', 'traffic.manage'])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['ad_notes', 'ad_metrics', 'ad_campaigns', 'ad_accounts'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
