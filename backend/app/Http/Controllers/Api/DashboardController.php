<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdAccount;
use App\Models\Client;
use App\Models\ClientActivity;
use App\Models\ClientService;
use App\Models\Lead;
use App\Models\Project;
use App\Models\Proposal;
use App\Models\Site;
use App\Models\SiteRenewal;
use App\Models\SocialPost;
use App\Models\Task;
use App\Services\FinanceReport;
use App\Services\TrafficReport;
use App\Support\ClientOptions;
use App\Support\CurrentOrganization;
use App\Support\SiteOptions;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Somente números calculados sobre dados cadastrados. "Contratado" não é "recebido":
 * receitas e despesas realizadas chegam com o módulo financeiro (V0.5).
 */
class DashboardController extends Controller
{
    private const RENEWAL_WINDOW_DAYS = 60;

    public function __invoke(Request $request, CurrentOrganization $context)
    {
        Gate::authorize('clients.view');

        $today = CarbonImmutable::now($context->get()->timezone)->startOfDay();

        $filters = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'client_id' => ['nullable', 'integer'],
            'service_type' => ['nullable', Rule::in(array_keys(ClientOptions::SERVICE_TYPES))],
        ]);

        $to = CarbonImmutable::parse($filters['to'] ?? $today->toDateString());
        $from = CarbonImmutable::parse($filters['from'] ?? $to->startOfMonth()->toDateString());
        abort_if($from->diffInMonths($to) > 60, 422, 'Escolha um período de até 5 anos.');

        $clientId = $filters['client_id'] ?? null;
        $type = $filters['service_type'] ?? null;

        $clients = fn (): Builder => Client::query()
            ->when($clientId, fn ($q) => $q->where('id', $clientId))
            ->when($type, fn ($q) => $q->whereHas('services', fn ($s) => $s->where('status', 'active')
                ->whereHas('service', fn ($x) => $x->where('type', $type))));

        // Serviços de clientes não excluídos, já com os filtros.
        $services = fn (): Builder => ClientService::query()
            ->whereHas('client', fn ($q) => $q->when($clientId, fn ($c) => $c->where('id', $clientId)))
            ->when($type, fn ($q) => $q->whereHas('service', fn ($s) => $s->where('type', $type)));

        $newClients = $clients()->whereBetween('start_date', [$from->toDateString(), $to->toDateString()])
            ->pluck('start_date')
            ->countBy(fn ($date) => $date->format('Y-m'));

        $months = [];
        for ($month = $from->startOfMonth(); $month <= $to; $month = $month->addMonth()) {
            $key = $month->format('Y-m');
            $months[] = ['month' => $key, 'count' => $newClients[$key] ?? 0];
        }

        $data = [
            'period' => ['from' => $from->toDateString(), 'to' => $to->toDateString()],
            'clients' => [
                'active' => $clients()->where('status', 'active')->count(),
                'onboarding' => $clients()->where('status', 'onboarding')->count(),
                'paused' => $clients()->where('status', 'paused')->count(),
                'new_in_period' => $newClients->sum(),
            ],
            'new_clients_by_month' => $months,
            'renewals' => $clients()->where('status', '!=', 'ended')
                ->whereNotNull('renewal_date')
                ->where('renewal_date', '<=', $today->addDays(self::RENEWAL_WINDOW_DAYS)->toDateString())
                ->orderBy('renewal_date')->limit(10)->get()
                ->map(fn (Client $c) => [
                    'id' => $c->id, 'name' => $c->trade_name, 'date' => $c->renewal_date->toDateString(),
                    'overdue' => $c->renewal_date->toDateString() < $today->toDateString(),
                ]),
            'activities' => ClientActivity::with(['client', 'user'])
                ->whereHas('client', fn ($q) => $q->whereIn('id', $clients()->select('id')))
                ->orderByDesc('occurred_at')->orderByDesc('id')->limit(8)->get()
                ->map(fn (ClientActivity $a) => [
                    'id' => $a->id, 'client_id' => $a->client_id, 'client' => $a->client->trade_name,
                    'body' => $a->body, 'user' => $a->user?->name, 'occurred_at' => $a->occurred_at->toIso8601String(),
                ]),
        ];

        if (Gate::allows('crm.view')) {
            $open = fn () => Lead::query()->whereHas('stage', fn ($q) => $q->where('kind', 'open'));
            $data['crm'] = [
                'open_leads' => $open()->count(),
                'sent_proposals' => Proposal::where('status', 'sent')->whereHas('lead')->count(),
                'follow_ups_due' => $open()->whereNotNull('next_follow_up')->where('next_follow_up', '<=', $today->toDateString())->count(),
            ];
        }

        if (Gate::allows('projects.view')) {
            $open = fn () => Task::query()->whereHas('project')->where('status', '!=', 'done');
            $data['projects'] = [
                'open_tasks' => $open()->count(),
                'overdue' => $open()->where('due_date', '<', $today->toDateString())->count(),
                'deliveries' => $open()->with('project')->where('is_delivery', true)->whereNotNull('due_date')
                    ->where('due_date', '<=', $today->addDays(14)->toDateString())->orderBy('due_date')->limit(8)->get()
                    ->map(fn (Task $t) => ['id' => $t->id, 'project_id' => $t->project_id, 'title' => $t->title, 'project' => $t->project->name, 'due_date' => $t->due_date->toDateString()]),
                'high_priority' => $open()->whereIn('priority', ['high', 'urgent'])->count(),
                'next' => $open()->with('project.client')->orderByRaw('due_date is null')->orderBy('due_date')->orderBy('id')->limit(5)->get()
                    ->map(fn (Task $t) => ['id' => $t->id, 'project_id' => $t->project_id, 'title' => $t->title, 'context' => $t->project->client?->trade_name ?? $t->project->name, 'due_date' => $t->due_date?->toDateString(), 'priority' => $t->priority]),
                'active_count' => Project::where('status', 'active')->count(),
                'active' => Project::with('client')->where('status', 'active')
                    ->withCount(['tasks', 'tasks as done_count' => fn ($q) => $q->where('status', 'done')])
                    ->orderByRaw('due_date is null')->orderBy('due_date')->limit(5)->get()
                    ->map(fn (Project $p) => ['id' => $p->id, 'name' => $p->name, 'client' => $p->client?->trade_name, 'due_date' => $p->due_date?->toDateString(), 'progress' => $p->tasks_count ? (int) floor($p->done_count / $p->tasks_count * 100) : 0]),
            ];
        }

        if (Gate::allows('traffic.view')) {
            $report = app(TrafficReport::class);
            $accounts = AdAccount::whereHas('client', fn ($q) => $q->whereNull('deleted_at'))->pluck('id')->all();
            $data['traffic'] = $report->metrics($report->rows($accounts, $today->startOfMonth(), $today));
        }

        if (Gate::allows('sites.view')) {
            $live = fn ($q) => $q->whereHas('client', fn ($c) => $c->whereNull('deleted_at'));
            $data['sites'] = [
                'down' => Site::where($live)->whereNotNull('down_since')->count(),
                'renewals' => SiteRenewal::with('site.client')->whereHas('site', $live)->where('due_date', '<=', $today->addDays(30))->orderBy('due_date')->limit(8)->get()
                    ->map(fn ($r) => ['id' => $r->id, 'site_id' => $r->site_id, 'label' => ($r->description ?: SiteOptions::KINDS[$r->kind])." · {$r->site->name}", 'client' => $r->site->client->trade_name, 'due_date' => $r->due_date->toDateString()]),
                'ssl' => Site::where($live)->where('monitor', true)->where('ssl_expires_on', '<=', $today->addDays(14))->count(),
            ];
        }

        if (Gate::allows('social.view')) {
            $open = fn () => SocialPost::query()->whereHas('client', fn ($q) => $q->whereNull('deleted_at'));
            $data['social'] = [
                'awaiting' => $open()->where('status', 'client')->count(),
                'changes' => $open()->where('status', 'changes')->count(),
                'next_week' => $open()->where('status', '!=', 'published')->whereBetween('scheduled_at', [now(), now()->addDays(7)])->count(),
                'late' => $open()->where('status', '!=', 'published')->where('scheduled_at', '<', now())->count(),
                'month_total' => $open()->whereBetween('scheduled_at', [$today->startOfMonth()->utc(), $today->endOfMonth()->utc()])->count(),
                'month_published' => $open()->where('status', 'published')->whereBetween('scheduled_at', [$today->startOfMonth()->utc(), $today->endOfMonth()->utc()])->count(),
            ];
        }

        if (Gate::allows('finance.view')) {
            $report = app(FinanceReport::class)->build($today, $today, $today->toDateString());
            $data['finance'] = $report['totals'] + ['received' => $report['months'][0]['received'], 'overdue' => $report['overdue']];
            $data['finance_series'] = app(FinanceReport::class)->build($today->startOfMonth()->subMonthsNoOverflow(5), $today, $today->toDateString())['months'];
        }

        if (Gate::allows('clients.financial')) {
            $data['financial'] = $this->financial($services, $to);
        }

        return $data;
    }

    private function financial(\Closure $services, CarbonImmutable $to): array
    {
        $date = $to->toDateString();

        // Mensalidades vigentes na data final do período, de clientes ativos.
        $recurring = fn (): Builder => $services()
            ->where('billing', 'monthly')->where('client_services.status', 'active')
            ->where('start_date', '<=', $date)
            ->where(fn ($q) => $q->whereNull('end_date')->orWhere('end_date', '>=', $date))
            ->whereHas('client', fn ($q) => $q->where('status', 'active'));

        $byType = $recurring()->join('services', 'services.id', '=', 'client_services.service_id')
            ->groupBy('services.type')
            ->selectRaw('services.type as type, sum(client_services.amount) as total')
            ->toBase()->get()
            ->sortByDesc(fn ($row) => (float) $row->total)
            ->map(fn ($row) => ['type' => $row->type, 'total' => number_format((float) $row->total, 2, '.', '')])
            ->values();

        return [
            'reference_date' => $date,
            'monthly_recurring' => number_format((float) $recurring()->sum('amount'), 2, '.', ''),
            'one_time_in_period' => number_format((float) $services()->where('billing', 'one_time')
                ->whereBetween('start_date', [request('from') ?? $to->startOfMonth()->toDateString(), $date])
                ->sum('amount'), 2, '.', ''),
            'by_service_type' => $byType,
        ];
    }
}
