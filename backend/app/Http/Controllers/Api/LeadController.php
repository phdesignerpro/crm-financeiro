<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\Lead;
use App\Models\LeadActivity;
use App\Models\Membership;
use App\Models\PipelineStage;
use App\Models\Service;
use App\Services\Audit;
use App\Support\ClientOptions;
use App\Support\CrmOptions;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class LeadController extends Controller
{
    private const PER_STAGE = 50;

    public function board(Request $request, CurrentOrganization $context)
    {
        Gate::authorize('crm.view');

        $filters = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'owner_id' => ['nullable', 'integer']]);
        $query = fn () => Lead::query()
            ->when($filters['owner_id'] ?? null, fn ($q, $id) => $q->where('owner_id', $id))
            ->when($filters['search'] ?? null, function ($q, $search) {
                $like = '%'.addcslashes($search, '%_\\').'%';
                $q->where(fn ($w) => $w->where('name', 'like', $like)->orWhere('contact_name', 'like', $like)->orWhere('email', 'like', $like));
            });

        $today = now($context->get()->timezone)->toDateString();
        $totals = $query()->selectRaw('stage_id, count(*) as total, sum(estimated_value) as value')->groupBy('stage_id')->toBase()->get()->keyBy('stage_id');

        return [
            'stages' => PipelineStage::orderBy('position')->orderBy('id')->get()->map(fn (PipelineStage $stage) => [
                'id' => $stage->id,
                'name' => $stage->name,
                'kind' => $stage->kind,
                'count' => (int) ($totals[$stage->id]->total ?? 0),
                'value' => number_format((float) ($totals[$stage->id]->value ?? 0), 2, '.', ''),
                'leads' => $query()->with(['owner.user', 'service'])->where('stage_id', $stage->id)
                    // Primeiro quem tem follow-up mais próximo.
                    ->orderByRaw('next_follow_up is null')->orderBy('next_follow_up')->orderByDesc('updated_at')
                    ->limit(self::PER_STAGE)->get()->map(fn (Lead $lead) => $this->card($lead, $today)),
            ]),
            'follow_ups' => $query()->with(['owner.user', 'service'])
                ->whereHas('stage', fn ($q) => $q->where('kind', 'open'))
                ->whereNotNull('next_follow_up')->where('next_follow_up', '<=', $today)
                ->orderBy('next_follow_up')->limit(20)->get()->map(fn (Lead $lead) => $this->card($lead, $today)),
        ];
    }

    /** Membros que podem ser responsáveis por leads. */
    public function owners()
    {
        Gate::authorize('crm.view');

        return Membership::with('user')->where('is_active', true)->get()
            ->map(fn (Membership $m) => ['id' => $m->id, 'name' => $m->user->name])->sortBy('name')->values();
    }

    public function store(Request $request)
    {
        Gate::authorize('crm.manage');

        $data = $this->validated($request);
        $stage = PipelineStage::where('kind', 'open')->orderBy('position')->firstOrFail();

        $lead = DB::transaction(function () use ($data, $stage) {
            $lead = new Lead($data);
            $lead->stage_id = $stage->id;
            $lead->save();
            $lead->log('Lead cadastrado.');

            return $lead;
        });

        Audit::record('lead.created', $lead, ['lead' => $lead->name]);

        return response()->json($this->present($lead), 201);
    }

    public function show(Lead $lead)
    {
        Gate::authorize('crm.view');

        return $this->present($lead);
    }

    public function update(Request $request, Lead $lead)
    {
        Gate::authorize('crm.manage');

        $data = $this->validated($request);
        $lead->fill($data);
        $followUp = $lead->isDirty('next_follow_up');
        $changed = $lead->isDirty();
        $lead->save();

        if ($followUp && $lead->next_follow_up) {
            $lead->log('Follow-up agendado para '.$lead->next_follow_up->format('d/m/Y').'.');
        } elseif ($changed) {
            $lead->log('Dados do lead atualizados.');
        }

        return $this->present($lead);
    }

    public function move(Request $request, Lead $lead)
    {
        Gate::authorize('crm.manage');

        $data = $request->validate(['stage_id' => ['required', 'integer'], 'lost_reason' => ['nullable', 'string', 'max:255']]);
        $stage = PipelineStage::findOrFail($data['stage_id']);

        if ($stage->kind === 'lost' && blank($data['lost_reason'] ?? null)) {
            throw ValidationException::withMessages(['lost_reason' => 'Informe o motivo da perda.']);
        }

        if ($stage->id !== $lead->stage_id) {
            $from = $lead->stage()->first()->name;

            $lead->forceFill([
                'stage_id' => $stage->id,
                'lost_reason' => $stage->kind === 'lost' ? $data['lost_reason'] : null,
                'closed_at' => $stage->kind === 'open' ? null : now(),
                'next_follow_up' => $stage->kind === 'open' ? $lead->next_follow_up : null,
            ])->save();

            $lead->log("Etapa alterada de \"{$from}\" para \"{$stage->name}\".".($stage->kind === 'lost' ? " Motivo: {$lead->lost_reason}" : ''));
        }

        return $this->present($lead);
    }

    public function activity(Request $request, Lead $lead)
    {
        Gate::authorize('crm.manage');

        $data = $request->validate([
            'type' => ['required', Rule::in(array_keys(ClientOptions::ACTIVITY_TYPES))],
            'body' => ['required', 'string', 'max:2000'],
        ]);
        $lead->log($data['body'], $data['type']);

        return response()->noContent();
    }

    public function convert(Request $request, Lead $lead)
    {
        Gate::authorize('crm.manage');
        Gate::authorize('clients.manage');

        $data = $request->validate(['create_service' => ['boolean']]);
        $withService = ! empty($data['create_service']);

        if ($withService) {
            Gate::authorize('clients.financial');
        }

        $client = DB::transaction(function () use ($lead, $withService) {
            // Bloqueio: dois cliques não criam dois clientes.
            $locked = Lead::whereKey($lead->id)->lockForUpdate()->firstOrFail();
            abort_if($locked->client_id !== null, 422, 'Este lead já foi convertido.');
            abort_unless($locked->stage()->first()->kind === 'won', 422, 'Mova o lead para a etapa de fechamento antes de converter.');
            abort_if($withService && ! $locked->service_id, 422, 'O lead não tem serviço de interesse.');

            $today = now(app(CurrentOrganization::class)->get()->timezone)->toDateString();
            $client = Client::create(['trade_name' => $locked->name, 'status' => 'onboarding', 'start_date' => $today]);

            if ($locked->contact_name || $locked->email || $locked->phone) {
                $client->contacts()->create([
                    'name' => $locked->contact_name ?: $locked->name, 'email' => $locked->email,
                    'phone' => $locked->phone, 'is_primary' => true,
                ]);
            }

            if ($withService) {
                $client->services()->create([
                    'service_id' => $locked->service_id, 'amount' => $locked->estimated_value,
                    'billing' => $locked->billing, 'status' => 'active', 'start_date' => $today,
                ]);
            }

            $client->log('Cliente criado a partir de um lead do CRM.');
            $locked->forceFill(['client_id' => $client->id])->save();
            $locked->log('Lead convertido em cliente.');

            return $client;
        });

        Audit::record('lead.converted', $lead, ['lead' => $lead->name]);

        return response()->json(['client_id' => $client->id], 201);
    }

    public function destroy(Lead $lead)
    {
        Gate::authorize('crm.manage');

        $lead->delete();
        Audit::record('lead.deleted', $lead, ['lead' => $lead->name]);

        return response()->noContent();
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'contact_name' => ['nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:191'],
            'phone' => ['nullable', 'string', 'max:32', 'regex:/^[0-9+()\-\s]+$/'],
            'source' => ['required', Rule::in(array_keys(CrmOptions::SOURCES))],
            'service_id' => ['nullable', 'integer'],
            'estimated_value' => ['required', 'numeric', 'decimal:0,2', 'min:0', 'max:999999999.99'],
            'billing' => ['required', Rule::in(array_keys(ClientOptions::BILLING))],
            'owner_id' => ['nullable', 'integer'],
            'next_follow_up' => ['nullable', 'date_format:Y-m-d'],
            'follow_up_note' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:5000'],
        ]);

        // Consultas com escopo da organização: ids de outra agência não são aceitos.
        if (! empty($data['service_id'])) {
            Service::findOrFail($data['service_id']);
        }

        if (! empty($data['owner_id']) && ! Membership::whereKey($data['owner_id'])->exists()) {
            throw ValidationException::withMessages(['owner_id' => 'Responsável inválido.']);
        }

        return $data;
    }

    private function card(Lead $lead, string $today): array
    {
        $followUp = $lead->next_follow_up?->toDateString();

        return $lead->only('id', 'name', 'contact_name', 'estimated_value', 'billing', 'stage_id', 'client_id') + [
            'service' => $lead->service?->name,
            'owner' => $lead->owner?->user->name,
            'next_follow_up' => $followUp,
            'follow_up_note' => $lead->follow_up_note,
            'overdue' => $followUp !== null && $followUp < $today,
        ];
    }

    private function present(Lead $lead): array
    {
        $lead->load(['stage', 'service', 'owner.user', 'activities.user', 'proposals']);

        return $lead->only(
            'id', 'name', 'contact_name', 'email', 'phone', 'source', 'service_id', 'estimated_value', 'billing',
            'owner_id', 'follow_up_note', 'notes', 'lost_reason', 'stage_id', 'client_id',
        ) + [
            'next_follow_up' => $lead->next_follow_up?->toDateString(),
            'stage_kind' => $lead->stage->kind,
            'service' => $lead->service?->name,
            'owner' => $lead->owner?->user->name,
            'activities' => $lead->activities->sortByDesc(fn (LeadActivity $a) => [$a->occurred_at->timestamp, $a->id])->values()
                ->map(fn (LeadActivity $a) => [
                    'id' => $a->id, 'type' => $a->type, 'body' => $a->body,
                    'user' => $a->user?->name, 'occurred_at' => $a->occurred_at->toIso8601String(),
                ]),
            'proposals' => $lead->proposals->sortByDesc('number')->values()->map(fn ($p) => ProposalController::present($p)),
        ];
    }
}
