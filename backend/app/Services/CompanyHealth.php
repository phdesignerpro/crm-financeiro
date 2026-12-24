<?php

namespace App\Services;

use App\Models\FinanceEntry;
use App\Models\FinanceSetting;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/** Saúde da empresa em um mês (por competência) e o caixa. Verba de anúncios fica fora. */
class CompanyHealth
{
    /** Margem abaixo disso acende o amarelo (referência geral, não é regra contábil). */
    private const LOW_MARGIN = 20;

    public function build(CarbonImmutable $month, CarbonImmutable $today): array
    {
        $settings = FinanceSetting::current();
        $entries = FinanceEntry::with('category')->whereIn('kind', ['income', 'expense'])->where('competence', $month->toDateString())->get();
        $income = $this->sum($entries->where('kind', 'income'));
        $costs = ['tax' => 0, 'fixed' => 0, 'variable' => 0, 'prolabore' => 0, 'inss' => 0];
        foreach ($entries->where('kind', 'expense') as $e) {
            // Sem categoria: o que vem de despesa fixa é fixo.
            $group = $e->tax_month ? 'tax' : ($e->category?->cost_group ?? ($e->recurrence_id ? 'fixed' : 'variable'));
            $costs[$group] += (int) round((float) $e->amount * 100);
        }
        $profit = $income - array_sum($costs);
        $margin = $income > 0 ? round($profit * 100 / $income, 1) : null;
        $fixed = $costs['fixed'] + $costs['variable'] + $costs['prolabore'] + $costs['inss'];
        $taxes = FinanceEntry::whereNotNull('tax_month')->whereNull('paid_at')->orderBy('due_date')->get();

        return [
            'month' => $month->format('Y-m'),
            'income' => $this->money($income),
            'costs' => array_map(fn ($v) => $this->money($v), $costs),
            'profit' => $this->money($profit),
            'margin' => $margin,
            'owner_total' => $this->money($costs['prolabore'] + $profit),
            // Quanto precisa entrar para pagar os custos já lançados e o imposto sobre esse valor.
            'break_even' => $this->money($settings->tax_rate < 100 ? (int) ceil($fixed / (1 - $settings->tax_rate / 100)) : 0),
            'status' => match (true) {
                $income === 0 && array_sum($costs) === 0 => 'empty',
                $profit < 0 => 'bad',
                $margin < self::LOW_MARGIN => 'warn',
                default => 'good',
            },
            'taxes' => $taxes->map(fn ($e) => ['id' => $e->id, 'month' => $e->tax_month->format('Y-m'), 'due_date' => $e->due_date->toDateString(), 'amount' => $e->amount])->values(),
            'without_invoice' => $entries->where('kind', 'income')->whereNull('tax_rate')->count(),
            'cash' => $this->cash($settings, $month, $today),
        ];
    }

    private function cash(FinanceSetting $settings, CarbonImmutable $month, CarbonImmutable $today): ?array
    {
        if ($settings->opening_balance === null || ! $settings->opening_date) {
            return null;
        }
        $settled = FinanceEntry::whereIn('kind', ['income', 'expense'])->whereBetween('paid_at', [$settings->opening_date->toDateString(), $today->toDateString()])->get();
        $now = (int) round((float) $settings->opening_balance * 100) + $this->sum($settled->where('kind', 'income')) - $this->sum($settled->where('kind', 'expense'));
        $end = $month->endOfMonth()->max($today->endOfMonth())->toDateString();
        $open = FinanceEntry::whereIn('kind', ['income', 'expense'])->whereNull('paid_at')->where('due_date', '<=', $end)->get();

        return [
            'now' => $this->money($now),
            'until' => $end,
            'forecast' => $this->money($now + $this->sum($open->where('kind', 'income')) - $this->sum($open->where('kind', 'expense'))),
        ];
    }

    private function sum(Collection $rows): int
    {
        return (int) $rows->sum(fn ($e) => (int) round((float) $e->amount * 100));
    }

    private function money(int $cents): string
    {
        return number_format($cents / 100, 2, '.', '');
    }
}
