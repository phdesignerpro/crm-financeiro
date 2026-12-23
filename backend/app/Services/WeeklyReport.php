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
     */
    public function text(array $sections, CarbonImmutable $from, CarbonImmutable $to): string
    {
        $days = (int) $from->diffInDays($to) + 1;
        $before = $days === 7 ? 'semana anterior' : 'período anterior';
        $names = array_map(fn ($s) => self::PLATFORMS[$s['platform']][0], $sections);

        $lines = [
            '⭐ *Relatório de Desempenho - '.implode(' e ', $names).'* ⭐',
            "📅 Período Analisado: {$from->format('d/m')} a {$to->format('d/m')}",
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
                array_push($lines, "📝 *Análise:* não há dados da {$before} para comparar.", '');

                continue;
            }
            array_push($lines,
                "📈 *Comparação com a {$before}* ({$from->subDays($days)->format('d/m')} a {$from->subDay()->format('d/m')}):",
                '💰 Investimento: '.$this->compare($old['spend'], $now['spend'], true),
                '💬 '.ucfirst($kind['many']).': '.$this->compare($old['leads'], $now['leads'], false));
            if ($old['cpl'] !== null && $now['cpl'] !== null) {
                $lines[] = "📉 Custo por {$kind['one']}: ".$this->compare($old['cpl'], $now['cpl'], true);
            }
            array_push($lines, '', '📝 *Análise:* '.$this->analysis($s, $kind, $before), '');
        }

        return trim(implode("\n", $lines));
    }

    private function analysis(array $section, array $kind, string $before): string
    {
        $now = $section['totals'];
        $old = $section['previous'];
        $change = fn (string $key) => $old[$key] > 0 && $now[$key] !== null ? ($now[$key] - $old[$key]) / $old[$key] * 100 : 0.0;
        [$spend, $leads, $cost] = [$change('spend'), $change('leads'), $change('cpl')];

        if ($now['spend'] <= 0) {
            return 'Não houve investimento em anúncios neste período.';
        }
        if ($now['leads'] == 0) {
            $text = "Neste período não registramos {$kind['many']}. Vamos revisar os anúncios, o público e o caminho até o contato.";
        } elseif ($old['leads'] == 0) {
            $text = "Voltamos a gerar {$kind['many']}: foram {$this->integer($now['leads'])} no período.";
        } elseif (abs($leads) < 5 && abs($cost) < 5) {
            $text = "Resultados estáveis em relação à {$before}.";
        } else {
            $difference = $this->integer(abs($now['leads'] - $old['leads']));
            $many = abs($now['leads'] - $old['leads']) == 1 ? $kind['one'] : $kind['many'];
            $more = $now['leads'] >= $old['leads'];
            $cheaper = $cost <= 0;
            $text = match (true) {
                $now['leads'] == $old['leads'] => "Mesmo volume de {$kind['many']}, com custo ".($cheaper ? 'menor' : 'maior').' por resultado.',
                $more && $cheaper => "Ótimo resultado: foram {$difference} {$many} a mais, e cada uma saiu mais barata.",
                $more => "Geramos {$difference} {$many} a mais, com um custo um pouco maior por resultado.",
                $cheaper => "Tivemos {$difference} {$many} a menos, mas cada uma saiu mais barata.",
                default => "Tivemos {$difference} {$many} a menos e o custo por resultado subiu. Vamos ajustar anúncios e públicos.",
            };
            // "lead" e "contato" são masculinos.
            if ($kind['one'] !== 'conversa') {
                $text = str_replace('cada uma', 'cada um', $text);
            }
        }
        if (abs($spend) >= 15) {
            $text .= ' O investimento foi '.number_format(abs($spend), 0, ',', '.').'% '.($spend > 0 ? 'maior' : 'menor').', o que influencia o volume de resultados.';
        }

        $best = collect($section['campaigns'])->filter(fn ($c) => $c['leads'] > 0);
        if ($best->count() > 1) {
            $top = $best->sortBy('cpl')->first();
            $text .= "\n🏆 Destaque: campanha \"{$top['name']}\", com {$this->integer($top['leads'])} ".($top['leads'] == 1 ? $kind['one'] : $kind['many'])." a {$this->money($top['cpl'])}.";
        }

        return $text;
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
