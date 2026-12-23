<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Models\Organization;
use App\Models\Proposal;
use App\Services\Audit;
use App\Services\ProposalPdf;
use App\Support\ClientOptions;
use App\Support\CrmOptions;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ProposalController extends Controller
{
    public function store(Request $request, Lead $lead, CurrentOrganization $context)
    {
        Gate::authorize('crm.manage');

        $data = $this->validated($request);

        $proposal = DB::transaction(function () use ($data, $lead, $context) {
            // Trava a organização para numerar sem repetição.
            Organization::whereKey($context->id())->lockForUpdate()->first();

            $proposal = new Proposal($data);
            $proposal->lead_id = $lead->id;
            $proposal->number = (int) Proposal::max('number') + 1;
            $proposal->created_by = auth()->id();
            $proposal->recalculate();
            $proposal->save();
            $lead->log("Proposta {$proposal->code()} criada.");

            return $proposal;
        });

        Audit::record('proposal.created', $proposal, ['proposta' => $proposal->code()]);

        return response()->json(self::present($proposal), 201);
    }

    public function update(Request $request, Proposal $proposal)
    {
        Gate::authorize('crm.manage');
        abort_unless($proposal->status === 'draft', 422, 'Somente rascunhos podem ser editados. Duplique a proposta para criar uma nova versão.');

        $proposal->fill($this->validated($request));
        $proposal->recalculate();
        $proposal->save();

        return self::present($proposal);
    }

    public function status(Request $request, Proposal $proposal)
    {
        Gate::authorize('crm.manage');

        $status = $request->validate(['status' => ['required', Rule::in(['sent', 'accepted', 'rejected'])]])['status'];
        $allowed = ['draft' => ['sent'], 'sent' => ['accepted', 'rejected']];
        abort_unless(in_array($status, $allowed[$proposal->status] ?? [], true), 422, 'Mudança de situação não permitida.');

        $proposal->forceFill(['status' => $status])->save();
        $proposal->lead()->first()?->log("Proposta {$proposal->code()}: ".mb_strtolower(CrmOptions::PROPOSAL_STATUSES[$status]).'.');
        Audit::record('proposal.status_changed', $proposal, ['proposta' => $proposal->code(), 'situacao' => CrmOptions::PROPOSAL_STATUSES[$status]]);

        return self::present($proposal);
    }

    public function destroy(Proposal $proposal)
    {
        Gate::authorize('crm.manage');
        abort_unless($proposal->status === 'draft', 422, 'Somente rascunhos podem ser excluídos.');

        $proposal->lead()->first()?->log("Proposta {$proposal->code()} excluída.");
        $proposal->delete();

        return response()->noContent();
    }

    public function pdf(Proposal $proposal, ProposalPdf $pdf, CurrentOrganization $context)
    {
        Gate::authorize('crm.view');

        $lead = $proposal->lead()->withTrashed()->first();

        return response($pdf->render($proposal, $lead, $context->get()), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="proposta-'.$proposal->code().'.pdf"',
        ]);
    }

    public static function present(Proposal $proposal): array
    {
        return $proposal->only('id', 'title', 'status', 'introduction', 'terms', 'items', 'total_monthly', 'total_one_time') + [
            'code' => $proposal->code(),
            'valid_until' => $proposal->valid_until?->toDateString(),
        ];
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'valid_until' => ['nullable', 'date_format:Y-m-d'],
            'introduction' => ['nullable', 'string', 'max:5000'],
            'terms' => ['nullable', 'string', 'max:5000'],
            'items' => ['required', 'array', 'min:1', 'max:50'],
            'items.*.description' => ['required', 'string', 'max:500'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:10000'],
            'items.*.unit_price' => ['required', 'numeric', 'decimal:0,2', 'min:0', 'max:99999999.99'],
            'items.*.billing' => ['required', Rule::in(array_keys(ClientOptions::BILLING))],
        ]);
    }
}
