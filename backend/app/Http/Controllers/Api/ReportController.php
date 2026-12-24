<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiAnalysis;
use App\Models\Client;
use App\Models\Report;
use App\Models\ReportLink;
use App\Services\Ai\AiException;
use App\Services\Ai\Intelligence;
use App\Services\Audit;
use App\Services\ClientReport;
use App\Services\Pdf;
use App\Services\TrafficReport;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

class ReportController extends Controller
{
    public function index()
    {
        Gate::authorize('reports.view');

        return [
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
            'reports' => Report::with('client')->whereHas('client', fn ($q) => $q->whereNull('deleted_at'))->orderByDesc('id')->limit(200)->get()
                ->map(fn ($r) => $this->card($r)),
        ];
    }

    public function store(Request $request, ClientReport $builder)
    {
        Gate::authorize('reports.manage');

        $data = $request->validate([
            'client_id' => ['required', 'integer'],
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
        ] + TrafficReport::comparisonRules());
        $compare = empty($data['compare_from']) ? null : ['from' => $data['compare_from'], 'to' => $data['compare_to']];
        $client = Client::findOrFail($data['client_id']);
        [$from, $to] = [CarbonImmutable::parse($data['from']), CarbonImmutable::parse($data['to'])];

        $report = Report::create([
            'client_id' => $client->id, 'period_from' => $from, 'period_to' => $to, 'created_by' => $request->user()->id,
            'title' => mb_substr("{$client->trade_name} · {$from->format('d/m/Y')} a {$to->format('d/m/Y')}", 0, 191),
            'data' => $builder->build($client, $from, $to, $compare),
        ]);

        return response()->json($this->present($report), 201);
    }

    public function show(Report $report)
    {
        Gate::authorize('reports.view');

        return $this->present($report);
    }

    public function update(Request $request, Report $report)
    {
        Gate::authorize('reports.manage');
        $report->update($request->validate(['title' => ['required', 'string', 'max:191'], 'summary' => ['nullable', 'string', 'max:10000']]));

        return $this->present($report);
    }

    /** Recalcula os números (depois de importar ou corrigir dados). */
    public function refresh(Report $report, ClientReport $builder)
    {
        Gate::authorize('reports.manage');
        $report->update(['data' => $builder->build($report->client, $report->period_from->toImmutable(), $report->period_to->toImmutable(), $report->data['compare'] ?? null)]);

        return $this->present($report);
    }

    public function destroy(Report $report)
    {
        Gate::authorize('reports.manage');
        $report->delete();
        Audit::record('report.deleted', $report, ['relatorio' => $report->title]);

        return response()->noContent();
    }

    public function analyze(Request $request, Report $report, Intelligence $intelligence)
    {
        Gate::authorize('ai.use');
        @set_time_limit(200);

        try {
            $intelligence->analyze($report, $request->user()->id);
        } catch (AiException $e) {
            abort(422, $e->getMessage());
        }

        return $this->present($report);
    }

    public function pdf(Request $request, Report $report, Pdf $pdf)
    {
        Gate::authorize('reports.view');

        return self::document($report, $pdf, $request->boolean('internal'), Gate::allows('finance.view'));
    }

    public static function document(Report $report, Pdf $pdf, bool $internal, bool $finance)
    {
        $html = view('pdf.report', [
            'report' => $report, 'data' => $report->data, 'internal' => $internal, 'finance' => $finance,
            'client' => $report->client->trade_name, 'organization' => app(CurrentOrganization::class)->get(),
        ])->render();
        $name = 'relatorio-'.($internal ? 'interno-' : '').Str::slug($report->client->trade_name).'-'.$report->period_to->format('Y-m').'.pdf';

        return response($pdf->fromHtml($html), 200, ['Content-Type' => 'application/pdf', 'Content-Disposition' => "attachment; filename=\"{$name}\""]);
    }

    public function createLink(Request $request, Report $report)
    {
        Gate::authorize('reports.manage');
        $days = $request->validate(['days' => ['required', 'integer', 'between:1,90']])['days'];
        $token = Str::random(48);
        ReportLink::create(['report_id' => $report->id, 'token_hash' => hash('sha256', $token), 'expires_at' => now()->addDays((int) $days)]);
        Audit::record('report.link_created', $report, ['relatorio' => $report->title]);

        return response()->json(['url' => rtrim(config('app.url'), '/').'/relatorio#'.$token], 201);
    }

    public function revokeLink(ReportLink $link)
    {
        Gate::authorize('reports.manage');
        $link->update(['revoked_at' => now()]);
        Audit::record('report.link_revoked', $link);

        return response()->noContent();
    }

    private function card(Report $r): array
    {
        return ['id' => $r->id, 'title' => $r->title, 'client' => $r->client->trade_name, 'period_from' => $r->period_from->toDateString(), 'period_to' => $r->period_to->toDateString(), 'created_at' => $r->created_at];
    }

    private function present(Report $r): array
    {
        $data = $r->data;
        if (! Gate::allows('finance.view')) {
            unset($data['internal']['income'], $data['internal']['expense']);
        }
        $analysis = AiAnalysis::with('user')->where('report_id', $r->id)->where('status', 'done')->latest('id')->first();

        return $this->card($r) + [
            'summary' => $r->summary,
            'data' => $data,
            'analysis' => $analysis ? ['result' => $analysis->result, 'model' => $analysis->model, 'user' => $analysis->user?->name, 'created_at' => $analysis->created_at] : null,
            'links' => ReportLink::where('report_id', $r->id)->whereNull('revoked_at')->where('expires_at', '>', now())->orderByDesc('id')->get()->map->only('id', 'created_at', 'expires_at'),
        ];
    }
}
