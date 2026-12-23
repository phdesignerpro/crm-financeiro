<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Membership;
use App\Services\Audit;
use App\Services\Sessions;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AccountController extends Controller
{
    public function me(Request $request, CurrentOrganization $context)
    {
        $user = $request->user();
        $membership = $context->membership();

        return [
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'two_factor_enabled' => $user->two_factor_confirmed_at !== null,
            ],
            'organization' => $context->get()->toPublicArray(),
            'role' => ['key' => $membership->role->key, 'name' => $membership->role->name],
            'permissions' => $membership->effectivePermissions(),
            'organizations' => Membership::withoutGlobalScope('organization')
                ->with('organization')
                ->where('user_id', $user->id)
                ->where('is_active', true)
                ->get()
                ->map(fn (Membership $m) => ['id' => $m->organization_id, 'name' => $m->organization->name])
                ->values(),
        ];
    }

    public function switchOrganization(Request $request)
    {
        $data = $request->validate(['organization_id' => ['required', 'integer']]);

        // Só é possível trocar para organizações em que há vínculo ativo.
        Membership::withoutGlobalScope('organization')
            ->where('user_id', $request->user()->id)
            ->where('organization_id', $data['organization_id'])
            ->where('is_active', true)
            ->firstOrFail();

        $request->user()->forceFill(['current_organization_id' => $data['organization_id']])->save();

        return response()->noContent();
    }

    public function sessions(Request $request)
    {
        $current = $request->session()->getId();

        return DB::table('sessions')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('last_activity')
            ->limit(50)
            ->get()
            ->map(fn ($session) => [
                'id' => Sessions::publicId($session->id),
                'ip_address' => $session->ip_address,
                'user_agent' => $session->user_agent,
                'last_activity' => date(DATE_ATOM, $session->last_activity),
                'current' => $session->id === $current,
            ]);
    }

    public function destroyOtherSessions(Request $request)
    {
        Sessions::revokeOthers($request->user());
        Audit::record('auth.sessions_revoked');

        return response()->noContent();
    }

    public function destroySession(Request $request, string $publicId)
    {
        $session = DB::table('sessions')
            ->where('user_id', $request->user()->id)
            ->pluck('id')
            ->first(fn (string $id) => hash_equals(Sessions::publicId($id), $publicId));

        abort_if($session === null, 404);
        abort_if($session === $request->session()->getId(), 422, 'Para encerrar esta sessão, use "Sair".');

        DB::table('sessions')->where('id', $session)->delete();
        Audit::record('auth.sessions_revoked');

        return response()->noContent();
    }
}
