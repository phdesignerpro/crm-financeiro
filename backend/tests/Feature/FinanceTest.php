<?php

namespace Tests\Feature;

use App\Services\FinanceGenerator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private function contracted(string $amount = '1500.00', array $data = []): array
    {
        $service = $this->postJson('/api/services', ['name' => 'Tráfego '.uniqid(), 'type' => 'paid_traffic'])->json('id');
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica', 'status' => 'active'])->assertCreated()->json('id');
        $item = $this->postJson("/api/clients/{$client}/services", $data + ['service_id' => $service, 'amount' => $amount, 'billing' => 'monthly', 'status' => 'active', 'start_date' => '2027-01-01', 'due_day' => 31])
            ->assertCreated()->json('id');

        return [$client, $item];
    }

    private function entry(array $data = []): array
    {
        return $this->postJson('/api/finance/entries', $data + ['kind' => 'expense', 'description' => 'Ferramenta', 'competence' => '2027-02', 'due_date' => '2027-02-05', 'amount' => '100.10'])
            ->assertCreated()->json();
    }

    public function test_geracao_do_mes_e_idempotente_e_respeita_exclusao(): void
    {
        $this->travelTo('2027-02-10 12:00:00');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $this->contracted();
        $this->postJson('/api/finance/recurrences', ['description' => 'Aluguel', 'amount' => '800', 'due_day' => 5, 'start_month' => '2027-01'])->assertCreated();

        $this->postJson('/api/finance/generate', ['month' => '2027-02'])->assertOk()->assertJsonPath('created', 2);
        $this->postJson('/api/finance/generate', ['month' => '2027-02'])->assertJsonPath('created', 0);
        app(FinanceGenerator::class)->currentMonthForAll();
        // Mensalidade, aluguel e o imposto estimado da mensalidade.
        $this->assertDatabaseCount('finance_entries', 3);

        $client = DB::table('clients')->value('id');
        $this->getJson("/api/clients/{$client}/services")->assertJsonPath('0.due_day', 31)->assertJsonPath('0.billing', 'monthly');

        // Dia 31 em fevereiro cai no último dia; excluído não volta.
        $income = $this->getJson('/api/finance/entries?month=2027-02&kind=income')->assertJsonPath('data.0.due_date', '2027-02-28')->json('data.0.id');
        $this->deleteJson("/api/finance/entries/{$income}")->assertNoContent();
        $this->postJson('/api/finance/generate', ['month' => '2027-02'])->assertJsonPath('created', 0);
    }

    public function test_avulso_cobrado_uma_vez_e_cliente_pausado_nao_gera(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        [$client] = $this->contracted('2000', ['billing' => 'one_time']);

        $this->postJson('/api/finance/generate', ['month' => '2027-02'])->assertJsonPath('created', 0);
        $this->postJson('/api/finance/generate', ['month' => '2027-01'])->assertJsonPath('created', 1);
        $this->contracted('900');
        DB::table('clients')->update(['status' => 'paused']);
        $this->postJson('/api/finance/generate', ['month' => '2027-03'])->assertJsonPath('created', 0);
    }

    public function test_resultado_caixa_atraso_e_verba_separada(): void
    {
        $this->travelTo('2027-02-20 12:00:00');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        [$client] = $this->contracted();
        $this->postJson('/api/finance/generate', ['month' => '2027-02']);
        $this->entry(['client_id' => $client]);
        $late = $this->entry(['kind' => 'income', 'description' => 'Extra', 'amount' => '200', 'due_date' => '2027-02-01']);
        $this->entry(['kind' => 'ad_spend', 'client_id' => $client, 'amount' => '5000']);
        $this->postJson('/api/finance/entries', ['kind' => 'ad_spend', 'description' => 'sem cliente', 'competence' => '2027-02', 'due_date' => '2027-02-01', 'amount' => '1'])->assertStatus(422);

        $this->getJson('/api/finance/summary?from=2027-02&to=2027-02')->assertOk()
            ->assertJsonPath('totals.income', '1700.00')->assertJsonPath('totals.expense', '190.10')->assertJsonPath('totals.profit', '1509.90')
            ->assertJsonPath('totals.ad_spend', '5000.00')->assertJsonPath('overdue.amount', '200.00')
            ->assertJsonPath('months.0.received', '0.00')->assertJsonPath('clients.0.profit', '1399.90');

        $this->postJson("/api/finance/entries/{$late['id']}/pay", ['paid_at' => '2027-02-20', 'payment_method' => 'pix'])->assertJsonPath('status', 'paid');
        $this->getJson('/api/dashboard')->assertJsonPath('finance.received', '200.00')->assertJsonPath('finance.overdue.count', 0);
        $this->postJson("/api/finance/entries/{$late['id']}/pay", ['paid_at' => null])->assertJsonPath('status', 'overdue')->assertJsonPath('payment_method', null);
    }

    public function test_exportacao_csv_sem_formulas_e_pdf(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $this->entry(['description' => '=HYPERLINK("x")']);

        $csv = $this->get('/api/finance/export.csv')->assertOk()->getContent();
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringContainsString('100,10', $csv);
        $pdf = $this->get('/api/finance/report.pdf?from=2027-01&to=2027-02')->assertOk();
        $this->assertStringStartsWith('%PDF', $pdf->getContent());
    }

    public function test_permissoes_e_isolamento(): void
    {
        [$orgA, $ownerA] = $this->agency('A');
        [, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $id = $this->entry()['id'];
        $category = $this->getJson('/api/finance/options')->json('categories.0.id');

        $this->actingAs($ownerB);
        $this->patchJson("/api/finance/entries/{$id}", [])->assertNotFound();
        $this->postJson("/api/finance/entries/{$id}/pay", ['paid_at' => null])->assertNotFound();
        $this->getJson('/api/finance/entries')->assertJsonPath('total', 0);
        $this->deleteJson("/api/finance/categories/{$category}")->assertNotFound();

        [$manager] = $this->member($orgA, 'manager');
        $this->actingAs($manager);
        $this->getJson('/api/finance/summary')->assertForbidden();
        $this->getJson('/api/finance/entries')->assertForbidden();
        $this->getJson('/api/dashboard')->assertOk()->assertJsonMissingPath('finance');
    }
}
