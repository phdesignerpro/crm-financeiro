<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('memberships', fn (Blueprint $table) => $table->unique(['id', 'organization_id']));

        Schema::create('services', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('type', 32);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['organization_id', 'name']);
            $table->unique(['id', 'organization_id']);
        });

        Schema::create('clients', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('trade_name', 160);
            $table->string('legal_name', 160)->nullable();
            $table->string('document', 14)->nullable();
            $table->string('segment', 120)->nullable();
            $table->string('status', 20)->default('onboarding');
            $table->date('start_date')->nullable();
            $table->date('renewal_date')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['id', 'organization_id']);
            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'trade_name']);
            $table->index(['organization_id', 'document']);
            $table->index(['organization_id', 'renewal_date']);
        });

        // Tabelas filhas: a chave composta garante, no banco, que o cliente é da mesma organização.
        $child = function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id');
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients')->cascadeOnDelete();
        };

        Schema::create('client_contacts', function (Blueprint $table) use ($child) {
            $child($table);
            $table->string('name', 120);
            $table->string('role', 80)->nullable();
            $table->string('email', 191)->nullable();
            $table->string('phone', 32)->nullable();
            $table->boolean('is_primary')->default(false);
            $table->timestamps();
        });

        Schema::create('client_services', function (Blueprint $table) use ($child) {
            $child($table);
            $table->unsignedBigInteger('service_id');
            $table->foreign(['service_id', 'organization_id'])->references(['id', 'organization_id'])->on('services');
            $table->decimal('amount', 14, 2)->default(0);
            $table->string('billing', 16);
            $table->string('status', 16)->default('active');
            $table->date('start_date');
            $table->date('end_date')->nullable();
            $table->string('description', 255)->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'billing', 'status']);
        });

        Schema::create('client_accounts', function (Blueprint $table) use ($child) {
            $child($table);
            $table->string('platform', 32);
            $table->string('name', 120);
            $table->string('identifier', 120)->nullable();
            $table->string('url', 255)->nullable();
            $table->timestamps();
        });

        Schema::create('client_documents', function (Blueprint $table) use ($child) {
            $child($table);
            $table->string('category', 16);
            $table->string('title', 160);
            $table->string('original_name', 191);
            $table->string('path', 255);
            $table->string('mime', 100);
            $table->unsignedInteger('size');
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('client_activities', function (Blueprint $table) use ($child) {
            $child($table);
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type', 16);
            $table->text('body');
            $table->timestamp('occurred_at');
            $table->timestamps();
            $table->index(['organization_id', 'occurred_at']);
            $table->index(['client_id', 'occurred_at']);
        });

        Schema::create('client_membership', function (Blueprint $table) use ($child) {
            $child($table);
            $table->unsignedBigInteger('membership_id');
            $table->foreign(['membership_id', 'organization_id'])->references(['id', 'organization_id'])->on('memberships')->cascadeOnDelete();
            $table->unique(['client_id', 'membership_id']);
        });
    }

    public function down(): void
    {
        foreach (['client_membership', 'client_activities', 'client_documents', 'client_accounts', 'client_services', 'client_contacts', 'clients', 'services'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::table('memberships', fn (Blueprint $table) => $table->dropUnique(['id', 'organization_id']));
    }
};
