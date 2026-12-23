<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ClientTest extends TestCase
{
    use RefreshDatabase;

    private function createClient(array $data = []): int
    {
        return $this->postJson('/api/clients', $data + ['trade_name' => 'Padaria Sol', 'status' => 'active'])
            ->assertCreated()->json('id');
    }

    private function createService(string $name = 'Gestão de tráfego', string $type = 'paid_traffic'): int
    {
        return $this->postJson('/api/services', ['name' => $name, 'type' => $type])->assertCreated()->json('id');
    }

    private function contract(int $client, int $service, array $data = []): int
    {
        return $this->postJson("/api/clients/{$client}/services", $data + [
            'service_id' => $service, 'amount' => '1500.50', 'billing' => 'monthly', 'status' => 'active', 'start_date' => '2026-01-10',
        ])->assertCreated()->json('id');
    }

    public function test_cadastro_valida_documento_e_registra_historico(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);

        foreach (['11111111111', '12345678900', '11222333000180', 'abc'] as $invalid) {
            $this->postJson('/api/clients', ['trade_name' => 'X', 'status' => 'active', 'document' => $invalid])
                ->assertStatus(422)->assertJsonValidationErrors('document');
        }

        // CPF, CNPJ numérico e CNPJ alfanumérico (exemplo oficial) válidos, gravados sem máscara.
        $id = $this->createClient(['document' => '529.982.247-25']);
        $this->createClient(['trade_name' => 'B', 'document' => '11.222.333/0001-81']);
        $this->createClient(['trade_name' => 'C', 'document' => '12.abc.345/01de-35']);
        $this->getJson("/api/clients/{$id}")->assertJsonPath('document', '52998224725');
        $this->getJson('/api/clients?search=12.ABC')->assertJsonPath('total', 1);

        $this->postJson('/api/clients', ['trade_name' => 'Outro', 'status' => 'active', 'document' => '52998224725'])
            ->assertStatus(422)->assertJsonValidationErrors('document');

        $this->getJson("/api/clients/{$id}/activities")->assertJsonPath('data.0.body', 'Cliente cadastrado.');
    }

    public function test_exclusao_preserva_os_dados(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $id = $this->createClient();

        $this->deleteJson("/api/clients/{$id}")->assertNoContent();

        $this->getJson("/api/clients/{$id}")->assertNotFound();
        $this->assertSoftDeleted('clients', ['id' => $id]);
        $this->assertDatabaseHas('client_activities', ['client_id' => $id]);
    }

    public function test_outra_organizacao_nao_acessa_nada_do_cliente(): void
    {
        [, $ownerA] = $this->agency('A');
        [$orgB, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $client = $this->createClient();
        $service = $this->createService();
        $contracted = $this->contract($client, $service);

        $this->actingAs($ownerB);
        foreach (['', '/services', '/documents', '/activities'] as $suffix) {
            $this->getJson("/api/clients/{$client}{$suffix}")->assertNotFound();
        }
        $this->patchJson("/api/clients/{$client}", ['trade_name' => 'Roubado', 'status' => 'active'])->assertNotFound();
        $this->getJson('/api/clients')->assertJsonPath('total', 0);
        $this->getJson('/api/services')->assertExactJson([]);
        $this->getJson('/api/dashboard')->assertJsonPath('clients.active', 0)->assertJsonPath('financial.monthly_recurring', '0.00');

        // Cliente próprio não pode receber serviço, responsável nem item de outra agência.
        $mine = $this->createClient(['trade_name' => 'Meu']);
        $this->postJson("/api/clients/{$mine}/services", ['service_id' => $service, 'amount' => 1, 'billing' => 'monthly', 'status' => 'active', 'start_date' => '2026-01-01'])->assertNotFound();
        $this->patchJson("/api/clients/{$mine}", ['trade_name' => 'Meu', 'status' => 'active', 'responsible_ids' => [$this->membershipOf($ownerA)->id]])
            ->assertStatus(422)->assertJsonValidationErrors('responsible_ids');
        $this->deleteJson("/api/clients/{$mine}/services/{$contracted}")->assertNotFound();
    }

    public function test_item_de_um_cliente_nao_e_alcancado_pela_url_de_outro(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $first = $this->createClient();
        $second = $this->createClient(['trade_name' => 'Segundo']);
        $contact = $this->postJson("/api/clients/{$first}/contacts", ['name' => 'Ana'])->assertCreated()->json('id');

        $this->deleteJson("/api/clients/{$second}/contacts/{$contact}")->assertNotFound();
    }

    public function test_sem_permissao_financeira_nao_ve_valores_nem_contratos(): void
    {
        Storage::fake('local');
        [$org, $owner] = $this->agency();
        [$member] = $this->member($org, 'member');
        $this->actingAs($owner);
        $client = $this->createClient();
        $this->contract($client, $this->createService());
        $contract = $this->post("/api/clients/{$client}/documents", ['title' => 'Contrato', 'category' => 'contract', 'file' => UploadedFile::fake()->create('c.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()->json('id');

        $this->actingAs($member);
        $this->getJson("/api/clients/{$client}/services")->assertOk()->assertJsonMissingPath('0.amount');
        $this->getJson("/api/clients/{$client}/documents")->assertOk()->assertExactJson([]);
        $this->getJson("/api/clients/{$client}/documents/{$contract}")->assertForbidden();
        $this->getJson('/api/dashboard')->assertOk()->assertJsonMissingPath('financial');
        $this->assertStringNotContainsString('1500', $this->getJson("/api/clients/{$client}/activities")->getContent());

        // Colaborador só consulta.
        $this->postJson('/api/clients', ['trade_name' => 'X', 'status' => 'active'])->assertForbidden();
        $this->postJson("/api/clients/{$client}/activities", ['type' => 'note', 'body' => 'x'])->assertForbidden();
        $this->deleteJson("/api/clients/{$client}")->assertForbidden();
    }

    public function test_documentos_sao_validados_privados_e_baixados_como_anexo(): void
    {
        Storage::fake('local');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->createClient();
        $send = fn (UploadedFile $file) => $this->post("/api/clients/{$client}/documents", ['title' => 'Arquivo', 'category' => 'document', 'file' => $file], ['Accept' => 'application/json']);

        $send(UploadedFile::fake()->createWithContent('x.html', '<script>alert(1)</script>'))->assertStatus(422);
        $send(UploadedFile::fake()->createWithContent('x.php', '<?php echo 1;'))->assertStatus(422);
        // Arquivo real: o falso do Laravel deduziria o tipo pelo nome, sem olhar o conteúdo.
        $disguised = tempnam(sys_get_temp_dir(), 'upload');
        file_put_contents($disguised, '<html><script>alert(1)</script></html>');
        $send(new UploadedFile($disguised, 'x.pdf', null, null, true))->assertStatus(422);
        $send(UploadedFile::fake()->create('grande.pdf', 11 * 1024, 'application/pdf'))->assertStatus(422);

        $id = $send(UploadedFile::fake()->createWithContent('briefing.pdf', "%PDF-1.4\n%%EOF"))->assertCreated()->json('id');
        $path = DB::table('client_documents')->value('path');
        $this->assertStringNotContainsString('briefing', $path);
        Storage::disk('local')->assertExists($path);

        $this->get("/api/clients/{$client}/documents/{$id}")->assertOk()
            ->assertDownload('briefing.pdf')->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->deleteJson("/api/clients/{$client}/documents/{$id}")->assertNoContent();
        Storage::disk('local')->assertMissing($path);
    }

    public function test_link_de_conta_so_aceita_http(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->createClient();

        $this->postJson("/api/clients/{$client}/accounts", ['platform' => 'website', 'name' => 'Site', 'url' => 'javascript:alert(1)'])
            ->assertStatus(422)->assertJsonValidationErrors('url');
    }

    public function test_dashboard_calcula_valores_e_aplica_filtros(): void
    {
        $this->travelTo('2026-03-20 12:00:00');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $a = $this->createClient(['start_date' => '2026-03-02', 'renewal_date' => '2026-04-01']);
        $b = $this->createClient(['trade_name' => 'B', 'start_date' => '2026-01-05', 'renewal_date' => '2027-01-05']);
        $paused = $this->createClient(['trade_name' => 'P', 'status' => 'paused', 'renewal_date' => '2026-03-01']);
        $traffic = $this->createService();
        $social = $this->createService('Social', 'social_media');

        $this->contract($a, $traffic, ['amount' => '1000.10']);
        $this->contract($a, $social, ['amount' => '500.20']);
        $this->contract($b, $social, ['amount' => '700.00']);
        $this->contract($b, $social, ['amount' => '999.00', 'end_date' => '2026-02-01']); // já terminou
        $this->contract($b, $social, ['amount' => '999.00', 'status' => 'paused']);
        $this->contract($b, $traffic, ['amount' => '300.00', 'billing' => 'one_time', 'start_date' => '2026-03-15']);
        $this->contract($paused, $traffic, ['amount' => '888.00']); // cliente pausado

        $this->getJson('/api/dashboard')->assertOk()
            ->assertJsonPath('clients.active', 2)
            ->assertJsonPath('clients.paused', 1)
            ->assertJsonPath('clients.new_in_period', 1)
            ->assertJsonPath('financial.monthly_recurring', '2200.30')
            ->assertJsonPath('financial.one_time_in_period', '300.00')
            ->assertJsonPath('financial.by_service_type.0', ['type' => 'social_media', 'total' => '1200.20'])
            ->assertJsonPath('renewals.0.overdue', true)
            ->assertJsonCount(2, 'renewals');

        $this->getJson("/api/dashboard?client_id={$a}")->assertJsonPath('financial.monthly_recurring', '1500.30')->assertJsonPath('clients.active', 1);
        $this->getJson('/api/dashboard?service_type=paid_traffic')->assertJsonPath('financial.monthly_recurring', '1000.10');
        $this->getJson('/api/dashboard?from=2026-01-01&to=2026-03-31')->assertJsonPath('clients.new_in_period', 2)->assertJsonCount(3, 'new_clients_by_month');
    }

    public function test_atualizacao_da_v01_concede_as_permissoes_as_funcoes_padrao(): void
    {
        [$org] = $this->agency();
        DB::table('roles')->where('organization_id', $org->id)->where('key', 'member')->update(['permissions' => json_encode(['organization.view'])]);

        (require database_path('migrations/2026_12_23_000003_add_client_permissions_to_system_roles.php'))->up();

        $this->assertSame(['organization.view', 'clients.view'], $this->role($org, 'member')->permissions);
    }
}
