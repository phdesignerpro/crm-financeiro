<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Site extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['client_id', 'assignee_id', 'name', 'url', 'type', 'platform', 'hosting', 'access_location', 'notes', 'monitor'];

    protected $attributes = ['failures' => 0];

    protected function casts(): array
    {
        return ['monitor' => 'boolean', 'checked_at' => 'datetime', 'down_since' => 'datetime', 'ssl_expires_on' => 'date:Y-m-d'];
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class)->withTrashed();
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(Membership::class, 'assignee_id');
    }

    public function renewals(): HasMany
    {
        return $this->hasMany(SiteRenewal::class)->orderBy('due_date');
    }
}
