<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SiteRenewal extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['site_id', 'kind', 'description', 'due_date', 'period_months'];

    protected function casts(): array
    {
        return ['due_date' => 'date:Y-m-d'];
    }

    public function site(): BelongsTo
    {
        return $this->belongsTo(Site::class);
    }
}
