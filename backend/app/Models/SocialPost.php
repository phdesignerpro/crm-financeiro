<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SocialPost extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = ['client_id', 'title', 'caption', 'platforms', 'format', 'scheduled_at', 'media_url', 'assignee_id'];

    protected $attributes = ['status' => 'draft'];

    protected function casts(): array
    {
        return ['platforms' => 'array', 'scheduled_at' => 'datetime', 'published_at' => 'datetime', 'approved_at' => 'datetime', 'auto_publish' => 'boolean'];
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class)->withTrashed();
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(Membership::class, 'assignee_id');
    }

    public function assets(): BelongsToMany
    {
        return $this->belongsToMany(SocialAsset::class, 'social_post_assets', 'post_id', 'asset_id')->withPivot('position')->orderByPivot('position');
    }

    public function events(): HasMany
    {
        return $this->hasMany(SocialEvent::class, 'post_id');
    }

    public function publications(): HasMany
    {
        return $this->hasMany(SocialPublication::class, 'post_id');
    }

    public function log(string $body, string $type = 'system', ?string $author = null): SocialEvent
    {
        return $this->events()->create(['author' => $author ?? auth()->user()?->name, 'type' => $type, 'body' => $body]);
    }
}
