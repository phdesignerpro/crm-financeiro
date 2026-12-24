<?php

namespace App\Services;

use Carbon\CarbonImmutable;

/**
 * Texto do relatório que a agência envia ao cliente (formato de mensagem de WhatsApp),
 * com comparação ao período anterior e análise por regras. O texto pode ser editado antes do envio.
 */
class WeeklyReport
{
    private const KINDS = [
        'message' => ['total' => 'Total de Conversas Iniciadas', 'cost' => 'Custo por Conversa Iniciada', 'one' => 'conversa', 'many' => 'conversas'],
        'form' => ['total' => 'Total de Leads', 'cost' => 'Custo por Lead', 'one' => 'lead', 'many' => 'leads'],
        'both' => ['total' => 'Total de Contatos (conversas e cadastros)', 'cost' => 'Custo por Contato', 'one' => 'contato', 'many' => 'contatos'],
    ];

    private const PLATFORMS = ['meta' => ['Meta', '🔵 Meta Ads'], 'google' => ['Google', '🟢 Google Ads']];

    /**
     * @param  list<array{platform: string, kind: string, totals: array, previous: array, campaigns: list<array>}>  $sections
     * @param  array{analise: string, proximos_passos: list<string>}|null  $ai  substitui a análise por regras
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}|null  $compare  período de comparação; sem ele, o imediatamente anterior
     */
    public function text(array $sections, CarbonImmutable $from, CarbonImmutable $to, ?array $ai = null, ?array $compare = null): string
    {
        $days = (int) $from->diffInDays($to) + 1;
        [$oldFrom, $oldTo] = $compare ?? [$from->subDays($days), $from->subDay()];
        $oldDays = (int) $oldFrom->diffInDays($oldTo) + 1;
        $previousPeriod = $oldDays === $days && $oldTo->toDateString() === $from->subDay()->toDateString();
        $before = match (true) {
            ! $previousPeriod => 'período comparado',
            $days === 7 => 'semana anterior',
            default => 'período anterior',
        };
        // Períodos longos ou que viram o ano mostram o ano nas datas.
        $format = max($days, $oldDays) > 31 || $oldFrom->year !== $to->year ? 'd/m/Y' : 'd/m';
        $names = array_map(fn ($s) => self::PLATFORMS[$s['platform']][0], $sections);

        $lines = [
            '⭐ *Relatório de Desempenho - '.implode(' e ', $names).'* ⭐',
            "📅 Período Analisado: {$from->format($format)} a {$to->format($format)}",
        ];

        foreach ($sections as $s) {
            $kind = self::KINDS[$s['kind']];
            $now = $s['totals'];
            $old = $s['previous'];

            array_push($lines, self::PLATFORMS[$s['platform']][1].':', '',
                '📊 *Resumo Geral:*',
                "💰 Valor Investido: {$this->money($now['spend'])}",
                "💬 {$kind['total']}: {$this->integer($now['leads'])}",
                "📉 {$kind['cost']}: ".($now['cpl'] === null ? '—' : $this->money($now['cpl'])), '');

            if ($old['spend'] <= 0) {
                array_push($lines, "Ainda não há dados da {$before} para comparar.", '');
                if (! $ai) {
                    array_push($lines, ...$this->message($s, $kind, $before));
                }

                continue;
            }
            array_push($lines,
                "📈 *Comparação com a {$before}* ({$oldFrom->format($format)} a {$oldTo->format($format)}):",
                '💰 Investimento: '.$this->compare($old['spend'], $now['spend'], true),
                '💬 '.ucfirst($kind['many']).': '.$this->compare($old['leads'], $now['leads'], false));
            if ($old['cpl'] !== null && $now['cpl'] !== null) {
                $lines[] = "📉 Custo por {$kind['one']}: ".$this->compare($old['cpl'], $now['cpl'], true);
            }
            if ($oldDays !== $days) {
                $lines[] = "⚠️ Os períodos têm durações diferentes ({$days} e {$oldDays} dias), o que influencia os totais.";
            }
            $lines[] = '';
            if (! $ai) {
                array_push($lines, ...$this->message($s, $kind, $before));
            }
        }
        if ($ai) {
            array_push($lines, ...$this->block($ai['analise'], $ai['proximos_passos']));
        }

        // "semana" é feminino, "período" não.
        return trim(strtr(implode("\n", $lines), [
            'da período ' => 'do período ',
            'à período ' => 'ao período ',
            'com a período ' => 'com o período ',
        ]));
    }

    /** @return list<string> */
    private function block(string $analysis, array $steps): array
    {
        $lines = ["📝 *Análise:* {$analysis}", ''];
        if ($steps) {
            array_push($lines, '🔧 *Próximos passos:*', ...array_map(fn ($step) => "• {$step}", $steps));
            $lines[] = '';
        }

        return $lines;
    }

    /** Análise por regras: como está o resultado e o que fazer, a partir das campanhas. @return list<string> */
    private function message(array $section, array $kind, string $before): array
    {
        $now = $section['totals'];
        $old = $section['previous'];
        $change = fn (string $key) => ($old[$key] ?? 0) > 0 && ($now[$key] ?? null) !== null ? ($now[$key] - $old[$key]) / $old[$key] * 100 : null;
        [$spend, $leads, $cost, $ctr] = [$change('spend'), $change('leads'), $change('cpl'), $change('ctr')];
        $percent = fn (float $v) => number_format(abs($v), 0, ',', '.').'%';

        if ($now['spend'] <= 0) {
            return $this->block('Não houve investimento em anúncios neste período.', []);
        }
        $worse = $now['leads'] == 0 || ($cost !== null && $cost >= 5) || ($leads !== null && $leads <= -10 && ($cost === null || $cost > -5));

        $text = match (true) {
            $now['leads'] == 0 => "Neste período não tivemos {$kind['many']}, e já estou olhando o motivo.",
            $old['spend'] <= 0 => "Foram {$this->integer($now['leads'])} ".($now['leads'] == 1 ? $kind['one'] : $kind['many']).' neste primeiro período acompanhado.',
            $cost !== null && $cost <= -5 => "Tivemos uma melhora no custo por {$kind['one']}: caiu {$percent($cost)} em relação à {$before}.",
            $cost !== null && $cost >= 5 => "O custo por {$kind['one']} subiu {$percent($cost)} em relação à {$before}.",
            $leads !== null && abs($leads) >= 10 => ucfirst($kind['many']).($leads > 0 ? ' aumentaram ' : ' diminuíram ').$percent($leads)." em relação à {$before}.",
            default => "Os resultados ficaram estáveis em relação à {$before}.",
        };
        if ($old['leads'] > 0 && $now['leads'] > $old['leads']) {
            $difference = $now['leads'] - $old['leads'];
            $text .= ' '.($difference == 1 ? 'Foi 1 '.$kind['one'] : "Foram {$this->integer($difference)} {$kind['many']}").' a mais.';
        } elseif ($now['leads'] > 0 && $old['leads'] > $now['leads']) {
            $difference = $old['leads'] - $now['leads'];
            $text .= ' '.($difference == 1 ? 'Foi 1 '.$kind['one'] : "Foram {$this->integer($difference)} {$kind['many']}").' a menos.';
        }
        if ($spend !== null && abs($spend) >= 15) {
            $text .= " O investimento foi {$percent($spend)} ".($spend > 0 ? 'maior' : 'menor').', o que influencia o volume.';
        }

        $campaigns = collect($section['campaigns']);
        $best = $campaigns->filter(fn ($c) => $c['leads'] > 0)->sortBy('cpl')->first();
        $steps = [];
        if ($worse) {
            $empty = $campaigns->filter(fn ($c) => $c['leads'] == 0 && $c['spend'] >= max(20, $now['cpl'] ?? 0))->sortByDesc('spend')->first();
            if ($empty) {
                $steps[] = "Revisar a campanha \"{$empty['name']}\", que investiu {$this->money($empty['spend'])} sem gerar {$kind['many']}; se não reagir, pausar.";
            }
            $costly = $campaigns->filter(fn ($c) => $now['cpl'] !== null && $c['leads'] > 0 && $c['cpl'] >= $now['cpl'] * 1.3)->sortByDesc('cpl')->first();
            if ($costly && $best && $costly['name'] !== $best['name']) {
                $steps[] = "Passar parte da verba de \"{$costly['name']}\" ({$this->money($costly['cpl'])} por {$kind['one']}) para \"{$best['name']}\" ({$this->money($best['cpl'])}).";
            }
            if (($ctr !== null && $ctr <= -10) || (($now['ctr'] ?? null) !== null && $now['ctr'] < 1)) {
                $steps[] = 'Testar novos criativos e chamadas, porque menos pessoas estão clicando nos anúncios.';
            } elseif (($now['clicks'] ?? 0) >= 50 && $now['leads'] / $now['clicks'] < 0.05) {
                $steps[] = "Ajustar a chamada e o público: há cliques, mas poucos viram {$kind['one']}.";
            }
            $steps = array_slice($steps ?: ['Testar um novo público e novos criativos e acompanhar os próximos dias.'], 0, 3);
        } else {
            if ($best && $campaigns->count() > 1) {
                $steps[] = "Priorizar \"{$best['name']}\", a campanha com melhor custo ({$this->money($best['cpl'])} por {$kind['one']}).";
            }
            $steps[] = 'Sigo otimizando para melhorar ainda mais o custo, testando novos criativos e públicos.';
        }

        return $this->block($text, $steps);
    }

    private function compare(float|int $old, float|int $new, bool $money): string
    {
        $format = fn ($v) => $money ? $this->money($v) : $this->integer($v);
        $percent = $old > 0 ? ($new - $old) / $old * 100 : null;
        $suffix = match (true) {
            $percent === null => '',
            abs($percent) < 0.05 => ' (igual)',
            default => ' ('.($percent > 0 ? '▲' : '▼').' '.number_format(abs($percent), 1, ',', '.').'%)',
        };

        return "{$format($old)} → {$format($new)}{$suffix}";
    }

    private function money(float|int $value): string
    {
        return 'R$ '.number_format((float) $value, 2, ',', '.');
    }

    private function integer(float|int $value): string
    {
        return number_format((float) $value, 0, ',', '.');
    }
}
