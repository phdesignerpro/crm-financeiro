<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdAccount;
use App\Models\AdCampaign;
use App\Models\AdMetric;
use App\Models\AdNote;
use App\Models\Client;
use App\Models\GoogleSetting;
use App\Services\AdCsv;
use App\Services\AdImporter;
use App\Services\Ai\AiException;
use App\Services\Ai\Intelligence;
use App\Services\Audit;
use App\Services\Google\AdSync as GoogleAdSync;
use App\Services\Google\GoogleException;
use App\Services\Meta\AdSync;
use App\Services\Meta\MetaException;
use App\Services\TrafficInsights;
use App\Services\TrafficReport;
use App\Services\WeeklyReport;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\File;

class TrafficController extends Controller
{
    private const PLATFORMS = ['meta' => 'Meta Ads', 'google' => 'Google Ads'];

    public function accounts()
    {
        Gate::authorize('traffic.view');

        return [
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
            'accounts' => AdAccount::with('client')->whereHas('client', fn ($q) => $q->whereNull('deleted_at'))->orderBy('name')->get()
                ->map(fn ($a) => $this->account($a)),
        ];
    }

    public function storeAccount(Request $request)
    {
        Gate::authorize('traffic.manage');

        $account = AdAccount::create($this->accountData($request));

        return response()->json($this->account($account), 201);
    }

    public function updateAccount(Request $request, AdAccount $account)
    {
        Gate::authorize('traffic.manage');
        $account->update($this->accountData($request, $account));

        return $this->account($account);
    }

    public function destroyAccount(AdAccount $account)
    {
        Gate::authorize('traffic.manage');

        $account->delete(); // campanhas, métricas e anotações vão junto
        Audit::record('traffic.account_deleted', $account, ['conta' => $account->name]);

        return response()->noContent();
    }

    public function report(Request $request, TrafficReport $report)
    {
        Gate::authorize('traffic.view');

        $zone = app(CurrentOrganization::class)->get()->timezone;
        $filters = $request->validate([
            'client_id' => ['nullable', 'integer'],
            'account_id' => ['nullable', 'integer'],
            'from' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:2000-01-01'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from', 'before:2100-01-01'],
        ] + TrafficReport::comparisonRules());
        $to = CarbonImmutable::parse($filters['to'] ?? CarbonImmutable::now($zone)->toDateString());
        $from = CarbonImmutable::parse($filters['from'] ?? $to->startOfMonth()->toDateString());
        $days = (int) $from->diffInDays($to) + 1;

        $accounts = AdAccount::whereHas('client', fn ($q) => $q->whereNull('deleted_at'))
            ->when($filters['client_id'] ?? null, fn ($q, $id) => $q->where('client_id', $id))
            ->when($filters['account_id'] ?? null, fn ($q, $id) => $q->where('id', $id))->get()->keyBy('id');
        $ids = $accounts->keys()->all();

        $rows = $report->rows($ids, $from, $to);
        [$compareFrom, $compareTo] = TrafficReport::comparison($from, $to, $filters['compare_from'] ?? null, $filters['compare_to'] ?? null);
        $previous = $report->rows($ids, $compareFrom, $compareTo);
        // Até 3 meses, um ponto por dia; acima disso, por mês.
        $monthly = $days > 93;
        $bucket = fn (string $date) => substr($date, 0, $monthly ? 7 : 10);
        $grouped = $rows->groupBy(fn ($r) => $bucket((string) $r->date));
        $series = [];
        for ($day = $monthly ? $from->startOfMonth() : $from; $day <= $to; $day = $monthly ? $day->addMonth() : $day->addDay()) {
            $key = $bucket($day->toDateString());
            $metrics = $report->metrics($grouped[$key] ?? collect());
            $series[] = ['date' => $key] + array_intersect_key($metrics, array_flip(['spend', 'impressions', 'clicks', 'leads', 'cpl']));
        }

        $campaigns = $rows->groupBy('campaign_id')->map(function ($group) use ($report, $accounts) {
            $account = $accounts[$group->first()->account_id];
            $metrics = $report->metrics($group);
            $target = $account->target_cpl === null ? null : (float) $account->target_cpl;

            return $metrics + [
                'id' => (int) $group->first()->campaign_id, 'name' => $group->first()->campaign, 'account' => $account->name, 'platform' => $account->platform,
                'target' => $target,
                // Acima da meta, ou gastou mais que uma meta inteira sem nenhum lead.
                'above_target' => $target !== null && ($metrics['cpl'] !== null ? $metrics['cpl'] > $target : $metrics['spend'] > $target),
            ];
        })->sortByDesc('spend')->values();
        $totals = $report->metrics($rows);
        $before = $report->metrics($previous);

        return [
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'totals' => $totals,
            'previous' => $before,
            'compare' => ['from' => $compareFrom->toDateString(), 'to' => $compareTo->toDateString()],
            'series' => $series,
            'granularity' => $monthly ? 'month' : 'day',
            'last_date' => $rows->max(fn ($r) => substr((string) $r->date, 0, 10)),
            'campaigns' => $campaigns,
            'insights' => app(TrafficInsights::class)->build($totals, $before, $campaigns->all()),
        ];
    }

    /** Mensagem pronta para o cliente. Sem datas, usa a última semana completa (segunda a domingo). */
    public function weekly(Request $request, TrafficReport $report, WeeklyReport $writer)
    {
        Gate::authorize('traffic.view');
        $week = $this->week($request, $report);
        $zone = app(CurrentOrganization::class)->get()->timezone;

        // Conta integrada e sincronizada antes do fim do período pode estar com dias faltando.
        $end = CarbonImmutable::parse($week['to']->toDateString(), $zone)->addDay();
        $google = GoogleSetting::first()?->refresh_token !== null;
        $linked = $week['accounts']->filter(fn ($a) => $a->external_id && ($a->platform === 'meta' || $google));

        return [
            'period' => ['from' => $week['from']->toDateString(), 'to' => $week['to']->toDateString()],
            'compare' => ['from' => $week['compare'][0]->toDateString(), 'to' => $week['compare'][1]->toDateString()],
            'text' => $week['sections'] ? $writer->text($week['sections'], $week['from'], $week['to'], null, $week['compare']) : null,
            'stale' => $linked->filter(fn ($a) => ! $a->synced_at || CarbonImmutable::parse($a->synced_at)->lt($end))->pluck('name')->values(),
            'sync' => $linked->pluck('id')->values(),
        ];
    }

    /** A mesma mensagem, com a análise escrita pela IA configurada em Intelligence. */
    public function weeklyAnalysis(Request $request, TrafficReport $report, WeeklyReport $writer, Intelligence $intelligence)
    {
        Gate::authorize('traffic.view');
        Gate::authorize('ai.use');
        $notes = $request->validate(['notes' => ['nullable', 'string', 'max:1000']])['notes'] ?? null;
        $week = $this->week($request, $report);
        abort_if(! $week['sections'], 422, 'Sem resultados neste período para analisar.');
        @set_time_limit(200);

        $pick = fn (array $m) => array_intersect_key($m, array_flip(['spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue', 'ctr', 'cpc', 'cpm', 'cpl', 'conversion', 'roas']));
        $platforms = array_map(fn ($s) => [
            'canal' => self::PLATFORMS[$s['platform']],
            'o_que_e_lead' => AdSync::LEAD_EVENTS[$s['kind']]['label'],
            'periodo_atual' => $pick($s['totals']),
            'periodo_anterior' => $pick($s['previous']),
            'campanhas_atual' => array_map(fn ($c) => ['nome' => $c['name']] + $pick($c), $s['campaigns']),
            'campanhas_anterior' => array_map(fn ($c) => ['nome' => $c['name']] + $pick($c), $s['previous_campaigns']),
        ], $week['sections']);
        $ids = $week['accounts']->pluck('id');

        try {
            $analysis = $intelligence->weekly([
                'periodo' => [$week['from']->toDateString(), $week['to']->toDateString()],
                'dias_do_periodo' => (int) $week['from']->diffInDays($week['to']) + 1,
                'periodo_de_comparacao' => [$week['compare'][0]->toDateString(), $week['compare'][1]->toDateString()],
                'dias_da_comparacao' => (int) $week['compare'][0]->diffInDays($week['compare'][1]) + 1,
                'canais' => $platforms,
                'meta_de_custo_por_lead' => $week['accounts']->whereNotNull('target_cpl')->pluck('target_cpl', 'name'),
                'otimizacoes' => AdNote::whereIn('account_id', $ids)->whereBetween('date', [$week['from']->toDateString(), $week['to']->toDateString()])->pluck('body'),
                'observacoes' => $notes,
            ], $request->user()->id);
        } catch (AiException $e) {
            abort(422, $e->getMessage());
        }

        return ['text' => $writer->text($week['sections'], $week['from'], $week['to'], $analysis->result, $week['compare'])];
    }

    private function week(Request $request, TrafficReport $report): array
    {
        $zone = app(CurrentOrganization::class)->get()->timezone;
        $filters = $request->validate([
            'client_id' => ['required', 'integer'],
            'from' => ['nullable', 'date_format:Y-m-d', 'required_with:to', 'after_or_equal:2000-01-01'],
            'to' => ['nullable', 'date_format:Y-m-d', 'required_with:from', 'after_or_equal:from', 'before:2100-01-01'],
        ] + TrafficReport::comparisonRules());
        $monday = CarbonImmutable::parse(CarbonImmutable::now($zone)->startOfWeek(CarbonImmutable::MONDAY)->toDateString());
        $from = CarbonImmutable::parse($filters['from'] ?? $monday->subDays(7)->toDateString());
        $to = CarbonImmutable::parse($filters['to'] ?? $monday->subDay()->toDateString());
        $days = (int) $from->diffInDays($to) + 1;

        $client = Client::findOrFail($filters['client_id']);
        $accounts = AdAccount::where('client_id', $client->id)->get();
        $ids = $accounts->pluck('id')->all();
        $rows = $report->rows($ids, $from, $to);
        $compare = TrafficReport::comparison($from, $to, $filters['compare_from'] ?? null, $filters['compare_to'] ?? null);
        $previous = $report->rows($ids, ...$compare);
        $campaigns = fn ($set) => $set->groupBy('campaign_id')->map(fn ($g) => ['name' => $g->first()->campaign] + $report->metrics($g))->values()->all();

        $sections = [];
        foreach ($accounts->groupBy('platform')->sortKeysDesc() as $platform => $group) {
            $own = $group->pluck('id')->all();
            $now = $rows->whereIn('account_id', $own);
            $old = $previous->whereIn('account_id', $own);
            if ($now->isEmpty() && $old->isEmpty()) {
                continue;
            }
            $kinds = $platform === 'meta' ? $group->pluck('lead_event')->unique() : collect(['form']);
            $sections[] = [
                'platform' => $platform,
                'kind' => $kinds->count() === 1 ? $kinds->first() : 'both',
                'totals' => $report->metrics($now),
                'previous' => $report->metrics($old),
                'campaigns' => $campaigns($now),
                'previous_campaigns' => $campaigns($old),
            ];
        }

        return compact('from', 'to', 'compare', 'accounts', 'sections');
    }

    /** Com `dry_run`, apenas mostra o que seria importado. */
    public function import(Request $request, AdAccount $account, AdCsv $csv)
    {
        Gate::authorize('traffic.manage');

        $data = $request->validate([
            'file' => ['required', File::default()->max(5 * 1024), 'extensions:csv,tsv,txt'],
            'dry_run' => ['required', 'boolean'],
            'mapping' => ['nullable', 'json'],
            'format' => ['nullable', Rule::in(['br', 'en'])],
        ]);
        $mapping = [];
        foreach (json_decode($data['mapping'] ?? '[]', true) ?: [] as $field => $column) {
            if (isset(AdCsv::FIELDS[$field])) {
                $mapping[$field] = is_int($column) ? $column : null;
            }
        }

        $parsed = $csv->parse($request->file('file')->getContent(), $mapping, $data['format'] ?? null);
        $rows = collect($parsed['rows']);
        $preview = [
            'headers' => $parsed['headers'], 'mapping' => $parsed['mapping'], 'format' => $parsed['format'], 'fields' => AdCsv::FIELDS,
            'rows' => $rows->count(), 'skipped' => $parsed['skipped'],
            'from' => $rows->min('date'), 'to' => $rows->max('date'),
            'campaigns' => $rows->pluck('campaign')->unique()->values()->take(100),
            'totals' => ['spend' => round($rows->sum('spend'), 2), 'clicks' => (int) $rows->sum('clicks'), 'leads' => round($rows->sum('leads'), 2), 'sales' => round($rows->sum('sales'), 2)],
        ];

        if ($request->boolean('dry_run')) {
            return $preview;
        }

        abort_if($rows->isEmpty(), 422, 'Nada para importar. Confira as colunas.');
        app(AdImporter::class)->save($account, $rows->all());
        Audit::record('traffic.imported', $account, ['conta' => $account->name, 'linhas' => $rows->count()]);

        return $preview;
    }

    /** Apaga as métricas de um período, para desfazer uma importação errada. */
    public function clear(Request $request, AdAccount $account)
    {
        Gate::authorize('traffic.manage');

        $data = $request->validate(['from' => ['required', 'date_format:Y-m-d'], 'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from']]);
        $campaigns = AdCampaign::where('account_id', $account->id)->pluck('id');
        $deleted = AdMetric::whereIn('campaign_id', $campaigns)->whereBetween('date', [$data['from'], $data['to']])->delete();
        Audit::record('traffic.cleared', $account, ['conta' => $account->name, 'linhas' => $deleted]);

        return ['deleted' => $deleted];
    }

    /** Busca os resultados na API da plataforma da conta. */
    public function sync(Request $request, AdAccount $account)
    {
        $sync = app($account->platform === 'google' ? GoogleAdSync::class : AdSync::class);
        Gate::authorize('traffic.manage');
        $data = $request->validate([
            'from' => ['nullable', 'required_with:to', 'date_format:Y-m-d'],
            'to' => ['nullable', 'required_with:from', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $from = isset($data['from']) ? CarbonImmutable::parse($data['from']) : null;
        $to = isset($data['to']) ? CarbonImmutable::parse($data['to']) : null;
        if ($from) {
            // A Meta guarda cerca de 37 meses; o Google segue o mesmo limite aqui.
            abort_if($from->lt(CarbonImmutable::now()->subMonths(37)), 422, 'A busca vai só até 37 meses atrás.');
            abort_if($from->diffInDays($to) >= 366, 422, 'Busque até um ano por vez.');
        }
        @set_time_limit(300);

        try {
            $rows = $sync->account($account, $from, $to);
        } catch (MetaException|GoogleException $e) {
            abort(422, $e->getMessage());
        }

        return ['rows' => $rows];
    }

    public function notes(AdAccount $account)
    {
        Gate::authorize('traffic.view');

        return AdNote::with('user')->where('account_id', $account->id)->orderByDesc('date')->orderByDesc('id')->limit(200)->get()
            ->map(fn ($n) => ['id' => $n->id, 'date' => $n->date->toDateString(), 'body' => $n->body, 'user' => $n->user?->name]);
    }

    public function storeNote(Request $request, AdAccount $account)
    {
        Gate::authorize('traffic.manage');

        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d'], 'body' => ['required', 'string', 'max:2000']]);
        AdNote::create($data + ['account_id' => $account->id, 'user_id' => $request->user()->id]);

        return response()->noContent();
    }

    public function destroyNote(AdNote $note)
    {
        Gate::authorize('traffic.manage');
        $note->delete();

        return response()->noContent();
    }

    private function accountData(Request $request, ?AdAccount $account = null): array
    {
        $client = Client::findOrFail($request->validate(['client_id' => ['required', 'integer']])['client_id']);
        $platform = $request->validate(['platform' => ['required', Rule::in(array_keys(self::PLATFORMS))]])['platform'];

        return ['client_id' => $client->id, 'platform' => $platform] + $request->validate([
            'name' => ['required', 'string', 'max:120', Rule::unique('ad_accounts', 'name')->where('client_id', $client->id)->where('platform', $platform)->ignore($account?->id)],
            'external_id' => ['nullable', 'string', 'max:64'],
            'target_cpl' => ['nullable', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999.99'],
        ]);
    }

    private function account(AdAccount $a): array
    {
        return $a->only('id', 'client_id', 'platform', 'name', 'external_id', 'target_cpl', 'synced_at', 'sync_error') + ['client' => $a->client()->withTrashed()->value('trade_name')];
    }
}
