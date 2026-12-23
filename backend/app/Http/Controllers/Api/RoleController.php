<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Invitation;
use App\Models\Role;
use App\Services\Audit;
use App\Services\MemberPolicy;
use App\Support\CurrentOrganization;
use App\Support\Permissions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class RoleController extends Controller
{
    public function index()
    {
        // Quem gerencia usuários precisa listar as funções para atribuí-las.
        abort_unless(Gate::any(['roles.view', 'users.manage']), 403);

        return [
            'roles' => Role::withCount('memberships')->orderBy('id')->get()->map(fn (Role $role) => $this->present($role)),
            'catalog' => collect(Permissions::CATALOG)
                ->map(fn (array $item, string $key) => ['key' => $key, 'group' => $item[0], 'label' => $item[1]])
                ->values(),
        ];
    }

    public function store(Request $request, MemberPolicy $policy)
    {
        Gate::authorize('roles.manage');

        $data = $this->validated($request);
        $policy->ensureCanGrant($data['permissions']);

        $role = Role::create($data + ['key' => Str::slug($data['name']).'-'.Str::lower(Str::random(6))]);
        Audit::record('role.created', $role, $data);

        return response()->json($this->present($role->loadCount('memberships')), 201);
    }

    public function update(Request $request, Role $role, MemberPolicy $policy)
    {
        Gate::authorize('roles.manage');
        abort_if($role->is_system, 422, 'Funções padrão não podem ser alteradas.');

        $data = $this->validated($request, $role);
        // Precisa possuir tanto o que a função já tinha quanto o que passará a ter.
        $policy->ensureCanGrant(array_merge($role->effectivePermissions(), $data['permissions']));

        $role->update($data);
        Audit::record('role.updated', $role, $data);

        return $this->present($role->loadCount('memberships'));
    }

    public function destroy(Role $role, MemberPolicy $policy)
    {
        Gate::authorize('roles.manage');
        abort_if($role->is_system, 422, 'Funções padrão não podem ser excluídas.');
        abort_if($role->memberships()->exists(), 422, 'Há usuários com esta função. Mude a função deles antes de excluir.');
        abort_if(Invitation::pending()->where('role_id', $role->id)->exists(), 422, 'Há convites pendentes com esta função.');
        $policy->ensureCanGrant($role->effectivePermissions());

        $role->delete();
        Audit::record('role.deleted', $role, ['name' => $role->name]);

        return response()->noContent();
    }

    private function validated(Request $request, ?Role $role = null): array
    {
        return $request->validate([
            'name' => [
                'required', 'string', 'max:80',
                Rule::unique('roles', 'name')
                    ->where('organization_id', app(CurrentOrganization::class)->id())
                    ->ignore($role?->id),
            ],
            'permissions' => ['present', 'array'],
            'permissions.*' => ['distinct', Rule::in(Permissions::all())],
        ]);
    }

    private function present(Role $role): array
    {
        return [
            'id' => $role->id,
            'name' => $role->name,
            'is_system' => (bool) $role->is_system,
            'is_owner' => $role->isOwner(),
            'permissions' => $role->effectivePermissions(),
            'members_count' => $role->memberships_count ?? 0,
        ];
    }
}
