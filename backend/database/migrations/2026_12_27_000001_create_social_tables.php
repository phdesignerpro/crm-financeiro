<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $owned = function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id');
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
        };

        Schema::create('social_posts', function (Blueprint $table) use ($owned) {
            $owned($table);
            $table->string('title', 160);
            $table->text('caption')->nullable();
            $table->json('platforms');
            $table->string('format', 12);
            $table->dateTime('scheduled_at')->nullable();
            $table->string('status', 12)->default('draft');
            $table->string('media_url', 500)->nullable();
            $table->string('published_url', 500)->nullable();
            $table->timestamp('published_at')->nullable();
            $table->foreignId('assignee_id')->nullable()->constrained('memberships')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->string('approved_by', 120)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['id', 'organization_id']);
            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'scheduled_at']);
        });

        Schema::create('social_assets', function (Blueprint $table) use ($owned) {
            $owned($table);
            $table->string('name', 191);
            $table->string('path', 255);
            $table->string('mime', 100);
            $table->unsignedInteger('size');
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('social_post_assets', function (Blueprint $table) {
            $table->foreignId('post_id')->constrained('social_posts')->cascadeOnDelete();
            $table->foreignId('asset_id')->constrained('social_assets')->cascadeOnDelete();
            $table->unsignedSmallInteger('position')->default(0);
            $table->primary(['post_id', 'asset_id']);
        });

        Schema::create('social_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('post_id');
            $table->foreign(['post_id', 'organization_id'])->references(['id', 'organization_id'])->on('social_posts')->cascadeOnDelete();
            $table->string('author', 120)->nullable();
            $table->string('type', 8);
            $table->text('body');
            $table->timestamps();
        });

        Schema::create('social_approval_links', function (Blueprint $table) use ($owned) {
            $owned($table);
            $table->char('token_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('revoked_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), ['social.view', 'social.manage'])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['social_approval_links', 'social_events', 'social_post_assets', 'social_assets', 'social_posts'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
