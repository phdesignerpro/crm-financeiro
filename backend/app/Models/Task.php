<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Task extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = ['parent_id', 'title', 'description', 'priority', 'assignee_id', 'due_date', 'checklist', 'is_delivery', 'recurrence'];

    protected $attributes = ['status' => 'todo', 'priority' => 'normal', 'recurrence' => 'none', 'is_delivery' => false];

    protected function casts(): array
    {
        return ['due_date' => 'date:Y-m-d', 'checklist' => 'array', 'is_delivery' => 'boolean', 'recurrence_spawned' => 'boolean', 'completed_at' => 'datetime'];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(Membership::class, 'assignee_id');
    }

    public function subtasks(): HasMany
    {
        return $this->hasMany(Task::class, 'parent_id');
    }

    public function dependencies(): BelongsToMany
    {
        return $this->belongsToMany(Task::class, 'task_dependencies', 'task_id', 'depends_on_id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(TaskEvent::class);
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(TaskAttachment::class);
    }

    public function timeEntries(): HasMany
    {
        return $this->hasMany(TimeEntry::class);
    }

    public function log(string $body, string $type = 'system'): TaskEvent
    {
        return $this->events()->create(['user_id' => auth()->id(), 'type' => $type, 'body' => $body]);
    }
}
