<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdAccount;
use App\Models\AdCampaign;
use App\Models\AdMetric;
use App\Models\AdNote;
use App\Models\Client;
use App\Services\AdCsv;
use App\Services\Audit;
use App\Services\TrafficReport;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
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
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
        $to = CarbonImmutable::parse($filters['to'] ?? CarbonImmutable::now($zone)->toDateString());
        $from = CarbonImmutable::parse($filters['from'] ?? $to->startOfMonth()->toDateString());
        $days = (int) $from->diffInDays($to) + 1;
        abort_if($days > 400, 422, 'Escolha um período de até 400 dias.');

        $accounts = AdAccount::whereHas('client', fn ($q) => $q->whereNull('deleted_at'))
            ->when($filters['client_id'] ?? null, fn ($q, $id) => $q->where('client_id', $id))
            ->when($filters['account_id'] ?? null, fn ($q, $id) => $q->where('id', $id))->get()->keyBy('id');
        $ids = $accounts->keys()->all();

        $rows = $report->rows($ids, $from, $to);
        // Período anterior com a mesma quantidade de dias.
        $previous = $report->rows($ids, $from->subDays($days), $from->subDay());
        $byDay = $rows->groupBy(fn ($r) => substr((string) $r->date, 0, 10));

        $series = [];
        for ($day = $from; $days <= 93 && $day <= $to; $day = $day->addDay()) {
            $metrics = $report->metrics($byDay[$day->toDateString()] ?? collect());
            $series[] = ['date' => $day->toDateString(), 'spend' => $metrics['spend'], 'leads' => $metrics['leads']];
        }

        return [
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'totals' => $report->metrics($rows),
            'previous' => $report->metrics($previous),
            'series' => $series,
            'last_date' => $rows->max(fn ($r) => substr((string) $r->date, 0, 10)),
            'campaigns' => $rows->groupBy('campaign_id')->map(function ($group) use ($report, $accounts) {
                $account = $accounts[$group->first()->account_id];
                $metrics = $report->metrics($group);
                $target = $account->target_cpl === null ? null : (float) $account->target_cpl;

                return $metrics + [
                    'id' => (int) $group->first()->campaign_id, 'name' => $group->first()->campaign, 'account' => $account->name, 'platform' => $account->platform,
                    // Acima da meta, ou gastou mais que uma meta inteira sem nenhum lead.
                    'above_target' => $target !== null && ($metrics['cpl'] !== null ? $metrics['cpl'] > $target : $metrics['spend'] > $target),
                ];
            })->sortByDesc('spend')->values(),
        ];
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
        $this->save($account, $rows->all());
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

    private function save(AdAccount $account, array $rows): void
    {
        DB::transaction(function () use ($account, $rows) {
            // Serializa importações da mesma conta.
            AdAccount::whereKey($account->id)->lockForUpdate()->first();
            $campaigns = AdCampaign::where('account_id', $account->id)->get()->keyBy(fn ($c) => mb_strtolower($c->name));
            $records = [];
            $now = now();

            foreach ($rows as $row) {
                $key = mb_strtolower($row['campaign']);
                $campaigns[$key] ??= AdCampaign::create(['account_id' => $account->id, 'name' => $row['campaign']]);
                $records[] = collect($row)->except('campaign')->all() + [
                    'organization_id' => $account->organization_id, 'campaign_id' => $campaigns[$key]->id, 'created_at' => $now, 'updated_at' => $now,
                ];
            }

            // Mesmo dia e campanha é substituído, nunca somado.
            foreach (array_chunk($records, 500) as $chunk) {
                AdMetric::query()->upsert($chunk, ['campaign_id', 'date'], ['spend', 'impressions', 'clicks', 'leads', 'sales', 'revenue', 'updated_at']);
            }
        });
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
        return $a->only('id', 'client_id', 'platform', 'name', 'external_id', 'target_cpl') + ['client' => $a->client()->withTrashed()->value('trade_name')];
    }
}
