<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PermissionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_colaborador_nao_acessa_areas_administrativas(): void
    {
        [$org] = $this->agency();
        [$user] = $this->member($org, 'member');
        $this->actingAs($user);

        $this->getJson('/api/organization')->assertOk();
        foreach (['/api/members', '/api/invitations', '/api/roles', '/api/audit-logs'] as $uri) {
            $this->getJson($uri)->assertForbidden();
        }
        $this->patchJson('/api/organization', ['name' => 'X', 'primary_color' => '#000000', 'timezone' => 'UTC'])->assertForbidden();
        $this->postJson('/api/invitations', ['email' => 'n@exemplo.test', 'role_id' => $this->role($org, 'member')->id])->assertForbidden();
        $this->postJson('/api/roles', ['name' => 'Nova', 'permissions' => []])->assertForbidden();
    }

    public function test_permissoes_individuais_concedem_e_revogam(): void
    {
        [$org, $owner] = $this->agency();
        [$user, $membership] = $this->member($org, 'member');

        $this->actingAs($owner)->patchJson("/api/members/{$membership->id}", [
            'granted' => ['audit.view'], 'revoked' => ['organization.view'],
        ])->assertOk();

        $this->actingAs($user->fresh());
        $this->getJson('/api/audit-logs')->assertOk();
        $this->getJson('/api/organization')->assertForbidden();
    }

    public function test_administrador_nao_vira_nem_altera_proprietario(): void
    {
        [$org, $owner] = $this->agency();
        [$admin, $adminMembership] = $this->member($org, 'admin');
        [, $other] = $this->member($org, 'member');
        $ownerRole = $this->role($org, 'owner')->id;
        $this->actingAs($admin);

        $this->patchJson("/api/members/{$other->id}", ['role_id' => $ownerRole])->assertForbidden();
        $this->patchJson('/api/members/'.$this->membershipOf($owner)->id, ['is_active' => false])->assertForbidden();
        $this->patchJson("/api/members/{$adminMembership->id}", ['role_id' => $ownerRole])->assertForbidden();
        $this->postJson('/api/invitations', ['email' => 'n@exemplo.test', 'role_id' => $ownerRole])->assertForbidden();
    }

    public function test_ninguem_concede_permissao_que_nao_possui(): void
    {
        [$org, $owner] = $this->agency();
        [$manager, $managerMembership] = $this->member($org, 'manager');
        [, $target] = $this->member($org, 'member');

        // Gestor recebe o direito de administrar usuários e funções, mas não auditoria.
        $this->actingAs($owner)->patchJson("/api/members/{$managerMembership->id}", ['granted' => ['users.manage', 'roles.manage']])->assertOk();

        $this->actingAs($manager->fresh());
        $this->patchJson("/api/members/{$target->id}", ['granted' => ['audit.view']])->assertForbidden();
        $this->patchJson("/api/members/{$target->id}", ['role_id' => $this->role($org, 'admin')->id])->assertForbidden();
        $this->postJson('/api/roles', ['name' => 'Espiã', 'permissions' => ['audit.view']])->assertForbidden();
        $this->postJson('/api/roles', ['name' => 'Apoio', 'permissions' => ['users.view']])->assertCreated();
    }

    public function test_funcoes_padrao_sao_imutaveis_e_funcoes_em_uso_nao_sao_excluidas(): void
    {
        [$org, $owner] = $this->agency();
        $this->actingAs($owner);

        $this->patchJson('/api/roles/'.$this->role($org, 'admin')->id, ['name' => 'X', 'permissions' => []])->assertStatus(422);
        $this->deleteJson('/api/roles/'.$this->role($org, 'member')->id)->assertStatus(422);

        $id = $this->postJson('/api/roles', ['name' => 'Designer', 'permissions' => ['users.view']])->assertCreated()->json('id');
        $this->patchJson("/api/roles/{$id}", ['name' => 'Design', 'permissions' => []])->assertOk()->assertJsonPath('name', 'Design');
        $this->deleteJson("/api/roles/{$id}")->assertNoContent();
    }
}
