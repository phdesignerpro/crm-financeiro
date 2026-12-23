<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\ResetPasswordNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_com_credenciais_validas_e_registrado_na_auditoria(): void
    {
        [$org, $owner] = $this->agency();

        $this->postJson('/api/auth/login', ['email' => $owner->email, 'password' => 'SenhaDeTeste123'])->assertOk();

        $this->assertAuthenticatedAs($owner);
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.login', 'user_id' => $owner->id, 'organization_id' => $org->id]);
    }

    public function test_senha_errada_e_recusada_sem_gravar_a_senha(): void
    {
        [, $owner] = $this->agency();

        $this->postJson('/api/auth/login', ['email' => $owner->email, 'password' => 'errada-123'])
            ->assertStatus(422)->assertJsonValidationErrors('email');

        $this->assertGuest();
        $this->assertDatabaseHas('audit_logs', ['action' => 'auth.failed']);
        $this->assertStringNotContainsString('errada-123', DB::table('audit_logs')->get()->toJson());
    }

    public function test_login_bloqueia_apos_cinco_tentativas(): void
    {
        [, $owner] = $this->agency();

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/login', ['email' => $owner->email, 'password' => 'errada'])->assertStatus(422);
        }

        $this->postJson('/api/auth/login', ['email' => $owner->email, 'password' => 'SenhaDeTeste123'])->assertStatus(429);
        $this->assertGuest();
    }

    public function test_nao_existe_cadastro_publico(): void
    {
        $this->postJson('/api/auth/register', ['name' => 'X', 'email' => 'x@exemplo.test', 'password' => 'SenhaDeTeste123'])
            ->assertNotFound();
        $this->assertSame(0, User::count());
    }

    public function test_recuperacao_de_senha_nao_revela_se_o_email_existe(): void
    {
        Notification::fake();
        [, $owner] = $this->agency();

        $existing = $this->postJson('/api/auth/forgot-password', ['email' => $owner->email])->assertOk();
        $missing = $this->postJson('/api/auth/forgot-password', ['email' => 'ninguem@exemplo.test'])->assertOk();

        $this->assertSame($existing->json('message'), $missing->json('message'));
        Notification::assertSentTo($owner, ResetPasswordNotification::class);
    }

    public function test_redefinir_senha_encerra_as_sessoes(): void
    {
        [, $owner] = $this->agency();
        DB::table('sessions')->insert(['id' => 'antiga', 'user_id' => $owner->id, 'payload' => '', 'last_activity' => time()]);

        $this->postJson('/api/auth/reset-password', [
            'email' => $owner->email,
            'token' => Password::createToken($owner),
            'password' => 'NovaSenhaForte9',
            'password_confirmation' => 'NovaSenhaForte9',
        ])->assertOk();

        $this->assertDatabaseMissing('sessions', ['id' => 'antiga']);
        $this->postJson('/api/auth/login', ['email' => $owner->email, 'password' => 'NovaSenhaForte9'])->assertOk();
    }

    public function test_senha_fraca_e_recusada(): void
    {
        [, $owner] = $this->agency();

        $this->actingAs($owner)->putJson('/api/auth/user/password', [
            'current_password' => 'SenhaDeTeste123',
            'password' => 'curta1A',
            'password_confirmation' => 'curta1A',
        ])->assertStatus(422)->assertJsonValidationErrors('password');
    }

    public function test_ativar_2fa_e_exigir_o_codigo_no_login(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);

        // Ativar 2FA exige confirmar a senha.
        $this->postJson('/api/auth/user/two-factor-authentication')->assertStatus(423);
        $this->postJson('/api/auth/user/confirm-password', ['password' => 'SenhaDeTeste123'])->assertCreated();
        $this->postJson('/api/auth/user/two-factor-authentication')->assertOk();

        $secret = decrypt($owner->fresh()->two_factor_secret);
        $google = new Google2FA;
        $this->postJson('/api/auth/user/confirmed-two-factor-authentication', ['code' => $google->getCurrentOtp($secret)])->assertOk();
        $this->assertNotNull($owner->fresh()->two_factor_confirmed_at);

        $this->postJson('/api/auth/logout')->assertNoContent();
        $this->app['auth']->forgetGuards();

        $this->postJson('/api/auth/login', ['email' => $owner->email, 'password' => 'SenhaDeTeste123'])
            ->assertOk()->assertJson(['two_factor' => true]);
        $this->assertGuest();

        $this->postJson('/api/auth/two-factor-challenge', ['code' => '000000'])->assertStatus(422);
        $this->assertGuest();

        $code = $owner->fresh()->recoveryCodes()[0];
        $this->postJson('/api/auth/two-factor-challenge', ['recovery_code' => $code])->assertNoContent();
        $this->assertAuthenticatedAs($owner);
    }

    public function test_uso_normal_da_api_nao_bloqueia_a_confirmacao_de_senha(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);

        for ($i = 0; $i < 10; $i++) {
            $this->getJson('/api/me')->assertOk();
        }

        $this->postJson('/api/auth/user/confirm-password', ['password' => 'SenhaDeTeste123'])->assertCreated();
    }

    public function test_api_exige_autenticacao_e_envia_cabecalhos_de_seguranca(): void
    {
        $this->getJson('/api/me')->assertUnauthorized()
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'no-store, private');
    }

    public function test_dados_sensiveis_nao_saem_na_api(): void
    {
        [, $owner] = $this->agency();

        $body = $this->actingAs($owner)->getJson('/api/me')->assertOk()->getContent();

        foreach (['password', 'two_factor_secret', 'remember_token'] as $field) {
            $this->assertStringNotContainsString($field, $body);
        }
    }
}
