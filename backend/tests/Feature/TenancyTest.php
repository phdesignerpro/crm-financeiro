<?php

namespace Tests\Feature;

use App\Models\Membership;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use RuntimeException;
use Tests\TestCase;

class TenancyTest extends TestCase
{
    use RefreshDatabase;

    public function test_consulta_sem_organizacao_no_contexto_falha_fechada(): void
    {
        $this->agency();
        $this->expectException(RuntimeException::class);

        Membership::count();
    }

    public function test_listagens_so_trazem_dados_da_propria_organizacao(): void
    {
        [, $ownerA] = $this->agency('Agência A');
        [$orgB, $ownerB] = $this->agency('Agência B');

        $this->actingAs($ownerA)->getJson('/api/members')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonMissing(['email' => $ownerB->email]);
        $this->getJson('/api/members?search=')->assertJsonCount(1, 'data');
        $ids = $this->getJson('/api/roles')->assertJsonCount(4, 'roles')->json('roles.*.id');
        $this->assertNotContains($this->role($orgB, 'owner')->id, $ids);
    }

    public function test_nao_e_possivel_alterar_registros_de_outra_organizacao(): void
    {
        [$orgA, $ownerA] = $this->agency('Agência A');
        [$orgB, $ownerB] = $this->agency('Agência B');
        $foreignMembership = $this->membershipOf($ownerB);
        [$userA, $memberA] = $this->member($orgA, 'member');

        $this->actingAs($ownerA);
        $this->patchJson("/api/members/{$foreignMembership->id}", ['is_active' => false])->assertNotFound();
        $this->patchJson("/api/members/{$memberA->id}", ['role_id' => $this->role($orgB, 'admin')->id])->assertNotFound();
        $this->deleteJson('/api/roles/'.$this->role($orgB, 'member')->id)->assertNotFound();
        $this->postJson('/api/invitations', ['email' => 'n@exemplo.test', 'role_id' => $this->role($orgB, 'member')->id])->assertNotFound();
    }

    public function test_nao_troca_para_organizacao_sem_vinculo(): void
    {
        [$orgA, $ownerA] = $this->agency('Agência A');
        [$orgB] = $this->agency('Agência B');

        $this->actingAs($ownerA)->postJson('/api/organizations/switch', ['organization_id' => $orgB->id])->assertNotFound();

        // Mesmo que o campo seja adulterado, o vínculo manda.
        $ownerA->forceFill(['current_organization_id' => $orgB->id])->save();
        $this->getJson('/api/me')->assertOk()->assertJsonPath('organization.id', $orgA->id);
    }

    public function test_banco_impede_vinculo_com_funcao_de_outra_organizacao(): void
    {
        [$orgA] = $this->agency('Agência A');
        [$orgB] = $this->agency('Agência B');
        $this->expectException(QueryException::class);

        $membership = new Membership(['user_id' => User::factory()->create()->id, 'role_id' => $this->role($orgB, 'admin')->id]);
        $membership->organization_id = $orgA->id;
        $membership->save();
    }

    public function test_usuario_desativado_perde_o_acesso_imediatamente(): void
    {
        [$org] = $this->agency();
        [$user] = $this->member($org, 'admin');
        $this->actingAs($user)->getJson('/api/me')->assertOk();

        $this->membershipOf($user)->forceFill(['is_active' => false])->save();

        $this->getJson('/api/me')->assertForbidden()->assertJsonPath('code', 'no_organization');
    }
}
