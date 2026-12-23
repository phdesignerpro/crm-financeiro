<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Role extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['key', 'name', 'permissions'];

    protected function casts(): array
    {
        return ['permissions' => 'array', 'is_system' => 'boolean'];
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(Membership::class);
    }

    public function isOwner(): bool
    {
        return $this->key === Permissions::OWNER;
    }

    /** O proprietário sempre tem tudo, inclusive permissões criadas em versões futuras. */
    public function effectivePermissions(): array
    {
        return $this->isOwner()
            ? Permissions::all()
            : array_values(array_intersect(Permissions::all(), $this->permissions));
    }
}
