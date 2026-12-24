<?php

namespace Tests\Feature;

use App\Models\AdAccount;
use App\Models\AdMetric;
use App\Services\Google\AdSync;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GoogleAdsTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'GOCSPX-segredo-de-teste-123';

    private function scenario(): int
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);

        return $this->postJson('/api/clients', ['trade_name' => 'Padaria', 'status' => 'active'])->assertCreated()->json('id');
    }

    private function google(array $extra = []): void
    {
        $row = fn (array $more) => ['campaign' => ['id' => '900', 'name' => 'Pesquisa'], 'segments' => ['date' => '2026-12-01']] + $more;
        $category = fn (string $name, float $count, float $value = 0) => ['campaign' => ['id' => '900', 'name' => 'Pesquisa'], 'segments' => ['date' => '2026-12-01', 'conversionActionCategory' => $name], 'metrics' => ['conversions' => $count, 'conversionsValue' => $value]];

        Http::fake($extra + [
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'ACESSO', 'refresh_token' => 'RENOVACAO-secreta', 'expires_in' => 3599]),
            'googleads.googleapis.com/v26/customers:listAccessibleCustomers' => Http::response(['resourceNames' => ['customers/1112223333']]),
            'googleads.googleapis.com/v26/customers/*' => function ($request) use ($row, $category) {
                $query = $request['query'];

                return Http::response([['results' => match (true) {
                    str_contains($query, 'customer_client') => [
                        ['customerClient' => ['id' => '1112223333', 'descriptiveName' => 'Agência', 'manager' => true]],
                        ['customerClient' => ['id' => '4445556666', 'descriptiveName' => 'Padaria Google', 'currencyCode' => 'BRL']],
                    ],
                    str_contains($query, 'conversion_action_category') => [$category('SUBMIT_LEAD_FORM', 3), $category('PAGE_VIEW', 5), $category('PURCHASE', 2, 150)],
                    default => [$row(['customer' => ['currencyCode' => 'BRL'], 'metrics' => ['costMicros' => '12500000', 'impressions' => '1000', 'clicks' => '40']])],
                }]]);
            },
        ]);
    }

    private function connect(): void
    {
        $this->putJson('/api/integrations/google', ['client_id' => '123-abc.apps.googleusercontent.com', 'client_secret' => self::SECRET, 'sync_every' => 24])->assertNoContent();
        $url = $this->postJson('/api/integrations/google/authorize')->assertOk()->json('url');
        parse_str(parse_url($url, PHP_URL_QUERY), $query);
        $this->assertSame('offline', $query['access_type']);
        $this->get('/api/integrations/google/callback?code=abc&state='.$query['state'])->assertRedirect('/integracoes?google=ok');
    }

    public function test_conecta_guarda_cifrado_e_nunca_devolve_segredos(): void
    {
        $this->scenario();
        $this->google();
        $this->connect();

        $stored = DB::table('google_settings')->first();
        $this->assertStringNotContainsString(self::SECRET, $stored->client_secret);
        $this->assertStringNotContainsString('RENOVACAO', $stored->refresh_token);
        $body = $this->getJson('/api/integrations/google')->assertOk()->assertJsonPath('settings.connected', true)->getContent();
        $this->assertStringNotContainsString(self::SECRET, $body);
        $this->assertStringNotContainsString('RENOVACAO', $body);
    }

    public function test_retorno_com_state_errado_nao_conecta(): void
    {
        $this->scenario();
        $this->google();
        $this->putJson('/api/integrations/google', ['client_id' => '123-abc.apps.googleusercontent.com', 'client_secret' => self::SECRET, 'sync_every' => 24])->assertNoContent();
        $this->postJson('/api/integrations/google/authorize')->assertOk();

        $this->get('/api/integrations/google/callback?code=abc&state=outro')->assertRedirect('/integracoes?google=expirado');
        $this->assertNull(DB::table('google_settings')->value('refresh_token'));
    }

    public function test_vincula_conta_e_importa_resultados_sem_duplicar(): void
    {
        $client = $this->scenario();
        $this->google();
        $this->connect();

        $this->getJson('/api/integrations/google/accounts')->assertOk()->assertJsonCount(1, 'accounts')->assertJsonPath('accounts.0.name', 'Padaria Google');
        $this->putJson('/api/integrations/google/account', ['client_id' => $client, 'external_id' => '4445556666', 'lead_event' => 'category'])->assertNoContent();
        $account = AdAccount::sole();
        $this->assertSame('1112223333', $account->login_id);

        foreach (range(1, 2) as $i) {
            $this->postJson("/api/traffic/accounts/{$account->id}/sync", ['from' => '2026-12-01', 'to' => '2026-12-07'])->assertOk()->assertJsonPath('rows', 1);
        }
        $metric = AdMetric::sole();
        $this->assertEquals(12.5, (float) $metric->spend);
        $this->assertEquals(3, (float) $metric->leads);
        $this->assertEquals(2, (float) $metric->sales);
        $this->assertEquals(150, (float) $metric->revenue);
        Http::assertSent(fn ($r) => str_contains($r->url(), '4445556666/googleAds:searchStream') && $r->hasHeader('login-customer-id', '1112223333'));

        // "Todas as conversões" soma também as que não são de lead, menos compras.
        $account->forceFill(['lead_event' => 'all'])->save();
        app(AdSync::class)->account($account, now()->toImmutable()->setDate(2026, 12, 1), now()->toImmutable()->setDate(2026, 12, 7));
        $this->assertEquals(8, (float) AdMetric::sole()->leads);
    }

    public function test_vincular_usa_a_lista_exibida_mesmo_se_o_google_falhar_depois(): void
    {
        $client = $this->scenario();
        $calls = 0;
        $this->google(['googleads.googleapis.com/v26/customers/1112223333/*' => function () use (&$calls) {
            return ++$calls === 1
                ? Http::response([['results' => [['customerClient' => ['id' => '4445556666', 'descriptiveName' => 'Padaria Google']]]]])
                : Http::response([['error' => ['message' => 'Falha passageira']]], 503);
        }]);
        $this->connect();
        $this->getJson('/api/integrations/google/accounts')->assertOk()->assertJsonCount(1, 'accounts');

        $this->putJson('/api/integrations/google/account', ['client_id' => $client, 'external_id' => '4445556666', 'lead_event' => 'all'])->assertNoContent();
        // Conta fora da lista: consulta de novo e mostra o motivo do Google.
        $this->putJson('/api/integrations/google/account', ['client_id' => $client, 'external_id' => '9998887777', 'lead_event' => 'all'])->assertStatus(422)->assertSee('Falha passageira');
    }

    public function test_gestor_ia_analisa_a_conta_e_guarda_o_resultado(): void
    {
        $client = $this->scenario();
        $answer = ['resumo' => 'Conta estável.', 'diagnostico' => [], 'acoes' => [], 'negativar' => [], 'textos_sugeridos' => [], 'faltou' => [], 'glossario' => []];
        $this->google(['generativelanguage.googleapis.com/*' => Http::response(['candidates' => [['finishReason' => 'STOP', 'content' => ['parts' => [['text' => json_encode($answer)]]]]]])]);
        $this->connect();
        $this->putJson('/api/integrations/google/account', ['client_id' => $client, 'external_id' => '4445556666', 'lead_event' => 'all'])->assertNoContent();
        $id = AdAccount::sole()->id;
        $this->putJson('/api/ai/settings', ['provider' => 'gemini', 'api_key' => 'chave-de-teste-123456789', 'model' => 'gemini-teste', 'monthly_limit' => 5])->assertSuccessful();

        $this->postJson("/api/traffic/accounts/{$id}/coach", ['from' => '2026-12-01', 'to' => '2026-12-07', 'notes' => 'Fale com maria@exemplo.com'])
            ->assertSuccessful()->assertJsonPath('result.resumo', 'Conta estável.')->assertJsonPath('from', '2026-12-01');
        $this->getJson("/api/traffic/accounts/{$id}/coach")->assertOk()->assertJsonCount(1, 'analyses');
        Http::assertSent(fn ($r) => str_contains($r->url(), 'generativelanguage') && str_contains($r->body(), 'termos_pesquisados'));
    }

    public function test_projeto_sem_acesso_explica_o_que_fazer(): void
    {
        $client = $this->scenario();
        $this->google(['googleads.googleapis.com/v26/customers/4445556666/*' => Http::response([['error' => ['message' => 'The caller does not have permission', 'details' => [['errors' => [['errorCode' => ['authorizationError' => 'CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION']]]]]]]], 403)]);
        $this->connect();
        $this->putJson('/api/integrations/google/account', ['client_id' => $client, 'external_id' => '4445556666', 'lead_event' => 'all'])->assertNoContent();
        $id = AdAccount::sole()->id;

        $this->postJson("/api/traffic/accounts/{$id}/sync")->assertStatus(422)->assertSee('Explorer ou Basic');
        $this->assertStringContainsString('Explorer', AdAccount::sole()->sync_error);
    }

    public function test_sem_permissao_nao_acessa(): void
    {
        [$organization] = $this->agency();
        $this->actingAs($this->member($organization, 'manager')[0]);

        $this->getJson('/api/integrations/google')->assertForbidden();
        $this->putJson('/api/integrations/google', ['client_id' => 'x.apps.googleusercontent.com', 'client_secret' => self::SECRET, 'sync_every' => 0])->assertForbidden();
    }
}
