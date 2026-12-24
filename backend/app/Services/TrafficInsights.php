<?php

namespace App\Services;

/**
 * Análise por regras sobre os números do período: sem IA e sem custo.
 * Os limites (CTR 1%, conversão 2%) são referências gerais para chamar atenção, não benchmarks de mercado.
 */
class TrafficInsights
{
    private const MIN_SPEND = 20.0;

    /**
     * @param  list<array>  $campaigns  métricas por campanha, com `name`, `target` e `above_target`
     * @return list<array{tone: string, title: string, detail: string, action: string}>
     */
    public function build(array $totals, array $previous, array $campaigns): array
    {
        if ($totals['spend'] <= 0) {
            return [];
        }
        $items = [];
        $add = function (string $tone, string $title, string $detail, string $action = '') use (&$items) {
            $items[] = compact('tone', 'title', 'detail', 'action');
        };

        $change = fn (string $key) => $totals[$key] !== null && ($previous[$key] ?? 0) > 0 ? ($totals[$key] - $previous[$key]) / $previous[$key] * 100 : null;
        $cpl = $change('cpl');
        if ($cpl !== null && abs($cpl) >= 15) {
            $add($cpl > 0 ? 'warn' : 'good', 'Custo por lead '.($cpl > 0 ? 'subiu ' : 'caiu ').$this->number(abs($cpl), 0).'%',
                "De {$this->money($previous['cpl'])} para {$this->money($totals['cpl'])} em relação ao período comparado.",
                $cpl > 0 ? 'Veja quais campanhas encareceram e teste novos criativos ou públicos.' : 'Registre em Otimizações o que mudou, para repetir.');
        }
        $ctr = $change('ctr');
        if ($ctr !== null && $ctr <= -20) {
            $add('warn', 'CTR caiu '.$this->number(abs($ctr), 0).'%', "De {$this->number($previous['ctr'])}% para {$this->number($totals['ctr'])}%.", 'Sinal comum de criativo cansado: renove as peças.');
        }

        $average = $totals['cpl'];
        foreach ($campaigns as $c) {
            if ($c['leads'] == 0 && $c['spend'] >= max(self::MIN_SPEND, $c['target'] ?? $average ?? 0)) {
                $add('warn', "\"{$c['name']}\" gastou sem gerar lead", "{$this->money($c['spend'])} investidos e nenhum lead no período.", 'Confira formulário, link e conversões; se estiver tudo certo, avalie pausar.');
            } elseif ($average !== null && $c['cpl'] !== null && $c['cpl'] >= $average * 1.5 && $c['spend'] >= self::MIN_SPEND) {
                $add('warn', "\"{$c['name']}\" está cara", "Custo por lead de {$this->money($c['cpl'])}, contra média de {$this->money($average)}.", 'Reduza a verba ou ajuste público e criativo.');
            } elseif ($c['target'] !== null && $c['cpl'] !== null && $c['cpl'] > $c['target']) {
                $add('warn', "\"{$c['name']}\" acima da meta de CPL", "{$this->money($c['cpl'])}, com meta de {$this->money($c['target'])}.", 'Acompanhe nos próximos dias antes de aumentar a verba.');
            }
        }

        $ranked = array_values(array_filter($campaigns, fn ($c) => $c['cpl'] !== null && $c['leads'] >= 3));
        usort($ranked, fn ($a, $b) => $a['cpl'] <=> $b['cpl']);
        if (count($ranked) > 1 && $ranked[0]['cpl'] < $average) {
            $add('good', "Melhor campanha: \"{$ranked[0]['name']}\"", "{$this->number($ranked[0]['leads'], 0)} leads a {$this->money($ranked[0]['cpl'])} cada.", 'Candidata a receber mais verba, aos poucos.');
        }

        if (count($campaigns) >= 3) {
            $top = collect($campaigns)->sortByDesc('spend')->first();
            $share = $top['spend'] / $totals['spend'] * 100;
            if ($share >= 70) {
                $add('info', 'Verba concentrada em uma campanha', "\"{$top['name']}\" usa {$this->number($share, 0)}% do investimento.", 'Mantenha um teste paralelo para não depender de uma só.');
            }
        }

        if ($totals['impressions'] >= 1000 && $totals['ctr'] !== null && $totals['ctr'] < 1) {
            $add('warn', 'Poucos cliques para o volume de exibições', "CTR de {$this->number($totals['ctr'])}% (referência geral: a partir de 1%).", 'Teste chamadas e imagens diferentes.');
        }
        if ($totals['clicks'] >= 100 && $totals['leads'] > 0 && $totals['leads'] / $totals['clicks'] < 0.02) {
            $add('warn', 'Muitos cliques e poucos leads', "Só {$this->number($totals['leads'] / $totals['clicks'] * 100)}% dos cliques viraram lead.", 'Revise a página de destino ou o atendimento.');
        }
        if ($totals['roas'] !== null && $totals['roas'] < 1) {
            $add('warn', 'Vendas não cobrem o investimento', "ROAS de {$this->number($totals['roas'])}x no período.", 'Confira se todas as vendas estão sendo registradas.');
        }
        if ($totals['leads'] > 0 && $totals['leads'] < 15) {
            $add('info', 'Amostra pequena', "Com {$this->number($totals['leads'], 0)} leads, uma variação pode ser acaso.", 'Espere mais resultados antes de decisões grandes.');
        }
        if ($campaigns && ! array_filter($campaigns, fn ($c) => $c['target'] !== null)) {
            $add('info', 'Sem meta de custo por lead', 'Com uma meta, o sistema avisa quando uma campanha passar do limite.', 'Cadastre em Contas, no botão Editar.');
        }

        $order = ['warn' => 0, 'good' => 1, 'info' => 2];
        usort($items, fn ($a, $b) => $order[$a['tone']] <=> $order[$b['tone']]);

        return $items;
    }

    private function money(float|int|null $value): string
    {
        return 'R$ '.number_format((float) $value, 2, ',', '.');
    }

    private function number(float|int|null $value, int $decimals = 2): string
    {
        return number_format((float) $value, $decimals, ',', '.');
    }
}
