<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\Membership;
use App\Models\Site;
use App\Models\SiteLog;
use App\Models\SiteRenewal;
use App\Services\Audit;
use App\Services\SiteMonitor;
use App\Services\SiteProbe;
use App\Support\SiteOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class SiteController extends Controller
{
    public function options()
    {
        Gate::authorize('sites.view');

        return [
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
            'members' => Membership::with('user')->where('is_active', true)->get()->map(fn ($m) => ['id' => $m->id, 'name' => $m->user->name])->sortBy('name')->values(),
        ];
    }

    public function index(Request $request)
    {
        Gate::authorize('sites.view');
        $client = $request->validate(['client_id' => ['nullable', 'integer']])['client_id'] ?? null;

        $sites = Site::with(['client', 'assignee.user', 'renewals'])
            ->whereHas('client', fn ($q) => $q->whereNull('deleted_at'))
            ->when($client, fn ($q) => $q->where('client_id', $client))
            // Fora do ar primeiro.
            ->orderByRaw('down_since is null')->orderBy('name')->limit(500)->get();

        return [
            'sites' => $sites->map(fn (Site $s) => $this->card($s)),
            'renewals' => $sites->flatMap(fn (Site $s) => $s->renewals->map(fn ($r) => $this->renewal($r) + ['site' => $s->name, 'client' => $s->client->trade_name]))
                ->sortBy('due_date')->values(),
        ];
    }

    public function store(Request $request)
    {
        Gate::authorize('sites.manage');
        $site = Site::create($this->data($request));

        return response()->json($this->present($site), 201);
    }

    public function show(Site $site)
    {
        Gate::authorize('sites.view');

        return $this->present($site);
    }

    public function update(Request $request, Site $site)
    {
        Gate::authorize('sites.manage');
        $data = $this->data($request);
        // Endereço novo: o resultado antigo não vale mais.
        if ($data['url'] !== $site->url) {
            $site->forceFill(['checked_at' => null, 'http_status' => null, 'response_ms' => null, 'check_error' => null, 'failures' => 0, 'down_since' => null, 'ssl_expires_on' => null, 'ssl_notice' => null]);
        }
        $site->fill($data);
        if (! $site->monitor) {
            $site->forceFill(['failures' => 0, 'down_since' => null]);
        }
        $site->save();

        return $this->present($site);
    }

    public function destroy(Site $site)
    {
        Gate::authorize('sites.manage');
        $site->delete();
        Audit::record('site.deleted', $site, ['site' => $site->name]);

        return response()->noContent();
    }

    public function check(Site $site, SiteMonitor $monitor)
    {
        Gate::authorize('sites.manage');
        $monitor->check($site);

        return $this->present($site->refresh());
    }

    public function storeRenewal(Request $request, Site $site)
    {
        Gate::authorize('sites.manage');
        SiteRenewal::create($this->renewalData($request) + ['site_id' => $site->id]);

        return response()->noContent();
    }

    public function updateRenewal(Request $request, SiteRenewal $renewal)
    {
        Gate::authorize('sites.manage');
        $renewal->fill($this->renewalData($request));
        if ($renewal->isDirty('due_date')) {
            $renewal->forceFill(['notice' => null]);
        }
        $renewal->save();

        return response()->noContent();
    }

    /** Marca como pago/renovado: avança para o próximo ciclo, ou encerra se for único. */
    public function renew(SiteRenewal $renewal)
    {
        Gate::authorize('sites.manage');
        $label = $renewal->description ?: SiteOptions::KINDS[$renewal->kind];
        SiteLog::create(['site_id' => $renewal->site_id, 'user_id' => auth()->id(), 'date' => now()->toDateString(), 'body' => "Renovado: {$label} (vencimento {$renewal->due_date->format('d/m/Y')})."]);

        if ($renewal->period_months) {
            $renewal->forceFill(['due_date' => $renewal->due_date->addMonthsNoOverflow($renewal->period_months), 'notice' => null])->save();
        } else {
            $renewal->delete();
        }

        return response()->noContent();
    }

    public function destroyRenewal(SiteRenewal $renewal)
    {
        Gate::authorize('sites.manage');
        $renewal->delete();

        return response()->noContent();
    }

    public function storeLog(Request $request, Site $site)
    {
        Gate::authorize('sites.manage');
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d'], 'body' => ['required', 'string', 'max:2000']]);
        SiteLog::create($data + ['site_id' => $site->id, 'user_id' => $request->user()->id]);

        return response()->noContent();
    }

    public function destroyLog(SiteLog $log)
    {
        Gate::authorize('sites.manage');
        $log->delete();

        return response()->noContent();
    }

    private function data(Request $request): array
    {
        $data = $request->validate([
            'client_id' => ['required', 'integer'],
            'assignee_id' => ['nullable', 'integer'],
            'name' => ['required', 'string', 'max:120'],
            'url' => ['required', 'string', 'max:500', 'url:http,https'],
            'type' => ['required', Rule::in(array_keys(SiteOptions::TYPES))],
            'platform' => ['nullable', 'string', 'max:80'],
            'hosting' => ['nullable', 'string', 'max:120'],
            'access_location' => ['nullable', 'string', 'max:191'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'monitor' => ['required', 'boolean'],
        ]);
        Client::findOrFail($data['client_id']);
        if ($data['assignee_id'] ?? null) {
            Membership::where('is_active', true)->findOrFail($data['assignee_id']);
        }
        // Senha embutida no endereço não é guardada.
        abort_if(parse_url($data['url'], PHP_URL_USER) !== null, 422, 'Informe o endereço sem usuário e senha.');

        return $data;
    }

    private function renewalData(Request $request): array
    {
        return $request->validate([
            'kind' => ['required', Rule::in(array_keys(SiteOptions::KINDS))],
            'description' => ['nullable', 'string', 'max:191'],
            'due_date' => ['required', 'date_format:Y-m-d'],
            'period_months' => ['nullable', 'integer', 'between:1,120'],
        ]);
    }

    private function renewal(SiteRenewal $r): array
    {
        return ['id' => $r->id, 'site_id' => $r->site_id, 'kind' => $r->kind, 'description' => $r->description, 'due_date' => $r->due_date->toDateString(), 'period_months' => $r->period_months];
    }

    private function card(Site $s): array
    {
        return [
            'id' => $s->id, 'client_id' => $s->client_id, 'client' => $s->client->trade_name, 'name' => $s->name, 'url' => $s->url, 'type' => $s->type,
            'assignee' => $s->assignee?->user?->name, 'monitor' => $s->monitor,
            'state' => ! $s->monitor ? 'off' : ($s->down_since ? 'down' : ($s->checked_at === null ? 'pending' : (SiteProbe::isUp($s->http_status) ? 'up' : 'failing'))),
            'checked_at' => $s->checked_at, 'down_since' => $s->down_since, 'http_status' => $s->http_status, 'response_ms' => $s->response_ms,
            'check_error' => $s->check_error, 'ssl_expires_on' => $s->ssl_expires_on?->toDateString(),
        ];
    }

    private function present(Site $s): array
    {
        return $this->card($s->load(['client', 'assignee.user'])) + $s->only('assignee_id', 'platform', 'hosting', 'access_location', 'notes') + [
            'renewals' => $s->renewals()->get()->map(fn ($r) => $this->renewal($r)),
            'logs' => SiteLog::with('user')->where('site_id', $s->id)->orderByDesc('date')->orderByDesc('id')->limit(100)->get()
                ->map(fn ($l) => ['id' => $l->id, 'date' => $l->date->toDateString(), 'body' => $l->body, 'user' => $l->user?->name]),
        ];
    }
}
