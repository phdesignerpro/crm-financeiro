<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class AdMetric extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['campaign_id', 'date', 'spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue'];
}
