<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SocialTest extends TestCase
{
    use RefreshDatabase;

    private function client(string $name = 'Ótica'): int
    {
        return $this->postJson('/api/clients', ['trade_name' => $name, 'status' => 'active'])->assertCreated()->json('id');
    }

    private function asset(int $client): int
    {
        return $this->post('/api/social/assets', ['client_id' => $client, 'file' => UploadedFile::fake()->image('arte.png', 10, 10)], ['Accept' => 'application/json'])
            ->assertCreated()->json('id');
    }

    private function payload(int $client, array $data = []): array
    {
        return $data + ['client_id' => $client, 'title' => 'Promo', 'caption' => 'Legenda', 'platforms' => ['instagram'], 'format' => 'feed', 'scheduled_at' => '2027-03-10T09:30', 'asset_ids' => []];
    }

    private function newPost(int $client, array $data = []): int
    {
        return $this->postJson('/api/social/posts', $this->payload($client, $data))->assertCreated()->json('id');
    }

    private function link(int $client): string
    {
        $url = $this->postJson('/api/social/links', ['client_id' => $client, 'days' => 30])->assertCreated()->json('url');

        return substr($url, strpos($url, '#') + 1);
    }

    public function test_horario_no_fuso_da_agencia_e_edicao_invalida_aprovacao(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->client();
        $post = $this->newPost($client);
        $this->assertSame('2027-03-10 12:30:00', DB::table('social_posts')->value('scheduled_at'));

        $this->postJson("/api/social/posts/{$post}/status", ['status' => 'approved'])->assertJsonPath('status', 'approved');
        $this->patchJson("/api/social/posts/{$post}", $this->payload($client, ['scheduled_at' => '2027-03-11T10:00']))->assertJsonPath('status', 'approved');
        $this->patchJson("/api/social/posts/{$post}", $this->payload($client, ['caption' => 'Outra']))->assertJsonPath('status', 'review')->assertJsonPath('approved_by', null);
        $this->postJson("/api/social/posts/{$post}/status", ['status' => 'published', 'published_url' => 'https://instagram.com/p/x'])->assertOk();
        $this->patchJson("/api/social/posts/{$post}", $this->payload($client))->assertStatus(422);
    }

    public function test_cliente_aprova_pelo_link_sem_ver_dados_internos(): void
    {
        Storage::fake('local');
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->client();
        $asset = $this->asset($client);
        $post = $this->newPost($client, ['asset_ids' => [$asset]]);
        $draft = $this->newPost($client, ['title' => 'Rascunho secreto']);
        $this->postJson("/api/social/posts/{$post}/comments", ['body' => 'Nota interna'])->assertNoContent();
        $this->postJson("/api/social/posts/{$post}/status", ['status' => 'client'])->assertOk();
        $token = $this->link($client);
        $this->assertStringNotContainsString($token, (string) DB::table('social_approval_links')->value('token_hash'));
        $this->app['auth']->forgetGuards();

        $data = $this->postJson('/api/approval/lookup', ['token' => $token])->assertOk()->assertJsonCount(1, 'posts');
        $this->assertStringNotContainsString('Nota interna', $data->getContent());
        $url = $data->json('posts.0.assets.0.url');
        $this->get($url)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->get(str_replace("assets/{$asset}", 'assets/999', $url))->assertForbidden();

        $decide = ['token' => $token, 'name' => 'Bia'];
        $this->postJson('/api/approval/decide', $decide + ['post_id' => $draft, 'decision' => 'approve'])->assertStatus(422);
        $this->postJson('/api/approval/decide', $decide + ['post_id' => $post, 'decision' => 'changes'])->assertStatus(422)->assertJsonValidationErrors('comment');
        $this->postJson('/api/approval/decide', $decide + ['post_id' => $post, 'decision' => 'approve'])->assertNoContent();
        $this->postJson('/api/approval/decide', $decide + ['post_id' => $post, 'decision' => 'approve'])->assertStatus(422);

        $this->actingAs($owner);
        $this->getJson("/api/social/posts/{$post}")->assertJsonPath('approved_by', 'Bia (cliente)');
        $this->getJson('/api/notices')->assertJsonPath('unread', 1);
    }

    public function test_link_cancelado_expirado_e_limitado_ao_cliente(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $a = $this->client('A');
        $b = $this->client('B');
        $other = $this->newPost($b);
        $this->postJson("/api/social/posts/{$other}/status", ['status' => 'client']);
        $token = $this->link($a);

        $this->postJson('/api/approval/lookup', ['token' => $token])->assertJsonCount(0, 'posts');
        $this->postJson('/api/approval/decide', ['token' => $token, 'post_id' => $other, 'decision' => 'approve', 'name' => 'x'])->assertNotFound();

        $this->travel(31)->days();
        $this->postJson('/api/approval/lookup', ['token' => $token])->assertNotFound();
        $this->travelBack();

        $id = $this->getJson("/api/social/links?client_id={$a}")->json('0.id');
        $this->deleteJson("/api/social/links/{$id}")->assertNoContent();
        $this->postJson('/api/approval/lookup', ['token' => $token])->assertNotFound();
    }

    public function test_arquivos_de_outro_cliente_e_isolamento(): void
    {
        Storage::fake('local');
        [, $ownerA] = $this->agency('A');
        [, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $one = $this->client('1');
        $two = $this->client('2');
        $asset = $this->asset($one);
        $this->postJson('/api/social/posts', $this->payload($two, ['asset_ids' => [$asset]]))->assertStatus(422);
        $post = $this->newPost($one, ['asset_ids' => [$asset]]);
        $this->deleteJson("/api/social/assets/{$asset}")->assertStatus(422);

        $this->actingAs($ownerB);
        $this->getJson("/api/social/posts/{$post}")->assertNotFound();
        $this->get("/api/social/assets/{$asset}/file", ['Accept' => 'application/json'])->assertNotFound();
        $this->getJson('/api/social/posts')->assertJsonPath('total', 0);
        $this->postJson('/api/social/links', ['client_id' => $one, 'days' => 5])->assertNotFound();
    }
}
