<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Definições:
 * - fechamentos = leads ganhos ou perdidos com data de encerramento no período;
 * - conversão = ganhos / (ganhos + perdidos);
 * - previsão = valor estimado dos leads abertos x probabilidade da etapa (retrato atual).
 */
class CrmReportController extends Controller
{
    public function __invoke(Request $request, CurrentOrganization $context)
    {
        Gate::authorize('crm.view');

        $timezone = $context->get()->timezone;
        $filters = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $to = CarbonImmutable::parse($filters['to'] ?? now($timezone)->toDateString(), $timezone)->endOfDay();
        $from = CarbonImmutable::parse($filters['from'] ?? $to->subMonths(5)->startOfMonth()->toDateString(), $timezone)->startOfDay();
        $range = [$from->utc(), $to->utc()];

        $closed = Lead::with('stage')->whereBetween('closed_at', $range)->get();
        $won = $closed->filter(fn (Lead $l) => $l->stage->kind === 'won');
        $lost = $closed->filter(fn (Lead $l) => $l->stage->kind === 'lost');
        $open = Lead::with('stage')->whereHas('stage', fn ($q) => $q->where('kind', 'open'))->get();
        $created = Lead::with('stage')->whereBetween('created_at', $range)->get();

        $money = fn (float $value) => number_format($value, 2, '.', '');
        $sum = fn ($leads, string $billing) => $money($leads->where('billing', $billing)->sum(fn (Lead $l) => (float) $l->estimated_value));
        $forecast = fn (string $billing) => $money($open->where('billing', $billing)->sum(fn (Lead $l) => (float) $l->estimated_value * $l->stage->probability / 100));

        return [
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'created' => $created->count(),
            'won' => $won->count(),
            'lost' => $lost->count(),
            'conversion_rate' => $closed->isEmpty() ? null : round($won->count() / $closed->count() * 100, 1),
            'won_value' => ['monthly' => $sum($won, 'monthly'), 'one_time' => $sum($won, 'one_time')],
            'open' => ['count' => $open->count(), 'monthly' => $sum($open, 'monthly'), 'one_time' => $sum($open, 'one_time')],
            'forecast' => ['monthly' => $forecast('monthly'), 'one_time' => $forecast('one_time')],
            'by_source' => $created->groupBy('source')->map(fn ($leads, $source) => [
                'source' => $source, 'total' => $leads->count(), 'won' => $leads->filter(fn (Lead $l) => $l->stage->kind === 'won')->count(),
            ])->sortByDesc('total')->values(),
            'loss_reasons' => $lost->groupBy(fn (Lead $l) => mb_strtolower(trim((string) $l->lost_reason)))
                ->map(fn ($leads) => ['reason' => $leads->first()->lost_reason, 'total' => $leads->count()])
                ->sortByDesc('total')->take(10)->values(),
        ];
    }
}
