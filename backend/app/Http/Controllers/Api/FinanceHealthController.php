<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinanceEntry;
use App\Models\FinanceSetting;
use App\Services\Audit;
use App\Services\CompanyHealth;
use App\Services\TaxEstimate;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class FinanceHealthController extends Controller
{
    public function show(Request $request, CompanyHealth $health)
    {
        Gate::authorize('finance.view');
        $today = CarbonImmutable::parse(now(app(CurrentOrganization::class)->get()->timezone)->toDateString());
        $month = $request->validate(['month' => ['nullable', 'date_format:Y-m']])['month'] ?? $today->format('Y-m');
        $settings = FinanceSetting::current();

        return $health->build(CarbonImmutable::parse("{$month}-01"), $today)
            + ['settings' => $settings->only('tax_rate', 'tax_due_day', 'tax_basis', 'opening_balance') + ['opening_date' => $settings->opening_date?->toDateString()]];
    }

    public function save(Request $request, TaxEstimate $tax)
    {
        Gate::authorize('finance.manage');
        $data = $request->validate([
            'tax_rate' => ['required', 'numeric', 'decimal:0,2', 'min:0', 'max:50'],
            'tax_due_day' => ['required', 'integer', 'min:1', 'max:31'],
            'tax_basis' => ['required', Rule::in(['invoice', 'receipt'])],
            'opening_balance' => ['nullable', 'required_with:opening_date', 'numeric', 'decimal:0,2', 'min:-999999999', 'max:999999999'],
            'opening_date' => ['nullable', 'required_with:opening_balance', 'date_format:Y-m-d'],
        ]);
        $settings = FinanceSetting::firstOrNew();
        $settings->fill($data)->save();
        // A nova regra vale para as estimativas em aberto; a alíquota de cada nota não muda.
        $tax->sync(FinanceEntry::where('kind', 'income')->whereNotNull('tax_rate')->get(['competence', 'paid_at'])->flatMap(fn ($e) => [$e->competence, $e->paid_at])
            ->concat(FinanceEntry::whereNotNull('tax_month')->whereNull('paid_at')->pluck('tax_month')));
        Audit::record('finance.settings_saved', $settings, ['aliquota' => $settings->tax_rate]);

        return response()->noContent();
    }

    /** Marca como "com nota" as receitas do mês que ainda não têm imposto. */
    public function invoiceMonth(Request $request, TaxEstimate $tax)
    {
        Gate::authorize('finance.manage');
        $month = $request->validate(['month' => ['required', 'date_format:Y-m']])['month'].'-01';
        $rows = FinanceEntry::where('kind', 'income')->where('competence', $month)->whereNull('tax_rate')->get();
        foreach ($rows as $entry) {
            $entry->update(['tax_rate' => FinanceSetting::current()->tax_rate]);
        }
        $tax->sync($rows->flatMap(fn ($e) => [$e->competence, $e->paid_at]));
        Audit::record('finance.invoiced', null, ['mes' => $month, 'receitas' => $rows->count()]);

        return ['updated' => $rows->count()];
    }
}
