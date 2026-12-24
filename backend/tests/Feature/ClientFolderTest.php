<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ClientFolderTest extends TestCase
{
    use RefreshDatabase;

    public function test_links_de_pasta_so_https_e_isolados_por_agencia(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica', 'status' => 'active'])->assertCreated()->json('id');
        $url = 'https://drive.google.com/drive/folders/abc';

        $this->postJson("/api/clients/{$client}/folders", ['name' => 'Materiais', 'url' => 'javascript:alert(1)'])->assertStatus(422);
        $this->postJson("/api/clients/{$client}/folders", ['name' => 'Materiais', 'url' => 'http://exemplo.test'])->assertStatus(422);
        $id = $this->postJson("/api/clients/{$client}/folders", ['name' => 'Materiais', 'url' => $url])->assertCreated()->json('id');
        $this->postJson("/api/clients/{$client}/folders", ['name' => 'Materiais', 'url' => $url])->assertStatus(422);
        $this->patchJson("/api/clients/{$client}/folders/{$id}", ['name' => 'Materiais', 'url' => $url.'2'])->assertOk();
        $this->getJson("/api/clients/{$client}/folders")->assertJsonPath('0.url', $url.'2');

        [, $other] = $this->agency();
        $this->actingAs($other)->getJson("/api/clients/{$client}/folders")->assertNotFound();
    }
}
