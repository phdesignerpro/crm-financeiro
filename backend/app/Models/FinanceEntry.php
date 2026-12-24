<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class FinanceEntry extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = ['kind', 'description', 'category_id', 'client_id', 'competence', 'due_date', 'paid_at', 'amount', 'payment_method', 'notes', 'tax_rate'];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'competence' => 'date:Y-m-d', 'due_date' => 'date:Y-m-d', 'paid_at' => 'date:Y-m-d', 'tax_month' => 'date:Y-m-d', 'tax_rate' => 'float'];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(FinanceCategory::class);
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class)->withTrashed();
    }

    public function status(string $today): string
    {
        return match (true) {
            $this->paid_at !== null => 'paid',
            $this->due_date->toDateString() < $today => 'overdue',
            default => 'pending',
        };
    }
}
