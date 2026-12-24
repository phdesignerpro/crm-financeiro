<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FinanceRecurrence extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['description', 'category_id', 'amount', 'due_day', 'start_month', 'is_active', 'frequency'];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'due_day' => 'integer', 'start_month' => 'date:Y-m-d', 'is_active' => 'boolean'];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(FinanceCategory::class);
    }
}
