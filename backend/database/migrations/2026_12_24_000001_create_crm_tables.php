<?php

use App\Support\CrmOptions;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pipeline_stages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 60);
            $table->string('kind', 8)->default('open');
            $table->unsignedTinyInteger('probability')->default(0);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['id', 'organization_id']);
        });

        Schema::create('leads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('stage_id');
            $table->foreign(['stage_id', 'organization_id'])->references(['id', 'organization_id'])->on('pipeline_stages');
            $table->string('name', 160);
            $table->string('contact_name', 120)->nullable();
            $table->string('email', 191)->nullable();
            $table->string('phone', 32)->nullable();
            $table->string('source', 24);
            $table->unsignedBigInteger('service_id')->nullable();
            $table->foreign(['service_id', 'organization_id'])->references(['id', 'organization_id'])->on('services');
            $table->decimal('estimated_value', 14, 2)->default(0);
            $table->string('billing', 16)->default('monthly');
            $table->foreignId('owner_id')->nullable()->constrained('memberships')->nullOnDelete();
            $table->date('next_follow_up')->nullable();
            $table->string('follow_up_note', 255)->nullable();
            $table->text('notes')->nullable();
            $table->string('lost_reason', 255)->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->unsignedBigInteger('client_id')->nullable();
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['id', 'organization_id']);
            $table->index(['organization_id', 'stage_id']);
            $table->index(['organization_id', 'next_follow_up']);
            $table->index(['organization_id', 'created_at']);
            $table->index(['organization_id', 'closed_at']);
        });

        Schema::create('lead_activities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('lead_id');
            $table->foreign(['lead_id', 'organization_id'])->references(['id', 'organization_id'])->on('leads')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type', 16);
            $table->text('body');
            $table->timestamp('occurred_at');
            $table->timestamps();
            $table->index(['lead_id', 'occurred_at']);
        });

        Schema::create('proposals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('lead_id');
            $table->foreign(['lead_id', 'organization_id'])->references(['id', 'organization_id'])->on('leads')->cascadeOnDelete();
            $table->unsignedInteger('number');
            $table->string('title', 160);
            $table->string('status', 12)->default('draft');
            $table->date('valid_until')->nullable();
            $table->text('introduction')->nullable();
            $table->text('terms')->nullable();
            $table->json('items');
            $table->decimal('total_monthly', 14, 2)->default(0);
            $table->decimal('total_one_time', 14, 2)->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['organization_id', 'number']);
        });

        // Etapas iniciais para as organizações que já existem.
        foreach (DB::table('organizations')->pluck('id') as $organizationId) {
            foreach (CrmOptions::DEFAULT_STAGES as $position => [$name, $kind, $probability]) {
                DB::table('pipeline_stages')->insert([
                    'organization_id' => $organizationId, 'name' => $name, 'kind' => $kind,
                    'probability' => $probability, 'position' => $position,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        }

        $added = ['owner' => ['crm.view', 'crm.manage', 'crm.settings'], 'admin' => ['crm.view', 'crm.manage', 'crm.settings'], 'manager' => ['crm.view', 'crm.manage', 'crm.settings']];

        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), $added[$role->key] ?? [])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['proposals', 'lead_activities', 'leads', 'pipeline_stages'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
