<?php

namespace App\Services;

use App\Models\FinanceEntry;
use App\Models\TimeEntry;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Definições:
 * - resultado (competência): receitas menos despesas pelo mês de referência, pagas ou não;
 * - caixa: o que foi efetivamente recebido e pago, pela data da baixa;
 * - verba de anúncios nunca entra em receita, despesa ou lucro.
 * Somas em centavos inteiros.
 */
class FinanceReport
{
    public function build(CarbonImmutable $from, CarbonImmutable $to, string $today): array
    {
        $from = $from->startOfMonth();
        $to = $to->endOfMonth();
        $range = [$from->toDateString(), $to->toDateString()];

        $entries = FinanceEntry::with(['client', 'category'])->whereBetween('competence', $range)->get();
        $settled = FinanceEntry::whereIn('kind', ['income', 'expense'])->whereBetween('paid_at', $range)->get();
        $overdue = FinanceEntry::where('kind', 'income')->whereNull('paid_at')->where('due_date', '<', $today)->get();

        $months = [];
        for ($month = $from; $month <= $to; $month = $month->addMonthNoOverflow()) {
            $key = $month->format('Y-m');
            $competence = $entries->filter(fn ($e) => $e->competence->format('Y-m') === $key);
            $cash = $settled->filter(fn ($e) => $e->paid_at->format('Y-m') === $key);
            $income = $this->sum($competence->where('kind', 'income'));
            $expense = $this->sum($competence->where('kind', 'expense'));
            $months[] = [
                'month' => $key,
                'income' => $this->money($income), 'expense' => $this->money($expense), 'profit' => $this->money($income - $expense),
                'received' => $this->money($this->sum($cash->where('kind', 'income'))),
                'paid' => $this->money($this->sum($cash->where('kind', 'expense'))),
            ];
        }

        $income = $entries->where('kind', 'income');
        $expense = $entries->where('kind', 'expense');
        $hours = TimeEntry::with('task.project')->whereBetween('work_date', $range)->whereNotNull('minutes')->get()
            ->filter(fn ($t) => $t->task?->project?->client_id)
            ->groupBy(fn ($t) => $t->task->project->client_id)->map(fn ($g) => (int) $g->sum('minutes'));

        $clients = $entries->whereNotNull('client_id')->groupBy('client_id')->map(function (Collection $rows, $id) use ($hours) {
            $in = $this->sum($rows->where('kind', 'income'));
            $out = $this->sum($rows->where('kind', 'expense'));
            $minutes = $hours[$id] ?? 0;

            return [
                'client_id' => (int) $id, 'name' => $rows->first()->client->trade_name,
                'income' => $this->money($in), 'expense' => $this->money($out), 'profit' => $this->money($in - $out),
                'ad_spend' => $this->money($this->sum($rows->where('kind', 'ad_spend'))),
                'minutes' => $minutes,
                'per_hour' => $minutes > 0 ? $this->money((int) round(($in - $out) * 60 / $minutes)) : null,
            ];
        })->sortByDesc(fn ($c) => (float) $c['profit'])->values();

        return [
            'period' => ['from' => $from->format('Y-m'), 'to' => $to->format('Y-m')],
            'totals' => [
                'income' => $this->money($this->sum($income)),
                'expense' => $this->money($this->sum($expense)),
                'profit' => $this->money($this->sum($income) - $this->sum($expense)),
                'to_receive' => $this->money($this->sum($income->whereNull('paid_at'))),
                'to_pay' => $this->money($this->sum($expense->whereNull('paid_at'))),
                'ad_spend' => $this->money($this->sum($entries->where('kind', 'ad_spend'))),
            ],
            'overdue' => ['count' => $overdue->count(), 'amount' => $this->money($this->sum($overdue))],
            'months' => $months,
            'categories' => $expense->groupBy(fn ($e) => $e->category?->name ?? 'Sem categoria')
                ->map(fn ($rows, $name) => ['name' => $name, 'amount' => $this->money($this->sum($rows))])
                ->sortByDesc(fn ($c) => (float) $c['amount'])->values(),
            'clients' => $clients,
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
