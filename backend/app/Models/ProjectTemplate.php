<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class ProjectTemplate extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['name', 'tasks'];

    protected function casts(): array
    {
        return ['tasks' => 'array'];
    }
}
