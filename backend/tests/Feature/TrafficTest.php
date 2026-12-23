<?php

namespace Tests\Feature;

use App\Services\AdCsv;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class TrafficTest extends TestCase
{
    use RefreshDatabase;

    private const META = "Nome da campanha,Dia,Valor usado (BRL),Impressões,Cliques no link,Leads\nCaptação,2027-03-01,100.50,1000,50,5\nCaptação,2027-03-02,99.50,1000,30,0\nRemarketing,2027-03-02,80.00,500,10,0\n";

    private function account(array $data = []): int
    {
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica '.uniqid(), 'status' => 'active'])->json('id');

        return $this->postJson('/api/traffic/accounts', $data + ['client_id' => $client, 'platform' => 'meta', 'name' => 'Conta', 'target_cpl' => '30'])->assertCreated()->json('id');
    }

    private function import(int $account, string $csv = self::META, bool $dry = false)
    {
        return $this->post("/api/traffic/accounts/{$account}/import", [
            'file' => UploadedFile::fake()->createWithContent('r.csv', $csv), 'dry_run' => $dry ? '1' : '0',
        ], ['Accept' => 'application/json']);
    }

    public function test_previa_importacao_idempotente_e_indicadores(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $account = $this->account();

        $this->import($account, dry: true)->assertOk()->assertJsonPath('rows', 3)->assertJsonPath('totals.spend', 280)->assertJsonPath('format', 'en');
        $this->assertDatabaseCount('ad_metrics', 0);
        $this->import($account)->assertOk();
        $this->import($account)->assertOk();
        $this->assertDatabaseCount('ad_metrics', 3);

        $this->getJson('/api/traffic/report?from=2027-03-01&to=2027-03-02')->assertOk()
            ->assertJsonPath('totals.spend', 280)->assertJsonPath('totals.leads', 5)->assertJsonPath('totals.cpl', 56)
            ->assertJsonPath('totals.ctr', 3.6)->assertJsonPath('totals.roas', null)->assertJsonPath('totals.cpa', null)
            ->assertJsonPath('campaigns.0.name', 'Captação')->assertJsonPath('campaigns.0.above_target', true)
            ->assertJsonPath('campaigns.1.above_target', true); // gastou mais que a meta sem lead
        $this->getJson('/api/traffic/report?from=2027-03-03&to=2027-03-04')->assertJsonPath('previous.spend', 280)->assertJsonPath('totals.cpl', null);

        $this->deleteJson("/api/traffic/accounts/{$account}/metrics", ['from' => '2027-03-02', 'to' => '2027-03-02'])->assertJsonPath('deleted', 2);
    }

    public function test_leitura_do_formato_do_google_em_utf16_com_titulo_e_total(): void
    {
        $text = "Relatório de campanhas\n1 de mar - 31 de mar\nDia\tCampanha\tCusto\tImpr.\tCliques\tConversões\tValor de conv.\n"
            ."01/03/2027\tPesquisa\t1.234,56\t10.000\t300\t2,50\t900,00\nTotal: conta\t--\t1.234,56\t10.000\t300\t2,50\t900,00\n";
        $parsed = (new AdCsv)->parse("\xFF\xFE".mb_convert_encoding($text, 'UTF-16LE', 'UTF-8'));

        $this->assertSame('br', $parsed['format']);
        $this->assertCount(1, $parsed['rows']);
        $this->assertSame(1, $parsed['skipped']);
        $this->assertEquals(['date' => '2027-03-01', 'campaign' => 'Pesquisa', 'spend' => 1234.56, 'impressions' => 10000, 'clicks' => 300, 'leads' => 2.5, 'sales' => 0, 'revenue' => 900], $parsed['rows'][0]);
    }

    public function test_arquivo_sem_coluna_de_dia_nao_importa(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $account = $this->account();
        $this->import($account, "Nome da campanha,Valor usado (BRL)\nX,10\n", true)->assertOk()->assertJsonPath('rows', 0)->assertJsonPath('mapping.date', null);
        $this->import($account, "Nome da campanha,Valor usado (BRL)\nX,10\n")->assertStatus(422);
        $this->import($account, "qualquer coisa\n1,2\n")->assertStatus(422)->assertJsonValidationErrors('file');
    }

    public function test_isolamento_entre_organizacoes(): void
    {
        [, $ownerA] = $this->agency('A');
        [, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $account = $this->account();
        $this->import($account);

        $this->actingAs($ownerB);
        $this->import($account)->assertNotFound();
        $this->getJson("/api/traffic/accounts/{$account}/notes")->assertNotFound();
        $this->getJson('/api/traffic/report?from=2027-03-01&to=2027-03-02')->assertJsonPath('totals.spend', 0);
        $this->getJson("/api/traffic/report?account_id={$account}&from=2027-03-01&to=2027-03-02")->assertJsonPath('totals.spend', 0);
    }
}
