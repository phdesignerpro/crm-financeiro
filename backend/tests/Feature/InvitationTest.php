<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\InvitationNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Tests\TestCase;

class InvitationTest extends TestCase
{
    use RefreshDatabase;

    private function invite(User $by, int $roleId, string $email): string
    {
        $url = $this->actingAs($by)->postJson('/api/invitations', ['email' => $email, 'role_id' => $roleId])
            ->assertCreated()->json('url');
        $this->app['auth']->forgetGuards();

        return Str::after($url, '#token=');
    }

    public function test_novo_usuario_aceita_convite_uma_unica_vez(): void
    {
        Notification::fake();
        [$org, $owner] = $this->agency();
        $token = $this->invite($owner, $this->role($org, 'member')->id, 'Novo@Exemplo.test');
        Notification::assertSentOnDemand(InvitationNotification::class);
        $this->assertDatabaseMissing('invitations', ['token_hash' => $token]);

        $this->postJson('/api/invitations/lookup', ['token' => $token])->assertOk()
            ->assertJson(['email' => 'novo@exemplo.test', 'has_account' => false]);

        $payload = ['token' => $token, 'name' => 'Nova Pessoa', 'password' => 'SenhaForte2026', 'password_confirmation' => 'SenhaForte2026'];
        $this->postJson('/api/invitations/accept', $payload)->assertNoContent();

        $this->getJson('/api/me')->assertOk()->assertJsonPath('organization.id', $org->id)->assertJsonPath('role.key', 'member');
        $this->postJson('/api/invitations/accept', $payload)->assertNotFound();
    }

    public function test_conta_existente_precisa_estar_autenticada_e_senha_nao_muda(): void
    {
        [$orgA, $ownerA] = $this->agency('Agência A');
        [, $ownerB] = $this->agency('Agência B');
        $token = $this->invite($ownerA, $this->role($orgA, 'member')->id, $ownerB->email);

        $this->postJson('/api/invitations/accept', [
            'token' => $token, 'name' => 'Invasor', 'password' => 'SenhaDoInvasor1', 'password_confirmation' => 'SenhaDoInvasor1',
        ])->assertForbidden();

        $this->actingAs($ownerB)->postJson('/api/invitations/accept', ['token' => $token])->assertNoContent();
        $this->actingAs($ownerB->fresh())->getJson('/api/me')->assertJsonCount(2, 'organizations')->assertJsonPath('organization.id', $orgA->id);
        $this->assertTrue(password_verify('SenhaDeTeste123', $ownerB->fresh()->password));
    }

    public function test_convite_expirado_ou_inexistente_e_recusado(): void
    {
        [$org, $owner] = $this->agency();
        $token = $this->invite($owner, $this->role($org, 'member')->id, 'novo@exemplo.test');

        $this->travel(8)->days();

        $this->postJson('/api/invitations/lookup', ['token' => $token])->assertNotFound();
        $this->postJson('/api/invitations/lookup', ['token' => Str::random(64)])->assertNotFound();
    }
}
