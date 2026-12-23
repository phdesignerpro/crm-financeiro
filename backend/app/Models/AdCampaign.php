<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdCampaign extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['account_id', 'name', 'external_id'];

    public function account(): BelongsTo
    {
        return $this->belongsTo(AdAccount::class, 'account_id');
    }
}
