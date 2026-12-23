<?php

namespace App\Services;

use App\Models\Lead;
use App\Models\Organization;
use App\Models\Proposal;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Support\Facades\Storage;

/** PDF gerado no próprio servidor (dompdf), sem serviço externo. */
class ProposalPdf
{
    public function render(Proposal $proposal, Lead $lead, Organization $organization): string
    {
        $options = new Options;
        // Sem acesso à rede, sem PHP e sem JavaScript dentro do documento.
        $options->set('isRemoteEnabled', false);
        $options->set('isPhpEnabled', false);
        $options->set('isJavascriptEnabled', false);
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('fontCache', storage_path('framework/cache'));
        $options->set('tempDir', storage_path('framework/cache'));

        $logo = $organization->logo_path && Storage::disk('local')->exists($organization->logo_path)
            ? 'data:image/png;base64,'.base64_encode(Storage::disk('local')->get($organization->logo_path))
            : null;

        $pdf = new Dompdf($options);
        $pdf->loadHtml(view('pdf.proposal', compact('proposal', 'lead', 'organization', 'logo'))->render(), 'UTF-8');
        $pdf->setPaper('A4');
        $pdf->render();

        return (string) $pdf->output();
    }
}
