<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientService;
use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\FinanceRecurrence;
use App\Models\FinanceSetting;
use App\Services\Audit;
use App\Services\FinanceGenerator;
use App\Services\TaxEstimate;
use App\Support\CurrentOrganization;
use App\Support\FinanceOptions;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class FinanceEntryController extends Controller
{
    /** Lido a cada uso: a instância do controlador pode sobreviver a mais de uma requisição. */
    private function context(): CurrentOrganization
    {
        return app(CurrentOrganization::class);
    }

    public function options()
    {
        Gate::authorize('finance.view');

        return [
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
            'categories' => FinanceCategory::orderBy('name')->get(['id', 'name', 'kind', 'cost_group']),
            'cost_groups' => FinanceOptions::COST_GROUPS,
            'tax_rate' => FinanceSetting::current()->tax_rate,
            // Quem já tem mensalidade no contrato não precisa de recorrência: sairia em dobro.
            'contracted' => ClientService::where('billing', 'monthly')->where('status', 'active')->where('amount', '>', 0)->distinct()->pluck('client_id'),
        ];
    }

    public function index(Request $request)
    {
        Gate::authorize('finance.view');

        $query = $this->filtered($request);
        $cents = fn (Builder $q) => number_format((float) $q->sum('amount'), 2, '.', '');
        $totals = [
            'income' => $cents((clone $query)->where('kind', 'income')),
            'expense' => $cents((clone $query)->where('kind', 'expense')),
            'ad_spend' => $cents((clone $query)->where('kind', 'ad_spend')),
        ];

        return $query->with(['client', 'category'])->orderBy('due_date')->orderBy('id')
            ->paginate(50)->through(fn (FinanceEntry $e) => $this->present($e))->toArray() + ['totals' => $totals];
    }

    public function store(Request $request)
    {
        Gate::authorize('finance.manage');

        $data = $this->validated($request);
        $repeat = $request->validate(['repeat' => ['nullable', 'boolean']])['repeat'] ?? false;
        $entry = DB::transaction(function () use ($data, $repeat) {
            $entry = FinanceEntry::create($data);
            if ($repeat && $entry->kind !== 'ad_spend') {
                $recurrence = FinanceRecurrence::create($entry->only('kind', 'description', 'category_id', 'client_id', 'amount', 'tax_rate')
                    + ['due_day' => $entry->due_date->day, 'start_month' => $entry->competence]);
                // Ligado à recorrência, este mês não é gerado de novo.
                $entry->forceFill(['recurrence_id' => $recurrence->id])->save();
            }

            return $entry;
        });
        $this->taxes($entry);
        Audit::record('finance.created', $entry, ['lancamento' => $entry->description, 'valor' => $entry->amount]);

        return response()->json($this->present($entry), 201);
    }

    public function update(Request $request, FinanceEntry $entry)
    {
        Gate::authorize('finance.manage');

        $before = [$entry->competence, $entry->paid_at];
        $entry->update($this->validated($request));
        $this->taxes($entry, $before);
        Audit::record('finance.updated', $entry, ['lancamento' => $entry->description, 'valor' => $entry->amount]);

        return $this->present($entry);
    }

    /** Baixa (paid_at com data) ou estorno (null). */
    public function pay(Request $request, FinanceEntry $entry)
    {
        Gate::authorize('finance.manage');

        $data = $request->validate([
            'paid_at' => ['present', 'nullable', 'date_format:Y-m-d'],
            'payment_method' => ['nullable', Rule::in(array_keys(FinanceOptions::PAYMENT_METHODS))],
            // Valor real, quando difere do previsto (guia de imposto, por exemplo).
            'amount' => ['nullable', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999.99'],
        ]);
        $before = [$entry->competence, $entry->paid_at];
        $entry->update(['paid_at' => $data['paid_at'], 'payment_method' => $data['paid_at'] ? ($data['payment_method'] ?? $entry->payment_method) : null]
            + (isset($data['amount']) && $data['paid_at'] ? ['amount' => $data['amount']] : []));
        // Estorno da guia volta a ser estimativa.
        $this->taxes($entry, $before);
        Audit::record($data['paid_at'] ? 'finance.paid' : 'finance.unpaid', $entry, ['lancamento' => $entry->description, 'valor' => $entry->amount]);

        return $this->present($entry);
    }

    public function destroy(FinanceEntry $entry)
    {
        Gate::authorize('finance.manage');

        $entry->delete();
        $this->taxes($entry);
        Audit::record('finance.deleted', $entry, ['lancamento' => $entry->description, 'valor' => $entry->amount]);

        return response()->noContent();
    }

    public function generate(Request $request, FinanceGenerator $generator)
    {
        Gate::authorize('finance.manage');

        $month = $request->validate(['month' => ['required', 'date_format:Y-m']])['month'];
        $created = $generator->month(CarbonImmutable::parse("{$month}-01"));

        return ['created' => $created];
    }

    public function csv(Request $request)
    {
        Gate::authorize('finance.view');

        $rows = $this->filtered($request)->with(['client', 'category'])->orderBy('due_date')->orderBy('id')->limit(10000)->get();
        $today = $this->today();
        $status = ['paid' => 'Pago', 'overdue' => 'Atrasado', 'pending' => 'Pendente'];
        // Impede que textos virem fórmulas ao abrir na planilha.
        $safe = fn (?string $v) => $v !== null && preg_match('/^[=+\-@\t\r]/', $v) ? "'".$v : $v;

        $out = fopen('php://temp', 'r+');
        fwrite($out, "\xEF\xBB\xBF");
        fputcsv($out, ['Tipo', 'Descrição', 'Cliente', 'Categoria', 'Competência', 'Vencimento', 'Pagamento', 'Situação', 'Valor'], ';', '"', '');

        foreach ($rows as $e) {
            fputcsv($out, [
                FinanceOptions::KINDS[$e->kind], $safe($e->description), $safe($e->client?->trade_name), $safe($e->category?->name),
                $e->competence->format('m/Y'), $e->due_date->format('d/m/Y'), $e->paid_at?->format('d/m/Y'),
                $status[$e->status($today)], number_format((float) $e->amount, 2, ',', ''),
            ], ';', '"', '');
        }

        rewind($out);
        Audit::record('finance.exported', null, ['linhas' => $rows->count()]);

        return response(stream_get_contents($out), 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="lancamentos.csv"',
        ]);
    }

    private function taxes(FinanceEntry $entry, array $before = []): void
    {
        app(TaxEstimate::class)->sync([...$before, $entry->competence, $entry->paid_at, $entry->tax_month]);
    }

    private function filtered(Request $request): Builder
    {
        $filters = $request->validate([
            'month' => ['nullable', 'date_format:Y-m'],
            'kind' => ['nullable', 'string', 'max:20'],
            'status' => ['nullable', Rule::in(['paid', 'pending', 'overdue'])],
            'client_id' => ['nullable', 'integer'],
            'category_id' => ['nullable', 'integer'],
            'search' => ['nullable', 'string', 'max:100'],
        ]);
        $today = $this->today();
        $kinds = ($filters['kind'] ?? null) ? [$filters['kind']] : ['income', 'expense'];

        return FinanceEntry::query()->whereIn('kind', $kinds)
            // "Atrasados" reúne todos os meses.
            ->when(($filters['status'] ?? null) !== 'overdue' && ($filters['month'] ?? null), fn ($q) => $q->where('competence', $filters['month'].'-01'))
            ->when($filters['status'] ?? null, fn ($q, $status) => match ($status) {
                'paid' => $q->whereNotNull('paid_at'),
                'pending' => $q->whereNull('paid_at')->where('due_date', '>=', $today),
                'overdue' => $q->whereNull('paid_at')->where('due_date', '<', $today),
            })
            ->when($filters['client_id'] ?? null, fn ($q, $id) => $q->where('client_id', $id))
            ->when($filters['category_id'] ?? null, fn ($q, $id) => $q->where('category_id', $id))
            ->when($filters['search'] ?? null, fn ($q, $s) => $q->where('description', 'like', '%'.addcslashes($s, '%_\\').'%'));
    }

    private function today(): string
    {
        return now($this->context()->get()->timezone)->toDateString();
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(array_keys(FinanceOptions::KINDS))],
            'description' => ['required', 'string', 'max:191'],
            'category_id' => ['nullable', 'integer'],
            'client_id' => ['nullable', 'integer', 'required_if:kind,ad_spend'],
            'competence' => ['required', 'date_format:Y-m'],
            'due_date' => ['required', 'date_format:Y-m-d'],
            'paid_at' => ['nullable', 'date_format:Y-m-d'],
            'amount' => ['required', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999.99'],
            'payment_method' => ['nullable', Rule::in(array_keys(FinanceOptions::PAYMENT_METHODS))],
            'notes' => ['nullable', 'string', 'max:1000'],
            'tax_rate' => ['nullable', 'numeric', 'decimal:0,2', 'min:0', 'max:50'],
        ]);
        $data['competence'] .= '-01';
        if ($data['kind'] !== 'income') {
            $data['tax_rate'] = null;
        }

        if (! empty($data['client_id'])) {
            Client::findOrFail($data['client_id']);
        }

        if (! empty($data['category_id']) && ! FinanceCategory::whereKey($data['category_id'])->where('kind', $data['kind'])->exists()) {
            throw ValidationException::withMessages(['category_id' => 'Categoria inválida para este tipo.']);
        }

        return $data;
    }

    private function present(FinanceEntry $e): array
    {
        return $e->only('id', 'kind', 'description', 'category_id', 'client_id', 'amount', 'payment_method', 'notes', 'tax_rate') + [
            'tax_estimate' => $e->tax_month !== null,
            'category' => $e->category?->name,
            'client' => $e->client?->trade_name,
            'competence' => $e->competence->format('Y-m'),
            'due_date' => $e->due_date->toDateString(),
            'paid_at' => $e->paid_at?->toDateString(),
            'status' => $e->status($this->today()),
        ];
    }
}
