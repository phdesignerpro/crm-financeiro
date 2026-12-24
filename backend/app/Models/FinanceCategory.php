<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class FinanceCategory extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['name', 'kind', 'cost_group'];
}
