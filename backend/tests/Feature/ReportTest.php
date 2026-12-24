<?php

namespace Tests\Feature;

use App\Models\AiSetting;
use App\Services\Ai\AiException;
use App\Services\Ai\AiProviders;
use App\Services\Ai\AnthropicProvider;
use App\Support\CurrentOrganization;
use GuzzleHttp\Client as Guzzle;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Middleware;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Psr\Http\Client\ClientInterface;
use Tests\TestCase;

class ReportTest extends TestCase
{
    use RefreshDatabase;

    private function report(): array
    {
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica Segredo', 'status' => 'active'])->json('id');

        return $this->postJson('/api/reports', ['client_id' => $client, 'from' => '2027-03-01', 'to' => '2027-03-31'])->assertCreated()->json();
    }

    private function configure(string $provider = 'openai'): void
    {
        $this->putJson('/api/ai/settings', ['provider' => $provider, 'api_key' => 'sk-teste-1234567890abcd', 'model' => 'modelo-x', 'monthly_limit' => 2, 'price_input' => 10, 'price_output' => 40])->assertNoContent();
    }

    public function test_link_do_cliente_nao_expoe_dados_internos_e_pode_ser_cancelado(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $report = $this->report();
        $this->patchJson("/api/reports/{$report['id']}", ['title' => 'Março', 'summary' => 'Bom mês.'])->assertOk();
        $url = $this->postJson("/api/reports/{$report['id']}/links", ['days' => 7])->assertCreated()->json('url');
        $token = substr($url, strpos($url, '#') + 1);

        $this->get("/api/reports/{$report['id']}/pdf?internal=1")->assertOk()->assertHeader('content-type', 'application/pdf');
        $this->app['auth']->forgetGuards();
        $public = $this->postJson('/api/report-link/lookup', ['token' => $token])->assertOk()->assertJsonPath('summary', 'Bom mês.')->assertJsonMissingPath('data.internal');
        $this->get($public->json('pdf_url'))->assertOk()->assertHeader('content-type', 'application/pdf');
        $this->get('/api/report-link/1/pdf')->assertForbidden();

        $this->actingAs($owner);
        $link = $this->getJson("/api/reports/{$report['id']}")->json('links.0.id');
        $this->deleteJson("/api/reports/links/{$link}")->assertNoContent();
        $this->postJson('/api/report-link/lookup', ['token' => $token])->assertNotFound();
    }

    public function test_analise_cifra_a_chave_respeita_limite_e_nao_envia_nome_do_cliente(): void
    {
        [$organization, $owner] = $this->agency();
        $this->actingAs($owner);
        $report = $this->report();
        $this->configure();

        $this->assertStringNotContainsString('sk-teste', DB::table('ai_settings')->value('api_key'));
        $this->getJson('/api/ai/settings')->assertOk()->assertJsonPath('settings.key_hint', 'abcd')->assertDontSee('sk-teste');
        app(CurrentOrganization::class)->set($organization);
        $this->assertSame('sk-teste-1234567890abcd', AiSetting::first()->api_key);

        $answer = ['resumo' => 'Poucos dados.', 'recomendacoes' => [], 'riscos' => []];
        Http::fake(['api.openai.com/*' => Http::sequence()
            ->push(['model' => 'modelo-x', 'choices' => [['finish_reason' => 'stop', 'message' => ['content' => json_encode($answer)]]], 'usage' => ['prompt_tokens' => 1000, 'completion_tokens' => 500]])
            ->push(['error' => ['message' => 'chave sk-teste vazada']], 401)]);

        $this->postJson("/api/reports/{$report['id']}/analyze")->assertOk()->assertJsonPath('analysis.result.resumo', 'Poucos dados.');
        Http::assertSent(fn (Request $r) => ! str_contains($r->body(), 'Segredo'));
        $this->postJson("/api/reports/{$report['id']}/analyze")->assertStatus(422)->assertDontSee('sk-teste');
        $this->postJson("/api/reports/{$report['id']}/analyze")->assertStatus(422)->assertJsonPath('message', 'Limite de 2 análises neste mês atingido.');
        $this->getJson('/api/ai/settings')->assertJsonPath('used', 2)->assertJsonPath('history.1.cost', 0.03);
    }

    public function test_relatorio_semanal_com_ia_usa_os_dados_das_campanhas_sem_nome_do_cliente(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica Segredo', 'status' => 'active'])->json('id');
        $account = $this->postJson('/api/traffic/accounts', ['client_id' => $client, 'platform' => 'meta', 'name' => 'Conta'])->assertCreated()->json('id');
        $campaign = DB::table('ad_campaigns')->insertGetId(['organization_id' => DB::table('ad_accounts')->value('organization_id'), 'account_id' => $account, 'name' => 'Campanha Verao']);
        DB::table('ad_metrics')->insert(['organization_id' => DB::table('ad_accounts')->value('organization_id'), 'campaign_id' => $campaign, 'date' => '2026-12-02', 'spend' => 100, 'impressions' => 5000, 'clicks' => 60, 'leads' => 10]);
        $this->configure();
        $body = ['client_id' => $client, 'from' => '2026-12-01', 'to' => '2026-12-07', 'notes' => 'Troquei o criativo.'];

        $answer = ['analise' => 'Semana boa.', 'proximos_passos' => ['Testar público.']];
        Http::fake(['api.openai.com/*' => Http::response(['model' => 'modelo-x', 'choices' => [['finish_reason' => 'stop', 'message' => ['content' => json_encode($answer)]]], 'usage' => ['prompt_tokens' => 100, 'completion_tokens' => 50]])]);

        $text = $this->postJson('/api/traffic/weekly/analysis', $body)->assertOk()->json('text');
        $this->assertStringContainsString('Valor Investido: R$ 100,00', $text);
        $this->assertStringContainsString('• Testar público.', $text);
        // Sem limite de tamanho do período.
        $long = $this->getJson("/api/traffic/weekly?client_id={$client}&from=2024-01-01&to=2026-12-31")->assertOk()->json('text');
        $this->assertStringContainsString('01/01/2024 a 31/12/2026', $long);
        $this->assertStringContainsString('dados do período anterior', $long);
        // Período de comparação escolhido, na mensagem, nos resultados e no relatório.
        $pick = 'from=2026-12-01&to=2026-12-07&compare_from=2026-12-01&compare_to=2026-12-02';
        $text = $this->getJson("/api/traffic/weekly?client_id={$client}&{$pick}")->assertOk()->json('text');
        $this->assertStringContainsString('com o período comparado* (01/12 a 02/12)', $text);
        $this->assertStringContainsString('durações diferentes (7 e 2 dias)', $text);
        $this->getJson("/api/traffic/report?{$pick}")->assertOk()->assertJsonPath('compare.to', '2026-12-02')->assertJsonPath('previous.leads', 10);
        $this->postJson('/api/reports', ['client_id' => $client, 'from' => '2026-12-08', 'to' => '2026-12-14', 'compare_from' => '2026-12-01', 'compare_to' => '2026-12-07'])
            ->assertCreated()->assertJsonPath('data.compare.from', '2026-12-01')->assertJsonPath('data.traffic.previous.leads', 10);
        $this->getJson('/api/traffic/report?from=2020-01-01&to=2026-12-31')->assertOk()->assertJsonPath('granularity', 'month');
        Http::assertSent(fn (Request $r) => str_contains($r->body(), 'Campanha Verao') && str_contains($r->body(), 'Troquei o criativo') && ! str_contains($r->body(), 'Segredo'));
    }

    public function test_adaptadores_leem_a_resposta_dos_tres_provedores(): void
    {
        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response(['candidates' => [['finishReason' => 'STOP', 'content' => ['parts' => [['text' => '{"a":1}']]]]], 'usageMetadata' => ['promptTokenCount' => 3, 'candidatesTokenCount' => 4]]),
            'api.openai.com/*' => Http::response(['choices' => [['finish_reason' => 'length', 'message' => ['content' => '']]], 'usage' => ['prompt_tokens' => 5, 'completion_tokens' => 6]]),
        ]);
        $providers = new AiProviders;

        $this->assertSame(['data' => ['a' => 1], 'model' => 'g', 'input' => 3, 'output' => 4], $providers->get('gemini')->generate('k', 'g', 's', 'p', []));
        $this->expectException(AiException::class);
        $providers->get('openai')->generate('k', 'o', 's', 'p', []);
    }

    public function test_adaptador_anthropic_pede_json_com_fallback_e_trata_erros(): void
    {
        $body = fn (string $stop, string $text) => new Response(200, ['content-type' => 'application/json'], json_encode([
            'id' => 'msg_1', 'type' => 'message', 'role' => 'assistant', 'model' => 'claude-opus-5-6', 'stop_reason' => $stop, 'stop_sequence' => null,
            'content' => [['type' => 'text', 'text' => $text]], 'usage' => ['input_tokens' => 10, 'output_tokens' => 20],
        ]));
        $history = [];
        $handler = HandlerStack::create(new MockHandler([
            $body('end_turn', '{"a":1}'), $body('refusal', ''), new Response(401, ['content-type' => 'application/json'], '{"type":"error","error":{"type":"authentication_error","message":"x"}}'),
        ]));
        $handler->push(Middleware::history($history));
        $provider = new class(new Guzzle(['handler' => $handler])) extends AnthropicProvider
        {
            public function __construct(private Guzzle $fake) {}

            protected function transporter(int $timeout): ClientInterface
            {
                return $this->fake;
            }
        };

        $result = $provider->generate('chave', 'claude-opus-5-6', 's', 'p', ['type' => 'object']);
        $this->assertSame(['data' => ['a' => 1], 'model' => 'claude-opus-5-6', 'input' => 10, 'output' => 20], $result);
        $request = $history[0]['request'];
        $sent = json_decode((string) $request->getBody(), true);
        $this->assertSame('Bearer chave', $request->getHeaderLine('Authorization'));
        $this->assertSame('default', $sent['fallbacks']);
        $this->assertSame('json_schema', $sent['output_config']['format']['type']);
        $this->assertSame(16000, $sent['max_tokens']);

        foreach (['O modelo recusou o pedido.', 'O provedor recusou a chave de API. Confira a chave e as permissões.'] as $message) {
            try {
                $provider->generate('chave', 'claude-haiku-5-5', 's', 'p', ['type' => 'object']);
                $this->fail('deveria falhar');
            } catch (AiException $e) {
                $this->assertSame($message, $e->getMessage());
            }
        }
        $this->assertArrayNotHasKey('fallbacks', json_decode((string) $history[1]['request']->getBody(), true));
    }

    public function test_permissoes_e_isolamento(): void
    {
        [$a, $ownerA] = $this->agency('A');
        [, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $report = $this->report();
        [$member] = $this->member($a, 'member');

        $this->actingAs($member);
        $this->getJson("/api/reports/{$report['id']}")->assertOk()->assertJsonMissingPath('data.internal.income');
        $this->getJson('/api/ai/settings')->assertForbidden();
        $this->postJson("/api/reports/{$report['id']}/analyze")->assertForbidden();

        $this->actingAs($ownerB);
        $this->getJson("/api/reports/{$report['id']}")->assertNotFound();
    }
}
