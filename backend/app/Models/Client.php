<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use App\Support\CurrentOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Client extends Model
{
    use BelongsToOrganization, SoftDeletes;

    protected $fillable = ['trade_name', 'legal_name', 'document', 'segment', 'status', 'start_date', 'renewal_date', 'notes'];

    protected $attributes = ['status' => 'onboarding'];

    protected function casts(): array
    {
        return ['start_date' => 'date:Y-m-d', 'renewal_date' => 'date:Y-m-d'];
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(ClientContact::class);
    }

    public function services(): HasMany
    {
        return $this->hasMany(ClientService::class);
    }

    public function accounts(): HasMany
    {
        return $this->hasMany(ClientAccount::class);
    }

    public function folders(): HasMany
    {
        return $this->hasMany(ClientFolder::class);
    }

    public function documents(): HasMany
    {
        return $this->hasMany(ClientDocument::class);
    }

    public function activities(): HasMany
    {
        return $this->hasMany(ClientActivity::class);
    }

    public function responsibles(): BelongsToMany
    {
        return $this->belongsToMany(Membership::class, 'client_membership')
            ->withPivotValue('organization_id', app(CurrentOrganization::class)->id());
    }

    /** Registra um evento no histórico. Não incluir valores: o histórico é visível sem permissão financeira. */
    public function log(string $body, string $type = 'system'): ClientActivity
    {
        return $this->activities()->create([
            'user_id' => auth()->id(), 'type' => $type, 'body' => $body, 'occurred_at' => now(),
        ]);
    }
}
