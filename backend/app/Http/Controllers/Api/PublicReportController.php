<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\Report;
use App\Models\ReportLink;
use App\Services\Pdf;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\URL;

/** Versão do cliente, sem login, pelo código do link. Nada da chave `internal` sai daqui. */
class PublicReportController extends Controller
{
    public function show(Request $request)
    {
        $token = $request->validate(['token' => ['required', 'string', 'max:100']])['token'];
        $link = ReportLink::withoutGlobalScope('organization')->where('token_hash', hash('sha256', $token))->first();
        $report = $this->report($link);
        $organization = app(CurrentOrganization::class)->get();

        return [
            'agency' => $organization->name,
            'color' => $organization->primary_color,
            'client' => $report->client->trade_name,
            'period_from' => $report->period_from->toDateString(),
            'period_to' => $report->period_to->toDateString(),
            'summary' => $report->summary,
            'data' => Arr::except($report->data, 'internal'),
            'pdf_url' => URL::temporarySignedRoute('report-link.pdf', now()->addHour(), ['link' => $link->id], absolute: false),
        ];
    }

    public function pdf(int $link, Pdf $pdf)
    {
        $report = $this->report(ReportLink::withoutGlobalScope('organization')->find($link));

        return ReportController::document($report, $pdf, internal: false, finance: false);
    }

    private function report(?ReportLink $link): Report
    {
        $gone = 'Link inválido ou expirado. Peça um novo à agência.';
        abort_unless($link?->isActive(), 404, $gone);
        app(CurrentOrganization::class)->set($link->organization);
        $report = Report::findOrFail($link->report_id);
        abort_unless(Client::whereKey($report->client_id)->exists(), 404, $gone);

        return $report;
    }
}
