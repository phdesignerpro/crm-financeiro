<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AiAnalysis extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['report_id', 'user_id', 'provider', 'model', 'status', 'result', 'input_tokens', 'output_tokens', 'cost', 'error', 'ad_account_id', 'period_from', 'period_to'];

    protected function casts(): array
    {
        return ['result' => 'array', 'cost' => 'float'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
