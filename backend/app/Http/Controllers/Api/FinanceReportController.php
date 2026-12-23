<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Audit;
use App\Services\FinanceReport;
use App\Services\Pdf;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class FinanceReportController extends Controller
{
    public function __construct(private FinanceReport $report) {}

    /** Lido a cada uso: a instância do controlador pode sobreviver a mais de uma requisição. */
    private function context(): CurrentOrganization
    {
        return app(CurrentOrganization::class);
    }

    public function summary(Request $request)
    {
        Gate::authorize('finance.view');

        return $this->build($request);
    }

    public function pdf(Request $request, Pdf $pdf)
    {
        Gate::authorize('finance.view');

        $html = view('pdf.finance', ['report' => $this->build($request), 'organization' => $this->context()->get()])->render();
        Audit::record('finance.exported', null, ['relatorio' => 'PDF']);

        return response($pdf->fromHtml($html), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="relatorio-financeiro.pdf"',
        ]);
    }

    private function build(Request $request): array
    {
        $today = CarbonImmutable::now($this->context()->get()->timezone);
        $filters = $request->validate(['from' => ['nullable', 'date_format:Y-m'], 'to' => ['nullable', 'date_format:Y-m', 'after_or_equal:from']]);
        $to = CarbonImmutable::parse(($filters['to'] ?? $today->format('Y-m')).'-01');
        $from = CarbonImmutable::parse(($filters['from'] ?? $to->subMonthsNoOverflow(5)->format('Y-m')).'-01');
        abort_if($from->diffInMonths($to) > 36, 422, 'Escolha um período de até 3 anos.');

        return $this->report->build($from, $to, $today->toDateString());
    }
}
