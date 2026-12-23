<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Lead extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = [
        'name', 'contact_name', 'email', 'phone', 'source', 'service_id', 'estimated_value', 'billing',
        'owner_id', 'next_follow_up', 'follow_up_note', 'notes',
    ];

    protected function casts(): array
    {
        return ['estimated_value' => 'decimal:2', 'next_follow_up' => 'date:Y-m-d', 'closed_at' => 'datetime'];
    }

    public function stage(): BelongsTo
    {
        return $this->belongsTo(PipelineStage::class, 'stage_id');
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(Membership::class, 'owner_id');
    }

    public function activities(): HasMany
    {
        return $this->hasMany(LeadActivity::class);
    }

    public function proposals(): HasMany
    {
        return $this->hasMany(Proposal::class);
    }

    public function log(string $body, string $type = 'system'): LeadActivity
    {
        return $this->activities()->create(['user_id' => auth()->id(), 'type' => $type, 'body' => $body, 'occurred_at' => now()]);
    }
}
