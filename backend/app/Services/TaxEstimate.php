<?php

namespace App\Services;

use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\FinanceSetting;
use App\Models\Organization;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Mantém uma despesa "Imposto (estimado)" por mês, somando as notas. Vence no mês seguinte.
 * Depois de paga não muda mais; se a pessoa a excluir, não volta.
 */
class TaxEstimate
{
    /** @param  iterable<\DateTimeInterface|string|null>  $months */
    public function sync(iterable $months): void
    {
        $months = collect($months)->filter()->map(fn ($m) => CarbonImmutable::parse($m)->startOfMonth()->toDateString())->unique();
        if ($months->isEmpty()) {
            return;
        }
        $organization = app(CurrentOrganization::class)->id();

        DB::transaction(function () use ($months, $organization) {
            Organization::whereKey($organization)->lockForUpdate()->first();
            $settings = FinanceSetting::current();
            $category = FinanceCategory::where('kind', 'expense')->where('cost_group', 'tax')->value('id');

            foreach ($months as $month) {
                $this->month(CarbonImmutable::parse($month), $settings, $category);
            }
        });
    }

    private function month(CarbonImmutable $month, FinanceSetting $settings, ?int $category): void
    {
        $entry = FinanceEntry::withTrashed()->where('tax_month', $month->toDateString())->first();
        if ($entry && ($entry->trashed() || $entry->paid_at)) {
            return;
        }

        $incomes = FinanceEntry::where('kind', 'income')->whereNotNull('tax_rate');
        $settings->tax_basis === 'receipt'
            ? $incomes->whereBetween('paid_at', [$month->toDateString(), $month->endOfMonth()->toDateString()])
            : $incomes->where('competence', $month->toDateString());
        // Em centavos, nota a nota.
        $cents = $incomes->get(['amount', 'tax_rate'])->sum(fn ($e) => (int) round((float) $e->amount * (float) $e->tax_rate));

        if ($cents <= 0) {
            $entry?->forceDelete();

            return;
        }
        $next = $month->addMonthNoOverflow();
        $data = [
            'kind' => 'expense', 'description' => "Imposto sobre notas (estimado) {$month->format('m/Y')}", 'category_id' => $category,
            'competence' => $month, 'due_date' => $next->day(min($settings->tax_due_day, $next->daysInMonth)), 'amount' => number_format($cents / 100, 2, '.', ''),
        ];
        $entry ? $entry->update($data) : (new FinanceEntry($data))->forceFill(['tax_month' => $month])->save();
    }
}
