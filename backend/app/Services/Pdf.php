<?php

namespace App\Services;

use Dompdf\Dompdf;
use Dompdf\Options;

/** PDF gerado no próprio servidor, sem acesso à rede, PHP ou JavaScript no documento. */
class Pdf
{
    public function fromHtml(string $html): string
    {
        $options = new Options;
        $options->set('isRemoteEnabled', false);
        $options->set('isPhpEnabled', false);
        $options->set('isJavascriptEnabled', false);
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('fontCache', storage_path('framework/cache'));
        $options->set('tempDir', storage_path('framework/cache'));

        $pdf = new Dompdf($options);
        $pdf->loadHtml($html, 'UTF-8');
        $pdf->setPaper('A4');
        $pdf->render();

        return (string) $pdf->output();
    }
}
