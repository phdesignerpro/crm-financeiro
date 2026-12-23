<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Membership;
use App\Models\Role;
use App\Services\Audit;
use App\Services\MemberPolicy;
use App\Support\Permissions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class MemberController extends Controller
{
    public function index(Request $request)
    {
        Gate::authorize('users.view');

        $search = trim((string) $request->query('search'));

        return Membership::query()
            ->with(['user', 'role'])
            ->when($search !== '', fn ($query) => $query->whereHas('user', function ($user) use ($search) {
                $like = '%'.addcslashes($search, '%_\\').'%';
                $user->where('name', 'like', $like)->orWhere('email', 'like', $like);
            }))
            ->orderBy('id')
            ->paginate(20)
            ->through(fn (Membership $m) => $this->present($m));
    }

    public function update(Request $request, Membership $member, MemberPolicy $policy)
    {
        Gate::authorize('users.manage');

        $data = $request->validate([
            'role_id' => ['sometimes', 'required', 'integer'],
            'is_active' => ['sometimes', 'required', 'boolean'],
            'granted' => ['sometimes', 'array'],
            'granted.*' => [Rule::in(Permissions::all())],
            'revoked' => ['sometimes', 'array'],
            'revoked.*' => [Rule::in(Permissions::all())],
        ]);

        $member->load(['user', 'role']);
        $policy->ensureCanManage($member);

        if (isset($data['role_id'])) {
            $role = Role::findOrFail($data['role_id']); // escopo da organização atual
            $policy->ensureCanAssign($role);
            $member->setRelation('role', $role);
        }

        $policy->ensureCanGrant($data['granted'] ?? []);

        DB::transaction(function () use ($member, $data) {
            $member->fill($data)->save();
            $this->ensureActiveOwnerRemains();
        });

        Audit::record('member.updated', $member, ['usuario' => $member->user->email] + $data);

        return $this->present($member);
    }

    private function ensureActiveOwnerRemains(): void
    {
        $owners = Membership::query()
            ->where('is_active', true)
            ->whereHas('role', fn ($role) => $role->where('key', Permissions::OWNER))
            ->lockForUpdate()
            ->count();

        abort_if($owners === 0, 422, 'A organização precisa de pelo menos um proprietário ativo.');
    }

    private function present(Membership $membership): array
    {
        return [
            'id' => $membership->id,
            'name' => $membership->user->name,
            'email' => $membership->user->email,
            'role' => ['id' => $membership->role->id, 'key' => $membership->role->key, 'name' => $membership->role->name],
            'is_active' => $membership->is_active,
            'granted' => $membership->granted ?? [],
            'revoked' => $membership->revoked ?? [],
            'two_factor_enabled' => $membership->user->two_factor_confirmed_at !== null,
            'last_login_at' => $membership->user->last_login_at?->toIso8601String(),
        ];
    }
}
