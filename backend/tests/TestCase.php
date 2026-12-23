<?php

namespace Tests;

use App\Models\Membership;
use App\Models\Organization;
use App\Models\Role;
use App\Models\User;
use App\Services\OrganizationProvisioner;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function agency(string $name = 'Agência A'): array
    {
        $owner = User::factory()->create();
        $organization = app(OrganizationProvisioner::class)->create($name, $owner);

        return [$organization, $owner];
    }

    protected function member(Organization $organization, string $roleKey, array $membership = []): array
    {
        $user = User::factory()->create(['name' => "Usuário {$roleKey}"]);
        $user->forceFill(['current_organization_id' => $organization->id])->save();

        $record = new Membership(['user_id' => $user->id, 'role_id' => $this->role($organization, $roleKey)->id] + $membership);
        $record->organization_id = $organization->id;
        $record->save();

        return [$user, $record];
    }

    protected function role(Organization $organization, string $key): Role
    {
        return Role::withoutGlobalScope('organization')
            ->where('organization_id', $organization->id)->where('key', $key)->firstOrFail();
    }

    protected function membershipOf(User $user): Membership
    {
        return Membership::withoutGlobalScope('organization')->where('user_id', $user->id)->firstOrFail();
    }

    /** Cada requisição real começa sem organização no contexto. */
    public function call($method, $uri, $parameters = [], $cookies = [], $files = [], $server = [], $content = null)
    {
        $this->app->forgetScopedInstances();

        return parent::call($method, $uri, $parameters, $cookies, $files, $server, $content);
    }
}
