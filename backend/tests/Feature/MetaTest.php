<?php

namespace Tests\Feature;

use App\Models\AdAccount;
use App\Models\AdCampaign;
use App\Models\AdMetric;
use App\Models\SocialPost;
use App\Models\SocialPublication;
use App\Services\Meta\AdSync;
use App\Services\Meta\Publisher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MetaTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'EAAtesttoken000000000000000000000000';

    private function scenario(): array
    {
        [$organization, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->postJson('/api/clients', ['trade_name' => 'Padaria', 'status' => 'active'])->assertCreated()->json('id');

        return [$owner, $organization, $client];
    }

    private function graph(array $extra = []): void
    {
        Http::fake($extra + [
            'graph.facebook.com/v27.0/me/accounts*' => Http::response(['data' => [['id' => '111', 'name' => 'Padaria', 'access_token' => 'PAGETOKEN-secreto', 'instagram_business_account' => ['id' => '222', 'username' => 'padaria']]]]),
            'graph.facebook.com/v27.0/me/adaccounts*' => Http::response(['data' => [['account_id' => '123456', 'name' => 'Padaria Ads', 'currency' => 'BRL']]]),
            'graph.facebook.com/v27.0/me*' => Http::response(['name' => 'PH Growth']),
        ]);
    }

    private function connect(int $client): void
    {
        $this->putJson('/api/integrations/meta', ['token' => self::TOKEN, 'app_secret' => str_repeat('a', 32), 'sync_every' => 24])->assertNoContent();
        $this->putJson('/api/integrations/meta/page', ['client_id' => $client, 'page_id' => '111'])->assertNoContent();
    }

    public function test_tokens_cifrados_e_nunca_devolvidos(): void
    {
        [, , $client] = $this->scenario();
        $this->graph();
        $this->connect($client);

        $this->assertStringNotContainsString(self::TOKEN, DB::table('meta_settings')->value('token'));
        $this->assertStringNotContainsString('PAGETOKEN', DB::table('social_channels')->value('page_token'));
        foreach (['/api/integrations', '/api/integrations/meta/assets'] as $url) {
            $body = $this->getJson($url)->assertOk()->getContent();
            $this->assertStringNotContainsString(self::TOKEN, $body);
            $this->assertStringNotContainsString('PAGETOKEN', $body);
        }
        Http::assertSent(fn ($r) => str_contains($r->url(), 'appsecret_proof='.hash_hmac('sha256', self::TOKEN, str_repeat('a', 32))));
    }

    public function test_erro_de_conexao_nao_expoe_token(): void
    {
        $this->scenario();
        Http::fake(fn () => throw new ConnectionException('cURL error for https://graph.facebook.com/?access_token='.self::TOKEN));

        $response = $this->putJson('/api/integrations/meta', ['token' => self::TOKEN, 'sync_every' => 24])->assertUnprocessable();
        $this->assertStringNotContainsString(self::TOKEN, $response->getContent());
    }

    public function test_sincroniza_campanhas_sem_duplicar(): void
    {
        [, , $client] = $this->scenario();
        $row = fn (string $spend) => ['campaign_id' => '900', 'campaign_name' => 'Delivery', 'date_start' => now()->toDateString(), 'account_currency' => 'BRL', 'spend' => $spend, 'impressions' => '1000', 'inline_link_clicks' => '50',
            'actions' => [['action_type' => 'lead', 'value' => '4'], ['action_type' => 'onsite_conversion.messaging_conversation_started_7d', 'value' => '9'], ['action_type' => 'omni_purchase', 'value' => '2']],
            'action_values' => [['action_type' => 'omni_purchase', 'value' => '150.50']]];
        $this->graph(['graph.facebook.com/v27.0/act_123456/insights*' => Http::sequence()->push(['data' => [$row('10.00')]])->push(['data' => [$row('12.50')]])
            ->push(['error' => ['message' => 'Sem permissão', 'code' => 200]], 403)]);
        $this->connect($client);
        $this->putJson('/api/integrations/meta/account', ['client_id' => $client, 'external_id' => '123456', 'name' => 'Padaria Ads', 'lead_event' => 'message'])->assertNoContent();
        $account = AdAccount::sole();

        $this->postJson("/api/traffic/accounts/{$account->id}/sync")->assertOk()->assertJson(['rows' => 1]);
        $this->postJson("/api/traffic/accounts/{$account->id}/sync", ['from' => now()->subDays(29)->toDateString(), 'to' => now()->toDateString()])->assertOk();

        $this->assertSame(1, AdCampaign::count());
        $metric = AdMetric::sole();
        $this->assertEquals([12.5, 9, 2, 150.5, 50], [(float) $metric->spend, (int) $metric->leads, (int) $metric->sales, (float) $metric->revenue, (int) $metric->clicks]);

        $this->postJson("/api/traffic/accounts/{$account->id}/sync")->assertUnprocessable();
        $this->assertStringContainsString('Sem permissão', $account->refresh()->sync_error);
        // Recém tentada: o cron não insiste.
        app(AdSync::class)->syncDue();
        Http::assertSentCount(5);
    }

    private function approvedPost(int $client, array $data = []): SocialPost
    {
        Storage::fake('local');
        $asset = $this->post('/api/social/assets', ['client_id' => $client, 'file' => UploadedFile::fake()->image('arte.png', 1080, 1080)], ['Accept' => 'application/json'])->assertCreated()->json('id');
        $id = $this->postJson('/api/social/posts', $data + ['client_id' => $client, 'title' => 'Promo', 'caption' => 'Venha', 'platforms' => ['instagram', 'facebook'], 'format' => 'feed',
            'scheduled_at' => now('America/Sao_Paulo')->addMinutes(10)->format('Y-m-d\TH:i'), 'asset_ids' => [$asset]])->assertCreated()->json('id');
        $this->postJson("/api/social/posts/{$id}/status", ['status' => 'approved'])->assertOk();

        return SocialPost::findOrFail($id);
    }

    public function test_publica_uma_unica_vez_no_horario(): void
    {
        [, , $client] = $this->scenario();
        $this->graph([
            'graph.facebook.com/v27.0/222/media_publish' => Http::response(['id' => 'ig-1']),
            'graph.facebook.com/v27.0/222/media' => Http::response(['id' => 'container-1']),
            'graph.facebook.com/v27.0/container-1*' => Http::sequence()->push(['status_code' => 'IN_PROGRESS'])->push(['status_code' => 'FINISHED']),
            'graph.facebook.com/v27.0/ig-1*' => Http::response(['permalink' => 'https://www.instagram.com/p/x']),
            'graph.facebook.com/v27.0/111/photos' => Http::response(['id' => '5', 'post_id' => '111_5']),
        ]);
        $this->connect($client);
        $post = $this->approvedPost($client);
        $this->postJson("/api/social/posts/{$post->id}/schedule")->assertOk()->assertJsonPath('auto_publish', true);

        app(Publisher::class)->publishDue();
        $this->assertSame(0, SocialPublication::where('status', 'done')->count(), 'antes do horário');

        $this->travel(15)->minutes();
        app(Publisher::class)->publishDue();
        $this->assertSame('processing', SocialPublication::where('platform', 'instagram')->value('status'));
        app(Publisher::class)->publishDue();
        app(Publisher::class)->publishDue();

        $post->refresh();
        $this->assertSame('published', $post->status);
        $this->assertNotNull($post->published_url);
        // 2 na conexão, 1 mídia, 2 consultas, publicar, link e 1 foto no Facebook.
        Http::assertSentCount(8);

        // O arquivo enviado à Meta vai como JPEG, por endereço assinado.
        $url = collect(Http::recorded())->map(fn ($pair) => $pair[0])->first(fn ($r) => str_ends_with($r->url(), '222/media'))['image_url'];
        auth()->logout();
        $this->assertNull(parse_url($url, PHP_URL_QUERY));
        $path = parse_url($url, PHP_URL_PATH);
        // Parâmetros acrescentados pela CDN não invalidam o endereço.
        $this->get($path.'?w=100')->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->get(str_replace('/imagem.jpg', '0/imagem.jpg', $path))->assertNotFound();
        $this->get(preg_replace('#/media/(\d+)/#', '/media/999/', $path))->assertForbidden();
        $this->travel(4)->hours();
        $this->get($path)->assertForbidden();
    }

    public function test_apaga_das_redes_e_mantem_o_que_falhou(): void
    {
        [, , $client] = $this->scenario();
        $this->graph([
            'graph.facebook.com/v27.0/111_5*' => Http::response(['success' => true]),
            'graph.facebook.com/v27.0/ig-1*' => Http::sequence()->push(['error' => ['message' => 'Sem permissão', 'code' => 10]], 403)->push(['success' => true]),
        ]);
        $this->connect($client);
        $post = $this->approvedPost($client);
        $post->forceFill(['status' => 'published', 'published_url' => 'https://www.facebook.com/111_5'])->save();
        foreach (['facebook' => '111_5', 'instagram' => 'ig-1'] as $platform => $id) {
            SocialPublication::create(['post_id' => $post->id, 'platform' => $platform, 'status' => 'done', 'external_id' => $id]);
        }

        $this->deleteJson("/api/social/posts/{$post->id}/publications")->assertUnprocessable();
        $this->assertSame(['instagram'], SocialPublication::pluck('platform')->all());
        $this->assertSame('published', $post->refresh()->status);

        $this->deleteJson("/api/social/posts/{$post->id}/publications")->assertOk()->assertJsonPath('status', 'approved')->assertJsonPath('published_url', null);
        $this->assertSame(0, SocialPublication::count());
        Http::assertSent(fn ($r) => $r->method() === 'DELETE' && str_contains($r->url(), 'access_token=PAGETOKEN-secreto'));
        $this->deleteJson("/api/social/posts/{$post->id}/publications")->assertUnprocessable();
    }

    public function test_falha_nao_repete_e_edicao_cancela(): void
    {
        [, , $client] = $this->scenario();
        $this->graph(['graph.facebook.com/v27.0/111/photos' => Http::response(['error' => ['message' => 'Erro interno']], 500)]);
        $this->connect($client);
        $post = $this->approvedPost($client, ['platforms' => ['facebook']]);
        $this->postJson("/api/social/posts/{$post->id}/schedule")->assertOk();

        $this->travel(15)->minutes();
        app(Publisher::class)->publishDue();
        app(Publisher::class)->publishDue();
        $publication = SocialPublication::sole();
        $this->assertSame('failed', $publication->status);
        $this->assertStringContainsString('Confira na rede', $publication->error);
        Http::assertSentCount(3);

        // Mudar o conteúdo derruba a aprovação e a publicação automática.
        $data = $post->only('client_id', 'title', 'format', 'platforms') + ['caption' => 'Outro texto', 'asset_ids' => $post->assets()->pluck('social_assets.id')->all(), 'scheduled_at' => now('America/Sao_Paulo')->addHour()->format('Y-m-d\TH:i')];
        $this->putJson("/api/social/posts/{$post->id}", $data)->assertOk()->assertJsonPath('status', 'review')->assertJsonPath('auto_publish', false);
        $this->assertSame(0, SocialPublication::count());
        $this->postJson("/api/social/posts/{$post->id}/schedule")->assertUnprocessable();
    }

    public function test_integracoes_exigem_permissao_e_sao_isoladas(): void
    {
        [, $organization, $client] = $this->scenario();
        $this->graph();
        $this->connect($client);
        $this->actingAs($this->member($organization, 'manager')[0]);
        $this->getJson('/api/integrations')->assertForbidden();

        [, $other] = $this->agency('Agência B');
        $this->actingAs($other);
        $this->getJson('/api/integrations')->assertOk()->assertJsonPath('meta', null)->assertJsonPath('channels', []);
        $this->putJson('/api/integrations/meta/page', ['client_id' => $client, 'page_id' => '111'])->assertNotFound();
    }
}
