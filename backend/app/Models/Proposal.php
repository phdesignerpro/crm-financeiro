<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Proposal extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['title', 'valid_until', 'introduction', 'terms', 'items'];

    protected $attributes = ['status' => 'draft'];

    protected function casts(): array
    {
        return ['items' => 'array', 'valid_until' => 'date:Y-m-d', 'total_monthly' => 'decimal:2', 'total_one_time' => 'decimal:2'];
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function code(): string
    {
        return sprintf('P-%04d', $this->number);
    }

    /** Totais calculados no servidor, em centavos inteiros, sem erro de ponto flutuante. */
    public function recalculate(): void
    {
        $totals = ['monthly' => 0, 'one_time' => 0];

        foreach ($this->items as $item) {
            $totals[$item['billing']] += (int) round($item['unit_price'] * 100) * (int) $item['quantity'];
        }

        $this->total_monthly = number_format($totals['monthly'] / 100, 2, '.', '');
        $this->total_one_time = number_format($totals['one_time'] / 100, 2, '.', '');
    }
}
