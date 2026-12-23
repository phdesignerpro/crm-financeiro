<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('meta_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->unique()->constrained()->cascadeOnDelete();
            $table->text('token');
            $table->text('app_secret')->nullable();
            $table->string('token_hint', 8);
            $table->string('account_name', 191)->nullable();
            // Horas entre sincronizações automáticas; 0 = somente manual.
            $table->unsignedSmallInteger('sync_every')->default(24);
            $table->timestamps();
        });

        Schema::create('social_channels', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id')->unique();
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->string('page_id', 32);
            $table->string('page_name', 191);
            $table->text('page_token');
            $table->string('ig_user_id', 32)->nullable();
            $table->string('ig_username', 64)->nullable();
            $table->timestamps();
        });

        Schema::create('social_publications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('post_id')->constrained('social_posts')->cascadeOnDelete();
            $table->string('platform', 10);
            $table->string('status', 10)->default('pending');
            $table->string('container_id', 64)->nullable();
            $table->string('external_id', 128)->nullable();
            $table->string('permalink', 500)->nullable();
            $table->string('error', 300)->nullable();
            $table->timestamps();
            // Uma publicação por rede: é o que impede postar duas vezes.
            $table->unique(['post_id', 'platform']);
            $table->index(['status', 'updated_at']);
        });

        Schema::table('social_posts', fn (Blueprint $table) => $table->boolean('auto_publish')->default(false));
        Schema::table('ad_accounts', function (Blueprint $table) {
            $table->string('lead_event', 10)->default('form');
            $table->timestamp('synced_at')->nullable();
            $table->string('sync_error', 300)->nullable();
        });
        Schema::table('ad_campaigns', function (Blueprint $table) {
            $table->string('external_id', 32)->nullable();
            $table->index(['account_id', 'external_id']);
        });

        foreach (DB::table('roles')->where('is_system', true)->whereIn('key', ['owner', 'admin'])->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), ['integrations.manage'])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        Schema::table('ad_campaigns', function (Blueprint $table) {
            $table->dropIndex(['account_id', 'external_id']);
            $table->dropColumn('external_id');
        });
        Schema::table('ad_accounts', fn (Blueprint $table) => $table->dropColumn(['lead_event', 'synced_at', 'sync_error']));
        Schema::table('social_posts', fn (Blueprint $table) => $table->dropColumn('auto_publish'));
        foreach (['social_publications', 'social_channels', 'meta_settings'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
