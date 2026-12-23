<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Models\PipelineStage;
use App\Services\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class StageController extends Controller
{
    public function index()
    {
        Gate::authorize('crm.view');

        return PipelineStage::orderBy('position')->orderBy('id')->get(['id', 'name', 'kind', 'probability', 'position']);
    }

    public function store(Request $request)
    {
        Gate::authorize('crm.settings');

        // Etapas novas são sempre intermediárias, inseridas antes das de fechamento.
        $data = $this->validated($request);

        $stage = DB::transaction(function () use ($data) {
            $position = (int) PipelineStage::where('kind', 'open')->max('position') + 1;
            PipelineStage::where('position', '>=', $position)->increment('position');

            return PipelineStage::create($data + ['kind' => 'open', 'position' => $position]);
        });

        Audit::record('crm.stage_created', $stage, ['name' => $stage->name]);

        return response()->json($stage->only('id', 'name', 'kind', 'probability', 'position'), 201);
    }

    public function update(Request $request, PipelineStage $stage)
    {
        Gate::authorize('crm.settings');

        $data = $this->validated($request);

        if ($stage->kind !== 'open') {
            unset($data['probability']); // fechado = 100%, perdido = 0%
        }

        $stage->update($data);
        Audit::record('crm.stage_updated', $stage, ['name' => $stage->name]);

        return $stage->only('id', 'name', 'kind', 'probability', 'position');
    }

    public function reorder(Request $request)
    {
        Gate::authorize('crm.settings');

        $ids = $request->validate(['ids' => ['required', 'array'], 'ids.*' => ['integer', 'distinct']])['ids'];
        abort_unless(PipelineStage::whereIn('id', $ids)->count() === count($ids) && PipelineStage::count() === count($ids), 422, 'Lista de etapas inválida.');

        DB::transaction(function () use ($ids) {
            foreach ($ids as $position => $id) {
                PipelineStage::whereKey($id)->update(['position' => $position]);
            }
        });

        return response()->noContent();
    }

    public function destroy(PipelineStage $stage)
    {
        Gate::authorize('crm.settings');

        abort_if($stage->kind !== 'open', 422, 'As etapas de fechamento e perda não podem ser excluídas.');
        abort_if(PipelineStage::where('kind', 'open')->count() === 1, 422, 'O funil precisa de ao menos uma etapa aberta.');
        abort_if(Lead::withTrashed()->where('stage_id', $stage->id)->whereNull('deleted_at')->exists(), 422, 'Mova os leads desta etapa antes de excluí-la.');

        DB::transaction(function () use ($stage) {
            // Leads excluídos logicamente ainda apontam para a etapa.
            $fallback = PipelineStage::where('kind', 'open')->whereKeyNot($stage->id)->orderBy('position')->value('id');
            Lead::onlyTrashed()->where('stage_id', $stage->id)->update(['stage_id' => $fallback]);
            $stage->delete();
        });

        Audit::record('crm.stage_deleted', $stage, ['name' => $stage->name]);

        return response()->noContent();
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60'],
            'probability' => ['required', 'integer', Rule::numeric()->min(0)->max(100)],
        ]);
    }
}
