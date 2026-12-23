<?php

namespace App\Models\Concerns;

use App\Models\Organization;
use App\Support\CurrentOrganization;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Isolamento entre organizações. Falha fechado: consultar sem uma organização
 * ativa lança exceção. Consultas entre organizações precisam ser explícitas
 * (`withoutGlobalScope('organization')`).
 */
trait BelongsToOrganization
{
    public static function bootBelongsToOrganization(): void
    {
        static::addGlobalScope('organization', function (Builder $query) {
            $query->where($query->getModel()->qualifyColumn('organization_id'), app(CurrentOrganization::class)->id());
        });

        static::creating(function (Model $model) {
            $model->organization_id ??= app(CurrentOrganization::class)->id();
        });
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }
}
