<?php

namespace App\Services;

use App\Models\AdMetric;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/** Indicadores calculados no servidor; quando não há base (divisão por zero), o valor é nulo. */
class TrafficReport
{
    /** Período de comparação: o informado ou, por padrão, o imediatamente anterior com a mesma duração. */
    public static function comparison(CarbonImmutable $from, CarbonImmutable $to, ?string $start = null, ?string $end = null): array
    {
        if ($start && $end) {
            return [CarbonImmutable::parse($start), CarbonImmutable::parse($end)];
        }

        return [$from->subDays((int) $from->diffInDays($to) + 1), $from->subDay()];
    }

    /** Regras de validação dos campos `compare_from` e `compare_to`. */
    public static function comparisonRules(): array
    {
        return [
            'compare_from' => ['nullable', 'date_format:Y-m-d', 'required_with:compare_to', 'after_or_equal:2000-01-01'],
            'compare_to' => ['nullable', 'date_format:Y-m-d', 'required_with:compare_from', 'after_or_equal:compare_from', 'before:2100-01-01'],
        ];
    }

    public function metrics(Collection $rows): array
    {
        $sum = fn (string $field) => (float) $rows->sum(fn ($r) => (float) $r->{$field});
        [$spend, $impressions, $clicks, $leads, $sales, $revenue] = array_map($sum, ['spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue']);
        $ratio = fn (float $a, float $b, float $scale = 1) => $b > 0 ? round($a / $b * $scale, 2) : null;

        return [
            'spend' => round($spend, 2), 'impressions' => (int) $impressions, 'clicks' => (int) $clicks,
            'leads' => round($leads, 2), 'sales' => round($sales, 2), 'revenue' => round($revenue, 2),
            'ctr' => $ratio($clicks, $impressions, 100), 'cpc' => $ratio($spend, $clicks), 'cpm' => $ratio($spend, $impressions, 1000),
            'conversion' => $ratio($leads, $clicks, 100),
            'cpl' => $ratio($spend, $leads), 'cpa' => $ratio($spend, $sales), // Sem valor de vendas informado não há ROAS: zero sugeriria prejuízo.
            'roas' => $revenue > 0 ? $ratio($revenue, $spend) : null,
        ];
    }

    /** @param  list<int>  $accountIds */
    public function rows(array $accountIds, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return AdMetric::query()->join('ad_campaigns', 'ad_campaigns.id', '=', 'ad_metrics.campaign_id')
            ->whereIn('ad_campaigns.account_id', $accountIds)
            ->whereBetween('date', [$from->toDateString(), $to->toDateString()])
            ->get(['ad_metrics.*', 'ad_campaigns.account_id', 'ad_campaigns.name as campaign']);
    }
}
