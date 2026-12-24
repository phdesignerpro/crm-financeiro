<?php

namespace Tests\Unit;

use App\Services\WeeklyReport;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\TestCase;

class WeeklyReportTest extends TestCase
{
    private function text(array $now, array $old, string $kind = 'message'): string
    {
        return (new WeeklyReport)->text(
            [['platform' => 'meta', 'kind' => $kind, 'totals' => $now, 'previous' => $old, 'campaigns' => []]],
            CarbonImmutable::parse('2026-12-01'), CarbonImmutable::parse('2026-12-07'),
        );
    }

    public function test_formato_da_agencia_com_comparacao_e_analise(): void
    {
        $text = $this->text(['spend' => 498.12, 'leads' => 98, 'cpl' => 5.08], ['spend' => 450.0, 'leads' => 80, 'cpl' => 5.63]);

        foreach ([
            'Relatório de Desempenho - Meta', 'Período Analisado: 01/12 a 07/12', '💰 Valor Investido: R$ 498,12',
            '💬 Total de Conversas Iniciadas: 98', '📉 Custo por Conversa Iniciada: R$ 5,08', '(24/11 a 30/11)',
            '80 → 98 (▲ 22,5%)', 'R$ 5,63 → R$ 5,08 (▼ 9,8%)', 'melhora no custo por conversa', 'Foram 18 conversas a mais', 'Sigo otimizando',
        ] as $expected) {
            $this->assertStringContainsString($expected, $text);
        }
    }

    public function test_sugestao_vem_das_campanhas_e_ia_substitui_a_analise(): void
    {
        $campaign = fn (string $name, float $spend, int $leads) => ['name' => $name, 'spend' => $spend, 'leads' => $leads, 'cpl' => $leads ? $spend / $leads : null];
        $section = ['platform' => 'meta', 'kind' => 'message', 'totals' => ['spend' => 300.0, 'leads' => 14, 'cpl' => 21.43], 'previous' => ['spend' => 300.0, 'leads' => 30, 'cpl' => 10.0],
            'campaigns' => [$campaign('Boa', 100.0, 12), $campaign('Cara', 120.0, 2), $campaign('Parada', 80.0, 0)]];
        [$from, $to] = [CarbonImmutable::parse('2026-12-01'), CarbonImmutable::parse('2026-12-07')];

        $rules = (new WeeklyReport)->text([$section], $from, $to);
        $this->assertStringContainsString('Revisar a campanha "Parada"', $rules);
        $this->assertStringContainsString('Passar parte da verba de "Cara"', $rules);

        $ai = (new WeeklyReport)->text([$section], $from, $to, ['analise' => 'Texto da IA.', 'proximos_passos' => ['Passo um.']]);
        $this->assertStringContainsString("📝 *Análise:* Texto da IA.\n\n🔧 *Próximos passos:*\n• Passo um.", $ai);
        $this->assertStringNotContainsString('Parada', $ai);
    }

    public function test_periodo_de_comparacao_escolhido(): void
    {
        $section = ['platform' => 'meta', 'kind' => 'message', 'totals' => ['spend' => 100.0, 'leads' => 20, 'cpl' => 5.0], 'previous' => ['spend' => 400.0, 'leads' => 40, 'cpl' => 10.0], 'campaigns' => []];
        $text = (new WeeklyReport)->text([$section], CarbonImmutable::parse('2026-12-01'), CarbonImmutable::parse('2026-12-07'), null,
            [CarbonImmutable::parse('2026-11-01'), CarbonImmutable::parse('2026-11-30')]);

        foreach (['Comparação com o período comparado* (01/11 a 30/11)', 'em relação ao período comparado', 'durações diferentes (7 e 30 dias)'] as $expected) {
            $this->assertStringContainsString($expected, $text);
        }
    }

    public function test_semana_pior_e_sem_base_de_comparacao(): void
    {
        $worse = $this->text(['spend' => 100.0, 'leads' => 5, 'cpl' => 20.0], ['spend' => 100.0, 'leads' => 10, 'cpl' => 10.0], 'form');
        $this->assertStringContainsString('O custo por lead subiu 100%', $worse);
        $this->assertStringContainsString('Total de Leads: 5', $worse);

        $first = $this->text(['spend' => 100.0, 'leads' => 0, 'cpl' => null], ['spend' => 0.0, 'leads' => 0, 'cpl' => null]);
        $this->assertStringContainsString('não há dados da semana anterior para comparar', $first);
    }
}
