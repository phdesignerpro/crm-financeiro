<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PipelineStage extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['name', 'kind', 'probability', 'position'];

    protected function casts(): array
    {
        return ['probability' => 'integer', 'position' => 'integer'];
    }

    public function leads(): HasMany
    {
        return $this->hasMany(Lead::class, 'stage_id');
    }
}
