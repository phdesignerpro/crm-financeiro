<?php

namespace App\Http\Middleware;

use App\Models\Membership;
use App\Support\CurrentOrganization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Define a organização ativa a partir do vínculo do usuário, nunca de dados enviados pelo cliente. */
class ResolveOrganization
{
    public function __construct(private CurrentOrganization $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        $memberships = Membership::withoutGlobalScope('organization')
            ->with('organization')
            ->where('user_id', $user->id)
            ->where('is_active', true)
            ->orderBy('id')
            ->get();

        $membership = $memberships->firstWhere('organization_id', $user->current_organization_id)
            ?? $memberships->first();

        if (! $membership) {
            return response()->json([
                'message' => 'Seu acesso não está ativo em nenhuma organização.',
                'code' => 'no_organization',
            ], 403);
        }

        $this->context->set($membership->organization, $membership);
        // Só depois de definido o contexto a função (com escopo de organização) pode ser carregada.
        $membership->load('role');

        if ($user->current_organization_id !== $membership->organization_id) {
            $user->forceFill(['current_organization_id' => $membership->organization_id])->save();
        }

        return $next($request);
    }
}
