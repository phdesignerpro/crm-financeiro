<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\FinanceCategory;
use App\Models\FinanceEntry;
use App\Models\FinanceRecurrence;
use App\Services\Audit;
use App\Support\CurrentOrganization;
use App\Support\FinanceOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Categorias e lançamentos recorrentes. */
class FinanceSetupController extends Controller
{
    public function recurrences()
    {
        Gate::authorize('finance.view');

        return FinanceRecurrence::with(['category', 'client'])->orderBy('description')->get()->map(fn ($r) => $this->present($r));
    }

    public function storeRecurrence(Request $request)
    {
        Gate::authorize('finance.manage');

        $item = FinanceRecurrence::create($this->recurrenceData($request));
        Audit::record('finance.recurrence_saved', $item, ['despesa' => $item->description]);

        return response()->json($this->present($item), 201);
    }

    public function updateRecurrence(Request $request, FinanceRecurrence $recurrence)
    {
        Gate::authorize('finance.manage');

        $recurrence->update($this->recurrenceData($request));
        Audit::record('finance.recurrence_saved', $recurrence, ['despesa' => $recurrence->description]);

        return $this->present($recurrence);
    }

    public function destroyRecurrence(FinanceRecurrence $recurrence)
    {
        Gate::authorize('finance.manage');
        // Os lançamentos já gerados permanecem.
        $recurrence->delete();

        return response()->noContent();
    }

    public function storeCategory(Request $request, CurrentOrganization $context)
    {
        Gate::authorize('finance.manage');

        $kind = $request->validate(['kind' => ['required', Rule::in(['income', 'expense'])]])['kind'];
        $name = $request->validate(['name' => ['required', 'string', 'max:80', Rule::unique('finance_categories', 'name')
            ->where('organization_id', $context->id())->where('kind', $kind)]])['name'];

        $group = $request->validate(['cost_group' => ['nullable', Rule::in(array_keys(FinanceOptions::COST_GROUPS))]])['cost_group'] ?? null;
        $cost_group = $kind === 'expense' ? ($group ?? 'variable') : null;

        return response()->json(FinanceCategory::create(compact('kind', 'name', 'cost_group'))->only('id', 'name', 'kind', 'cost_group'), 201);
    }

    public function destroyCategory(FinanceCategory $category)
    {
        Gate::authorize('finance.manage');

        $used = FinanceEntry::withTrashed()->where('category_id', $category->id)->exists()
            || FinanceRecurrence::where('category_id', $category->id)->exists();
        abort_if($used, 422, 'Categoria em uso: não pode ser excluída.');
        $category->delete();

        return response()->noContent();
    }

    private function recurrenceData(Request $request): array
    {
        $data = $request->validate([
            'kind' => ['nullable', Rule::in(['income', 'expense'])],
            'client_id' => ['nullable', 'integer'],
            'tax_rate' => ['nullable', 'numeric', 'decimal:0,2', 'min:0', 'max:50'],
            'description' => ['required', 'string', 'max:191'],
            'category_id' => ['nullable', 'integer'],
            'amount' => ['required', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999.99'],
            'due_day' => ['required', 'integer', 'min:1', 'max:31'],
            'start_month' => ['required', 'date_format:Y-m'],
            'is_active' => ['boolean'],
            'frequency' => ['nullable', Rule::in(['monthly', 'yearly'])],
        ]);
        $data['start_month'] .= '-01';
        $data['frequency'] ??= 'monthly';
        $data['kind'] ??= 'expense';
        if ($data['kind'] !== 'income') {
            $data['tax_rate'] = null;
        }
        if (! empty($data['client_id'])) {
            Client::findOrFail($data['client_id']);
        }

        if (! empty($data['category_id']) && ! FinanceCategory::whereKey($data['category_id'])->where('kind', $data['kind'])->exists()) {
            throw ValidationException::withMessages(['category_id' => 'Categoria inválida.']);
        }

        return $data;
    }

    private function present(FinanceRecurrence $r): array
    {
        return $r->only('id', 'description', 'category_id', 'amount', 'due_day', 'is_active', 'frequency', 'kind', 'client_id', 'tax_rate') + [
            'client' => $r->client?->trade_name,
            'category' => $r->category?->name,
            'start_month' => $r->start_month->format('Y-m'),
        ];
    }
}
