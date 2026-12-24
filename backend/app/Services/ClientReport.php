<?php

namespace App\Services;

use App\Models\AdAccount;
use App\Models\AdNote;
use App\Models\Client;
use App\Models\FinanceEntry;
use App\Models\SiteLog;
use App\Models\SocialPost;
use App\Models\Task;
use App\Models\TimeEntry;
use App\Support\CurrentOrganization;
use Carbon\CarbonImmutable;

/** Fotografia dos números do período, calculada pelo servidor. A chave `internal` nunca vai ao cliente. */
class ClientReport
{
    public function __construct(private TrafficReport $traffic) {}

    public function build(Client $client, CarbonImmutable $from, CarbonImmutable $to, ?array $compare = null): array
    {
        $zone = app(CurrentOrganization::class)->get()->timezone;
        $start = CarbonImmutable::parse($from->toDateString(), $zone)->startOfDay()->utc();
        $end = CarbonImmutable::parse($to->toDateString(), $zone)->endOfDay()->utc();
        [$compareFrom, $compareTo] = TrafficReport::comparison($from, $to, $compare['from'] ?? null, $compare['to'] ?? null);

        $accounts = AdAccount::where('client_id', $client->id)->get()->keyBy('id');
        $rows = $this->traffic->rows($accounts->keys()->all(), $from, $to);
        $before = $this->traffic->rows($accounts->keys()->all(), $compareFrom, $compareTo);
        $byCampaign = $before->groupBy('campaign_id');
        $traffic = $rows->isEmpty() && $before->isEmpty() ? null : [
            'totals' => $this->traffic->metrics($rows),
            'previous' => $this->traffic->metrics($before),
            'campaigns' => $rows->groupBy('campaign_id')->map(fn ($group) => [
                'name' => $group->first()->campaign, 'platform' => $accounts[$group->first()->account_id]->platform,
                'previous' => $byCampaign->has($group->first()->campaign_id) ? $this->traffic->metrics($byCampaign[$group->first()->campaign_id]) : null,
            ] + $this->traffic->metrics($group))->sortByDesc('spend')->take(30)->values()->all(),
        ];

        $posts = SocialPost::where('client_id', $client->id);
        $published = (clone $posts)->where('status', 'published')->whereBetween('published_at', [$start, $end])->orderBy('published_at')->limit(200)->get();
        $planned = (clone $posts)->whereBetween('scheduled_at', [$start, $end])->get();

        // Só o que foi marcado como entrega aparece para o cliente.
        $tasks = Task::whereHas('project', fn ($q) => $q->where('client_id', $client->id))->where('status', 'done')->whereBetween('completed_at', [$start, $end]);
        $time = TimeEntry::whereBetween('work_date', [$from->toDateString(), $to->toDateString()])
            ->whereIn('task_id', Task::withTrashed()->whereHas('project', fn ($q) => $q->withTrashed()->where('client_id', $client->id))->select('id'));
        $money = FinanceEntry::where('client_id', $client->id)->whereBetween('competence', [$from->startOfMonth()->toDateString(), $to->toDateString()]);
        $logs = SiteLog::whereBetween('date', [$from->toDateString(), $to->toDateString()])
            ->join('sites', 'sites.id', '=', 'site_logs.site_id')->where('sites.client_id', $client->id)->orderBy('date')->limit(100)->get(['site_logs.date', 'site_logs.body', 'sites.name']);

        return [
            'compare' => ['from' => $compareFrom->toDateString(), 'to' => $compareTo->toDateString()],
            'traffic' => $traffic,
            'social' => [
                'published' => $published->map(fn ($p) => ['title' => $p->title, 'date' => $p->published_at->timezone($zone)->toDateString(), 'platforms' => $p->platforms, 'url' => $p->published_url])->all(),
                'counts' => ['planned' => $planned->count(), 'published' => $published->count(), 'waiting' => $planned->where('status', 'client')->count()],
            ],
            'deliveries' => (clone $tasks)->where('is_delivery', true)->orderBy('completed_at')->limit(200)->get()
                ->map(fn ($t) => ['title' => $t->title, 'date' => $t->completed_at->timezone($zone)->toDateString()])->all(),
            'maintenance' => $logs->groupBy('name')->map(fn ($g, $name) => ['site' => $name, 'count' => $g->count()])->values()->all(),
            'internal' => [
                'tasks_done' => (clone $tasks)->count(),
                'minutes' => (int) $time->sum('minutes'),
                'income' => round((float) (clone $money)->where('kind', 'income')->sum('amount'), 2),
                'expense' => round((float) (clone $money)->where('kind', 'expense')->sum('amount'), 2),
                'targets' => $accounts->whereNotNull('target_cpl')->map(fn ($a) => ['account' => $a->name, 'target_cpl' => (float) $a->target_cpl])->values()->all(),
                'optimizations' => AdNote::whereIn('account_id', $accounts->keys())->whereBetween('date', [$from->toDateString(), $to->toDateString()])->orderBy('date')->limit(100)->get()
                    ->map(fn ($n) => ['date' => $n->date->toDateString(), 'body' => $n->body])->all(),
                'maintenance' => $logs->map(fn ($l) => ['site' => $l->name, 'date' => substr((string) $l->getRawOriginal('date'), 0, 10), 'body' => $l->body])->all(),
            ],
        ];
    }
}
