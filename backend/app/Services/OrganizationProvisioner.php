<?php

namespace App\Services;

use App\Models\FinanceCategory;
use App\Models\Organization;
use App\Models\PipelineStage;
use App\Models\Role;
use App\Models\User;
use App\Support\CrmOptions;
use App\Support\FinanceOptions;
use App\Support\Permissions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class OrganizationProvisioner
{
    /** Cria a organização, as funções padrão e o vínculo do proprietário. */
    public function create(string $name, User $owner): Organization
    {
        return DB::transaction(function () use ($name, $owner) {
            $base = Str::slug($name) ?: 'organizacao';
            $slug = $base;

            for ($i = 2; Organization::where('slug', $slug)->exists(); $i++) {
                $slug = "{$base}-{$i}";
            }

            $organization = Organization::create(['name' => $name, 'slug' => $slug]);
            $ownerRole = null;

            foreach (Permissions::defaultRoles() as $key => $role) {
                $created = $organization->hasMany(Role::class)->make([
                    'key' => $key,
                    'name' => $role['name'],
                    'permissions' => $role['permissions'],
                ]);
                $created->is_system = true;
                $created->save();
                $ownerRole = $key === Permissions::OWNER ? $created : $ownerRole;
            }

            foreach (CrmOptions::DEFAULT_STAGES as $position => [$stageName, $kind, $probability]) {
                $organization->hasMany(PipelineStage::class)->make([
                    'name' => $stageName, 'kind' => $kind, 'probability' => $probability, 'position' => $position,
                ])->save();
            }

            foreach (FinanceOptions::DEFAULT_CATEGORIES as [$kind, $categoryName, $group]) {
                $organization->hasMany(FinanceCategory::class)->make(['kind' => $kind, 'name' => $categoryName, 'cost_group' => $group])->save();
            }

            $organization->memberships()->make(['user_id' => $owner->id, 'role_id' => $ownerRole->id])->save();
            $owner->forceFill(['current_organization_id' => $organization->id])->save();

            return $organization;
        });
    }
}
