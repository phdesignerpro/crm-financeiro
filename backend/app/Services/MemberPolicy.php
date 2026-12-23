<?php

namespace App\Services;

use App\Models\Membership;
use App\Models\Role;
use App\Support\CurrentOrganization;
use Illuminate\Auth\Access\AuthorizationException;

/** Regras contra escalonamento de privilégios. */
class MemberPolicy
{
    public function __construct(private CurrentOrganization $context) {}

    private function actor(): Membership
    {
        return $this->context->membership();
    }

    /** Ninguém concede o que não possui. */
    public function ensureCanGrant(array $permissions): void
    {
        if (array_diff($permissions, $this->actor()->effectivePermissions()) !== []) {
            $this->deny('Você não pode conceder permissões que não possui.');
        }
    }

    public function ensureCanAssign(Role $role): void
    {
        if ($role->isOwner() && ! $this->actor()->role->isOwner()) {
            $this->deny('Somente um proprietário pode atribuir a função de proprietário.');
        }

        $this->ensureCanGrant($role->effectivePermissions());
    }

    public function ensureCanManage(Membership $target): void
    {
        if ($target->id === $this->actor()->id) {
            $this->deny('Você não pode alterar o seu próprio acesso.');
        }

        if ($target->role->isOwner() && ! $this->actor()->role->isOwner()) {
            $this->deny('Somente um proprietário pode alterar outro proprietário.');
        }

        if (array_diff($target->effectivePermissions(), $this->actor()->effectivePermissions()) !== []) {
            $this->deny('Este usuário possui permissões que você não tem.');
        }
    }

    private function deny(string $message): never
    {
        throw new AuthorizationException($message);
    }
}
