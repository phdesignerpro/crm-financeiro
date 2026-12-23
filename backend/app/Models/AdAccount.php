<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdAccount extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['client_id', 'platform', 'name', 'external_id', 'target_cpl'];

    protected function casts(): array
    {
        return ['target_cpl' => 'decimal:2', 'synced_at' => 'datetime'];
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }
}
