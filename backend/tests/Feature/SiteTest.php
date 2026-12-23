<?php

namespace Tests\Feature;

use App\Services\SiteMonitor;
use App\Services\SiteProbe;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SiteTest extends TestCase
{
    use RefreshDatabase;

    private function probe(?int &$status): void
    {
        $this->app->instance(SiteProbe::class, new class($status) extends SiteProbe
        {
            public function __construct(private ?int &$status) {}

            public function check(string $url): array
            {
                return ['status' => $this->status, 'ms' => 100, 'error' => null, 'ssl_expires_on' => null];
            }
        });
    }

    private function site(array $data = []): int
    {
        $client = $this->postJson('/api/clients', ['trade_name' => 'Ótica '.uniqid(), 'status' => 'active'])->json('id');

        return $this->postJson('/api/sites', $data + ['client_id' => $client, 'name' => 'Site', 'url' => 'https://exemplo.com.br', 'type' => 'site', 'monitor' => true])
            ->assertCreated()->json('id');
    }

    public function test_alerta_apos_duas_falhas_e_aviso_de_retorno(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $status = 500;
        $this->probe($status);
        $site = $this->site();

        $this->postJson("/api/sites/{$site}/check")->assertOk()->assertJsonPath('state', 'failing');
        $this->assertDatabaseCount('notices', 0);
        $this->postJson("/api/sites/{$site}/check")->assertJsonPath('state', 'down');
        $this->postJson("/api/sites/{$site}/check");
        $this->assertDatabaseCount('notices', 1);
        $this->getJson('/api/dashboard')->assertJsonPath('sites.down', 1);

        $status = 200;
        $this->travel(31)->minutes();
        $this->assertSame(1, app(SiteMonitor::class)->checkDue());
        $this->getJson("/api/sites/{$site}")->assertJsonPath('state', 'up');
        $this->assertDatabaseHas('notices', ['title' => 'Site voltou ao ar: Site']);
        $this->assertSame(0, app(SiteMonitor::class)->checkDue());
    }

    public function test_vencimento_avisa_uma_vez_por_prazo_e_renova(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $site = $this->site();
        $this->travelTo('2027-03-01 12:00:00');
        $this->postJson("/api/sites/{$site}/renewals", ['kind' => 'domain', 'due_date' => '2027-03-20', 'period_months' => 12])->assertNoContent();

        app(SiteMonitor::class)->reminders();
        app(SiteMonitor::class)->reminders();
        $this->assertDatabaseCount('notices', 1);
        $this->assertDatabaseHas('notices', ['title' => 'Domínio de Site vence em 19 dias']);
        $this->travelTo('2027-03-15 12:00:00');
        app(SiteMonitor::class)->reminders();
        $this->assertDatabaseCount('notices', 2);

        $renewal = $this->getJson("/api/sites/{$site}")->json('renewals.0.id');
        $this->postJson("/api/sites/renewals/{$renewal}/renew")->assertNoContent();
        $this->getJson("/api/sites/{$site}")->assertJsonPath('renewals.0.due_date', '2028-03-20')->assertJsonCount(1, 'logs');
    }

    public function test_monitor_recusa_enderecos_internos(): void
    {
        $probe = new SiteProbe;

        foreach (['http://127.0.0.1/', 'http://localhost/', 'http://10.0.0.5/', 'http://169.254.169.254/latest', 'http://100.64.0.1/', 'http://8.8.8.8:8080/', 'ftp://8.8.8.8/'] as $url) {
            $this->assertSame('Endereço não permitido.', $probe->check($url)['error'], $url);
        }
    }

    public function test_senha_no_endereco_e_isolamento(): void
    {
        [, $ownerA] = $this->agency('A');
        [, $ownerB] = $this->agency('B');
        $this->actingAs($ownerA);
        $site = $this->site();
        $this->postJson('/api/sites', ['client_id' => $this->getJson("/api/sites/{$site}")->json('client_id'), 'name' => 'X', 'url' => 'https://u:p@exemplo.com', 'type' => 'site', 'monitor' => false])->assertStatus(422);

        $this->actingAs($ownerB);
        $this->getJson("/api/sites/{$site}")->assertNotFound();
        $this->getJson('/api/sites')->assertJsonCount(0, 'sites');
    }
}
