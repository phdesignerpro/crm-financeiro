<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class OrganizationTest extends TestCase
{
    use RefreshDatabase;

    public function test_alterar_identidade_visual(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);

        $this->patchJson('/api/organization', ['name' => 'PH Growth', 'primary_color' => 'red;}', 'timezone' => 'America/Sao_Paulo'])
            ->assertStatus(422)->assertJsonValidationErrors('primary_color');
        $this->patchJson('/api/organization', ['name' => 'PH Growth', 'primary_color' => '#112233', 'timezone' => 'America/Sao_Paulo'])
            ->assertOk()->assertJsonPath('primary_color', '#112233');
        $this->assertDatabaseHas('audit_logs', ['action' => 'organization.updated']);
    }

    public function test_logotipo_e_validado_privado_e_regravado(): void
    {
        Storage::fake('local');
        [$org, $owner] = $this->agency();
        $this->actingAs($owner);

        $this->postJson('/api/organization/logo', ['logo' => UploadedFile::fake()->createWithContent('x.svg', '<svg onload="alert(1)"/>')])
            ->assertStatus(422);
        $this->postJson('/api/organization/logo', ['logo' => UploadedFile::fake()->createWithContent('x.png', '<?php echo 1;')])
            ->assertStatus(422);
        $this->postJson('/api/organization/logo', ['logo' => UploadedFile::fake()->image('logo.jpg', 100, 100)])->assertOk();

        Storage::disk('local')->assertExists("organizations/{$org->id}/logo.png");
        $this->get('/api/organization/logo')->assertOk()->assertHeader('Content-Type', 'image/png');
    }

    public function test_instalacao_inicial_so_pode_ser_feita_uma_vez(): void
    {
        $this->artisan('app:install', ['--organization' => 'PH Growth', '--name' => 'PH', '--email' => 'ph@exemplo.test'])
            ->expectsQuestion('Senha (mín. 12 caracteres, com maiúscula, minúscula e número)', 'SenhaForte2026')
            ->expectsQuestion('Repita a senha', 'SenhaForte2026')
            ->assertSuccessful();
        $this->assertSame(1, User::count());
        $this->assertDatabaseCount('roles', 4);

        $this->artisan('app:install')->assertFailed();
    }
}
