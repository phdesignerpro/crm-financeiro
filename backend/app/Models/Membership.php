<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Membership extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['user_id', 'role_id', 'is_active', 'granted', 'revoked'];

    protected $attributes = ['is_active' => true];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'granted' => 'array', 'revoked' => 'array'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function role(): BelongsTo
    {
        return $this->belongsTo(Role::class);
    }

    /** Permissões da função, mais as concedidas, menos as revogadas individualmente. */
    public function effectivePermissions(): array
    {
        $role = $this->role;

        if ($role->isOwner()) {
            return $role->effectivePermissions();
        }

        $permissions = array_diff(
            array_merge($role->effectivePermissions(), $this->granted ?? []),
            $this->revoked ?? [],
        );

        return array_values(array_intersect(Permissions::all(), $permissions));
    }

    public function allows(string $permission): bool
    {
        return in_array($permission, $this->effectivePermissions(), true);
    }
}
