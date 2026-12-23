<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('client_id')->nullable();
            $table->foreign(['client_id', 'organization_id'])->references(['id', 'organization_id'])->on('clients');
            $table->string('name', 160);
            $table->text('description')->nullable();
            $table->string('status', 12)->default('active');
            $table->date('start_date')->nullable();
            $table->date('due_date')->nullable();
            $table->foreignId('owner_id')->nullable()->constrained('memberships')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['id', 'organization_id']);
            $table->index(['organization_id', 'status']);
        });

        Schema::create('tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('project_id');
            $table->foreign(['project_id', 'organization_id'])->references(['id', 'organization_id'])->on('projects')->cascadeOnDelete();
            $table->foreignId('parent_id')->nullable()->constrained('tasks')->cascadeOnDelete();
            $table->string('title', 200);
            $table->text('description')->nullable();
            $table->string('status', 8)->default('todo');
            $table->string('priority', 8)->default('normal');
            $table->foreignId('assignee_id')->nullable()->constrained('memberships')->nullOnDelete();
            $table->date('due_date')->nullable();
            $table->json('checklist')->nullable();
            $table->boolean('is_delivery')->default(false);
            $table->string('recurrence', 8)->default('none');
            $table->boolean('recurrence_spawned')->default(false);
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['id', 'organization_id']);
            $table->index(['organization_id', 'status', 'due_date']);
            $table->index(['organization_id', 'assignee_id', 'status']);
        });

        Schema::create('task_dependencies', function (Blueprint $table) {
            $table->foreignId('task_id')->constrained()->cascadeOnDelete();
            $table->foreignId('depends_on_id')->constrained('tasks')->cascadeOnDelete();
            $table->primary(['task_id', 'depends_on_id']);
        });

        Schema::create('task_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('task_id');
            $table->foreign(['task_id', 'organization_id'])->references(['id', 'organization_id'])->on('tasks')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type', 8);
            $table->text('body');
            $table->timestamps();
        });

        Schema::create('task_attachments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('task_id');
            $table->foreign(['task_id', 'organization_id'])->references(['id', 'organization_id'])->on('tasks')->cascadeOnDelete();
            $table->string('original_name', 191);
            $table->string('path', 255);
            $table->unsignedInteger('size');
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('time_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('task_id');
            $table->foreign(['task_id', 'organization_id'])->references(['id', 'organization_id'])->on('tasks')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('work_date');
            $table->unsignedInteger('minutes')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->string('note', 255)->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'user_id', 'minutes']);
        });

        Schema::create('project_templates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->json('tasks');
            $table->timestamps();
            $table->unique(['organization_id', 'name']);
        });

        Schema::create('notices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 255);
            $table->string('link', 191);
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'user_id', 'read_at']);
        });

        $all = ['projects.view', 'projects.work', 'projects.manage'];
        $added = ['owner' => $all, 'admin' => $all, 'manager' => $all, 'member' => ['projects.view', 'projects.work']];

        foreach (DB::table('roles')->where('is_system', true)->get() as $role) {
            $permissions = array_values(array_unique(array_merge(json_decode($role->permissions, true), $added[$role->key] ?? [])));
            DB::table('roles')->where('id', $role->id)->update(['permissions' => json_encode($permissions)]);
        }
    }

    public function down(): void
    {
        foreach (['notices', 'project_templates', 'time_entries', 'task_attachments', 'task_events', 'task_dependencies', 'tasks', 'projects'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
