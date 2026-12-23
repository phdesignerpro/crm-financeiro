<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Invitation;
use App\Models\Membership;
use App\Models\Role;
use App\Models\User;
use App\Notifications\InvitationNotification;
use App\Services\Audit;
use App\Services\MemberPolicy;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class InvitationController extends Controller
{
    private const DAYS = 7;

    public function index()
    {
        Gate::authorize('users.view');

        return Invitation::pending()->with('role')->latest('id')->get()->map(fn (Invitation $i) => [
            'id' => $i->id,
            'email' => $i->email,
            'role' => $i->role->name,
            'expires_at' => $i->expires_at->toIso8601String(),
        ]);
    }

    public function store(Request $request, CurrentOrganization $context, MemberPolicy $policy)
    {
        Gate::authorize('users.manage');

        $data = $request->validate([
            'email' => ['required', 'string', 'email', 'max:191'],
            'role_id' => ['required', 'integer'],
        ]);
        $email = Str::lower($data['email']);

        $role = Role::findOrFail($data['role_id']);
        $policy->ensureCanAssign($role);

        if (Membership::whereHas('user', fn ($user) => $user->where('email', $email))->exists()) {
            throw ValidationException::withMessages(['email' => 'Este e-mail já faz parte da organização.']);
        }

        $token = Str::random(64);

        $invitation = DB::transaction(function () use ($email, $role, $token) {
            Invitation::where('email', $email)->whereNull('accepted_at')->delete();

            return Invitation::create([
                'email' => $email,
                'role_id' => $role->id,
                'token_hash' => hash('sha256', $token),
                'invited_by' => auth()->id(),
                'expires_at' => now()->addDays(self::DAYS),
            ]);
        });

        $url = rtrim(config('app.url'), '/').'/convite#token='.$token;
        Notification::route('mail', $email)->notify(new InvitationNotification($context->get()->name, $url, self::DAYS));

        Audit::record('invitation.created', $invitation, ['email' => $email, 'funcao' => $role->name]);

        // O link é devolvido uma única vez, para o caso de o e-mail ainda não estar configurado.
        return response()->json(['id' => $invitation->id, 'url' => $url], 201);
    }

    public function destroy(Invitation $invitation)
    {
        Gate::authorize('users.manage');

        $invitation->delete();
        Audit::record('invitation.revoked', $invitation, ['email' => $invitation->email]);

        return response()->noContent();
    }

    /** Público: descreve um convite válido. */
    public function lookup(Request $request)
    {
        $invitation = $this->findByToken($request);

        return [
            'email' => $invitation->email,
            'organization' => $invitation->organization->name,
            'has_account' => User::where('email', $invitation->email)->exists(),
            'authenticated_as' => $request->user()?->email,
        ];
    }

    /** Público: aceita o convite. Quem já tem conta precisa estar autenticado nela. */
    public function accept(Request $request, CurrentOrganization $context)
    {
        $invitation = $this->findByToken($request);
        $existing = User::where('email', $invitation->email)->first();

        if ($existing) {
            abort_unless($request->user()?->is($existing), 403, 'Entre com a conta '.$invitation->email.' para aceitar.');
            $data = [];
        } else {
            $data = $request->validate([
                'name' => ['required', 'string', 'max:120'],
                'password' => ['required', 'string', Password::default(), 'confirmed'],
            ]);
        }

        $context->set($invitation->organization);

        $user = DB::transaction(function () use ($invitation, $existing, $data) {
            // Bloqueio evita o uso duplicado do mesmo convite.
            $locked = Invitation::whereKey($invitation->id)->lockForUpdate()->first();
            abort_if(! $locked || $locked->accepted_at, 404, 'Convite inválido ou expirado.');

            $user = $existing ?? User::create(['name' => $data['name'], 'email' => $invitation->email, 'password' => $data['password']]);

            Membership::updateOrCreate(['user_id' => $user->id], ['role_id' => $invitation->role_id, 'is_active' => true]);
            $locked->forceFill(['accepted_at' => now()])->save();
            $user->forceFill(['current_organization_id' => $invitation->organization_id])->save();

            return $user;
        });

        Audit::record('invitation.accepted', $invitation, user: $user);

        if (! $existing) {
            Auth::guard('web')->login($user);
            $request->session()->regenerate();
        }

        return response()->noContent();
    }

    private function findByToken(Request $request): Invitation
    {
        $token = (string) $request->validate(['token' => ['required', 'string', 'size:64']])['token'];

        $invitation = Invitation::withoutGlobalScope('organization')
            ->pending()
            ->with('organization')
            ->where('token_hash', hash('sha256', $token))
            ->first();

        abort_unless($invitation !== null, 404, 'Convite inválido ou expirado.');

        return $invitation;
    }
}
