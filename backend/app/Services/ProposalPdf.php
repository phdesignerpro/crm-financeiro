<?php

namespace App\Services;

use App\Models\Lead;
use App\Models\Organization;
use App\Models\Proposal;
use Illuminate\Support\Facades\Storage;

/** PDF gerado no próprio servidor (dompdf), sem serviço externo. */
class ProposalPdf
{
    public function render(Proposal $proposal, Lead $lead, Organization $organization): string
    {
        $logo = $organization->logo_path && Storage::disk('local')->exists($organization->logo_path)
            ? 'data:image/png;base64,'.base64_encode(Storage::disk('local')->get($organization->logo_path))
            : null;

        return (new Pdf)->fromHtml(view('pdf.proposal', compact('proposal', 'lead', 'organization', 'logo'))->render());
    }
}
