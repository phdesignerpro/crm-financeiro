<?php

namespace App\Support;

use App\Models\Membership;
use App\Models\Organization;
use RuntimeException;

/** Contexto da organização ativa na requisição atual. */
class CurrentOrganization
{
    private ?Organization $organization = null;

    private ?Membership $membership = null;

    public function set(Organization $organization, ?Membership $membership = null): void
    {
        $this->organization = $organization;
        $this->membership = $membership;
    }

    public function has(): bool
    {
        return $this->organization !== null;
    }

    public function get(): Organization
    {
        return $this->organization ?? throw new RuntimeException('Nenhuma organização ativa no contexto.');
    }

    public function id(): int
    {
        return $this->get()->id;
    }

    public function membership(): Membership
    {
        return $this->membership ?? throw new RuntimeException('Nenhum vínculo ativo no contexto.');
    }
}
