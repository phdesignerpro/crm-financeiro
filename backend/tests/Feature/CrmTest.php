<?php

namespace Tests\Feature;

use App\Models\Organization;
use App\Models\PipelineStage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CrmTest extends TestCase
{
    use RefreshDatabase;

    private function stage(Organization $org, string $name): int
    {
        return PipelineStage::withoutGlobalScope('organization')->where('organization_id', $org->id)->where('name', $name)->value('id');
    }

    private function lead(array $data = []): int
    {
        return $this->postJson('/api/leads', $data + ['name' => 'Ótica Lux', 'source' => 'referral', 'estimated_value' => '1000.00', 'billing' => 'monthly'])
            ->assertCreated()->json('id');
    }

    private function proposal(int $lead, array $items = []): array
    {
        return $this->postJson("/api/leads/{$lead}/proposals", ['title' => 'Plano de tráfego', 'items' => $items ?: [
            ['description' => 'Gestão', 'quantity' => 1, 'unit_price' => '1500.10', 'billing' => 'monthly'],
        ]])->assertCreated()->json();
    }

    public function test_funil_exige_motivo_de_perda_e_registra_historico(): void
    {
        [$org, $owner] = $this->agency();
        $this->actingAs($owner);
        $id = $this->lead();
        $lost = $this->stage($org, 'Perdido');

        $this->postJson("/api/leads/{$id}/move", ['stage_id' => $lost])->assertStatus(422)->assertJsonValidationErrors('lost_reason');
        $this->postJson("/api/leads/{$id}/move", ['stage_id' => $lost, 'lost_reason' => 'Preço'])->assertOk()->assertJsonPath('lost_reason', 'Preço');
        $this->assertNotNull(DB::table('leads')->value('closed_at'));

        // Reabrir limpa o motivo e a data de encerramento.
        $this->postJson("/api/leads/{$id}/move", ['stage_id' => $this->stage($org, 'Em negociação')])->assertJsonPath('lost_reason', null);
        $this->assertNull(DB::table('leads')->value('closed_at'));
        $this->getJson("/api/leads/{$id}")->assertJsonCount(3, 'activities');
    }

    public function test_quadro_agrupa_e_destaca_follow_up_atrasado(): void
    {
        $this->travelTo('2026-05-10 15:00:00');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $this->lead(['next_follow_up' => '2026-05-09']);
        $this->lead(['name' => 'Depois', 'next_follow_up' => '2026-06-01', 'estimated_value' => '500']);

        $this->getJson('/api/crm/board')->assertOk()
            ->assertJsonCount(8, 'stages')
            ->assertJsonPath('stages.0.count', 2)->assertJsonPath('stages.0.value', '1500.00')
            ->assertJsonCount(1, 'follow_ups')->assertJsonPath('follow_ups.0.overdue', true);
    }

    public function test_conversao_cria_um_unico_cliente(): void
    {
        [$org, $owner] = $this->agency();
        $this->actingAs($owner);
        $service = $this->postJson('/api/services', ['name' => 'Tráfego', 'type' => 'paid_traffic'])->json('id');
        $id = $this->lead(['contact_name' => 'Bia', 'email' => 'bia@exemplo.test', 'service_id' => $service]);

        $this->postJson("/api/leads/{$id}/convert")->assertStatus(422);
        $this->postJson("/api/leads/{$id}/move", ['stage_id' => $this->stage($org, 'Fechado')])->assertOk();
        $client = $this->postJson("/api/leads/{$id}/convert", ['create_service' => true])->assertCreated()->json('client_id');
        $this->postJson("/api/leads/{$id}/convert")->assertStatus(422);

        $this->assertDatabaseCount('clients', 1);
        $this->getJson("/api/clients/{$client}")->assertJsonPath('contacts.0.name', 'Bia')->assertJsonPath('status', 'onboarding');
        $this->getJson("/api/clients/{$client}/services")->assertJsonPath('0.amount', '1000.00');
    }

    public function test_proposta_calcula_totais_gera_pdf_e_trava_apos_envio(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $lead = $this->lead();

        $proposal = $this->proposal($lead, [
            ['description' => 'Gestão <script>alert(1)</script>', 'quantity' => 3, 'unit_price' => '0.10', 'billing' => 'monthly'],
            ['description' => 'Landing page', 'quantity' => 1, 'unit_price' => '2000', 'billing' => 'one_time'],
        ]);
        $this->assertSame(['P-0001', '0.30', '2000.00'], [$proposal['code'], $proposal['total_monthly'], $proposal['total_one_time']]);
        $this->assertSame('P-0002', $this->proposal($lead)['code']);

        $pdf = $this->get("/api/proposals/{$proposal['id']}/pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('%PDF', $pdf->getContent());

        $this->postJson("/api/proposals/{$proposal['id']}/status", ['status' => 'accepted'])->assertStatus(422);
        $this->postJson("/api/proposals/{$proposal['id']}/status", ['status' => 'sent'])->assertOk();
        $this->patchJson("/api/proposals/{$proposal['id']}", ['title' => 'X', 'items' => $proposal['items']])->assertStatus(422);
        $this->deleteJson("/api/proposals/{$proposal['id']}")->assertStatus(422);
    }

    public function test_relatorio_calcula_conversao_e_previsao(): void
    {
        $this->travelTo('2026-05-10 15:00:00');
        [$org, $owner] = $this->agency();
        $this->actingAs($owner);
        $won = $this->lead();
        $lost = $this->lead(['name' => 'B', 'source' => 'google']);
        $open = $this->lead(['name' => 'C', 'estimated_value' => '2000']);
        $this->postJson("/api/leads/{$won}/move", ['stage_id' => $this->stage($org, 'Fechado')]);
        $this->postJson("/api/leads/{$lost}/move", ['stage_id' => $this->stage($org, 'Perdido'), 'lost_reason' => 'Preço']);
        $this->postJson("/api/leads/{$open}/move", ['stage_id' => $this->stage($org, 'Em negociação')]);

        $this->getJson('/api/crm/report')->assertOk()
            ->assertJsonPath('created', 3)->assertJsonPath('won', 1)->assertJsonPath('lost', 1)
            ->assertJsonPath('conversion_rate', 50)
            ->assertJsonPath('won_value.monthly', '1000.00')
            ->assertJsonPath('forecast.monthly', '1000.00')
            ->assertJsonPath('loss_reasons.0.reason', 'Preço');
    }

    public function test_isolamento_e_permissoes(): void
    {
        [$orgA, $ownerA] = $this->agency('A');
        [$orgB, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $lead = $this->lead();
        $proposal = $this->proposal($lead)['id'];

        $this->actingAs($ownerB);
        $this->getJson("/api/leads/{$lead}")->assertNotFound();
        $this->get("/api/proposals/{$proposal}/pdf", ['Accept' => 'application/json'])->assertNotFound();
        $this->getJson('/api/crm/board')->assertJsonPath('stages.0.count', 0);
        $mine = $this->lead();
        $this->postJson("/api/leads/{$mine}/move", ['stage_id' => $this->stage($orgA, 'Fechado')])->assertNotFound();
        $this->patchJson('/api/crm/stages/'.$this->stage($orgA, 'Fechado'), ['name' => 'X', 'probability' => 1])->assertNotFound();

        [$member] = $this->member($orgB, 'member');
        $this->actingAs($member);
        $this->getJson('/api/crm/board')->assertForbidden();
        $this->getJson('/api/dashboard')->assertOk()->assertJsonMissingPath('crm');
    }

    public function test_etapas_personalizaveis_com_protecoes(): void
    {
        [$org, $owner] = $this->agency();
        $this->actingAs($owner);
        $new = $this->postJson('/api/crm/stages', ['name' => 'Reunião', 'probability' => 40])->assertCreated()->assertJsonPath('position', 6)->json('id');
        $this->getJson('/api/crm/stages')->assertJsonPath('7.name', 'Fechado')->assertJsonPath('8.name', 'Perdido');

        $this->deleteJson('/api/crm/stages/'.$this->stage($org, 'Fechado'))->assertStatus(422);
        $this->lead();
        $this->deleteJson('/api/crm/stages/'.$this->stage($org, 'Novo lead'))->assertStatus(422);
        $this->deleteJson("/api/crm/stages/{$new}")->assertNoContent();
    }

    public function test_atualizacao_cria_etapas_e_permissoes_para_organizacoes_existentes(): void
    {
        [$org] = $this->agency();
        $this->assertSame(8, DB::table('pipeline_stages')->where('organization_id', $org->id)->count());
        $this->assertContains('crm.view', $this->role($org, 'manager')->permissions);
        $this->assertNotContains('crm.view', $this->role($org, 'member')->permissions);
    }
}
