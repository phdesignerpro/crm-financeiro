<?php

namespace Tests\Unit;

use App\Services\TrafficInsights;
use PHPUnit\Framework\TestCase;

class TrafficInsightsTest extends TestCase
{
    private function metrics(array $values = []): array
    {
        return $values + ['spend' => 0, 'impressions' => 0, 'clicks' => 0, 'leads' => 0, 'ctr' => null, 'cpl' => null, 'roas' => null];
    }

    private function titles(array $items): string
    {
        return implode(' | ', array_column($items, 'title'));
    }

    public function test_sem_investimento_nao_ha_analise(): void
    {
        $this->assertSame([], (new TrafficInsights)->build($this->metrics(), $this->metrics(), []));
    }

    public function test_aponta_alta_de_cpl_campanha_sem_lead_e_melhor_campanha(): void
    {
        $campaign = fn (string $name, float $spend, int $leads) => $this->metrics(['name' => $name, 'spend' => $spend, 'leads' => $leads, 'cpl' => $leads ? $spend / $leads : null, 'target' => null]);
        $items = (new TrafficInsights)->build(
            $this->metrics(['spend' => 300.0, 'impressions' => 20000, 'clicks' => 150, 'leads' => 20, 'ctr' => 0.75, 'cpl' => 15.0]),
            $this->metrics(['spend' => 200.0, 'leads' => 20, 'ctr' => 1.5, 'cpl' => 10.0]),
            [$campaign('Boa', 100.0, 16), $campaign('Cara', 120.0, 4), $campaign('Parada', 80.0, 0)],
        );
        $titles = $this->titles($items);

        foreach (['Custo por lead subiu 50%', 'CTR caiu 50%', '"Parada" gastou sem gerar lead', '"Cara" está cara', 'Melhor campanha: "Boa"', 'Poucos cliques', 'Sem meta'] as $expected) {
            $this->assertStringContainsString($expected, $titles);
        }
        $this->assertSame('warn', $items[0]['tone']);
    }
}
