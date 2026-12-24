<?php

namespace Tests\Feature;

use App\Models\FinanceEntry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CompanyHealthTest extends TestCase
{
    use RefreshDatabase;

    private function login(): void
    {
        $this->travelTo('2027-03-10 12:00:00');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
    }

    private function entry(string $kind, string $amount, array $more = []): int
    {
        return $this->postJson('/api/finance/entries', $more + ['kind' => $kind, 'description' => 'Lançamento', 'competence' => '2027-03', 'due_date' => '2027-03-15', 'amount' => $amount])
            ->assertCreated()->json('id');
    }

    private function category(string $name): int
    {
        return DB::table('finance_categories')->where('name', $name)->value('id');
    }

    public function test_imposto_estimado_acompanha_as_notas_e_para_de_mudar_depois_de_pago(): void
    {
        $this->login();
        $first = $this->entry('income', '8000', ['tax_rate' => 6]);
        $this->entry('income', '2000', ['tax_rate' => 6]);
        $this->entry('income', '500');

        $tax = FinanceEntry::whereNotNull('tax_month')->sole();
        $this->assertEquals(600, (float) $tax->amount);
        $this->assertSame('2027-04-20', $tax->due_date->toDateString());

        $this->deleteJson("/api/finance/entries/{$first}")->assertNoContent();
        $this->assertEquals(120, (float) $tax->refresh()->amount);

        $this->postJson("/api/finance/entries/{$tax->id}/pay", ['paid_at' => '2027-04-20', 'amount' => '131.40'])->assertOk();
        $this->entry('income', '1000', ['tax_rate' => 6]);
        $this->assertEquals(131.40, (float) $tax->refresh()->amount);
        $this->assertSame(1, FinanceEntry::whereNotNull('tax_month')->count());
    }

    public function test_painel_separa_custos_lucro_e_total_do_dono(): void
    {
        $this->login();
        $this->putJson('/api/finance/settings', ['tax_rate' => 6, 'tax_due_day' => 20, 'tax_basis' => 'invoice', 'opening_balance' => '1000', 'opening_date' => '2027-03-01'])->assertNoContent();
        $this->entry('income', '10000', ['tax_rate' => 6, 'paid_at' => '2027-03-05']);
        $this->entry('expense', '2000', ['category_id' => $this->category('Contador'), 'paid_at' => '2027-03-06']);
        $this->entry('expense', '500');
        $this->entry('expense', '2670', ['category_id' => $this->category('Pró-labore')]);
        $this->entry('expense', '330', ['category_id' => $this->category('INSS')]);

        $this->getJson('/api/finance/health?month=2027-03')->assertOk()
            ->assertJsonPath('income', '10000.00')->assertJsonPath('costs.tax', '600.00')->assertJsonPath('costs.fixed', '2000.00')
            ->assertJsonPath('costs.variable', '500.00')->assertJsonPath('profit', '3900.00')->assertJsonPath('owner_total', '6570.00')
            ->assertJsonPath('status', 'good')->assertJsonPath('break_even', '5851.07')
            ->assertJsonPath('cash.now', '9000.00')->assertJsonPath('cash.forecast', '5500.00');
    }

    public function test_receita_de_contrato_ja_vem_com_nota_e_anual_so_no_mes(): void
    {
        $this->login();
        $this->postJson('/api/finance/recurrences', ['description' => 'Domínio', 'amount' => '60', 'due_day' => 5, 'start_month' => '2027-03', 'frequency' => 'yearly'])->assertCreated();
        $this->postJson('/api/finance/generate', ['month' => '2027-03'])->assertJsonPath('created', 1);
        $this->postJson('/api/finance/generate', ['month' => '2027-04'])->assertJsonPath('created', 0);
        $this->postJson('/api/finance/generate', ['month' => '2028-03'])->assertJsonPath('created', 1);

        $this->entry('income', '1000');
        $this->postJson('/api/finance/invoice-month', ['month' => '2027-03'])->assertJsonPath('updated', 1);
        $this->assertEquals(60, (float) FinanceEntry::whereNotNull('tax_month')->sole()->amount);
    }

    public function test_cliente_fixo_repete_todo_mes_sem_duplicar(): void
    {
        $this->login();
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica', 'status' => 'active'])->assertCreated()->json('id');
        $this->entry('income', '1500', ['client_id' => $client, 'tax_rate' => 6, 'repeat' => true]);

        $this->postJson('/api/finance/generate', ['month' => '2027-03'])->assertJsonPath('created', 0);
        $this->postJson('/api/finance/generate', ['month' => '2027-04'])->assertJsonPath('created', 1);
        $april = FinanceEntry::where('kind', 'income')->where('competence', '2027-04-01')->sole();
        $this->assertSame([$client, '2027-04-15', 6.0], [$april->client_id, $april->due_date->toDateString(), $april->tax_rate]);
        $this->assertSame(2, FinanceEntry::whereNotNull('tax_month')->count());

        DB::table('clients')->update(['status' => 'paused']);
        $this->postJson('/api/finance/generate', ['month' => '2027-05'])->assertJsonPath('created', 0);
    }
}
