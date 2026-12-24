<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class FinanceSetting extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['tax_rate', 'tax_due_day', 'tax_basis', 'opening_balance', 'opening_date'];

    protected $attributes = ['tax_rate' => 6, 'tax_due_day' => 20, 'tax_basis' => 'invoice'];

    protected function casts(): array
    {
        return ['tax_rate' => 'float', 'tax_due_day' => 'integer', 'opening_balance' => 'decimal:2', 'opening_date' => 'date:Y-m-d'];
    }

    public static function current(): self
    {
        return self::first() ?? new self;
    }
}
