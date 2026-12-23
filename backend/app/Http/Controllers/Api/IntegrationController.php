<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdAccount;
use App\Models\Client;
use App\Models\MetaSetting;
use App\Models\SocialChannel;
use App\Services\Audit;
use App\Services\Meta\AdSync;
use App\Services\Meta\Graph;
use App\Services\Meta\MetaException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class IntegrationController extends Controller
{
    public function __construct(private Graph $graph) {}

    public function show()
    {
        Gate::authorize('integrations.manage');

        return [
            'meta' => MetaSetting::first()?->only('token_hint', 'account_name', 'sync_every'),
            'lead_events' => array_map(fn ($e) => $e['label'], AdSync::LEAD_EVENTS),
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
            'channels' => SocialChannel::all()->map->only('client_id', 'page_id', 'page_name', 'ig_username'),
            'accounts' => AdAccount::where('platform', 'meta')->whereNotNull('external_id')->get()->map->only('id', 'client_id', 'name', 'external_id', 'lead_event', 'synced_at', 'sync_error'),
        ];
    }

    public function connect(Request $request)
    {
        Gate::authorize('integrations.manage');
        $data = $request->validate([
            'token' => ['nullable', 'string', 'min:30', 'max:600', 'regex:/^[A-Za-z0-9_\-]+$/'],
            'app_secret' => ['nullable', 'string', 'regex:/^[a-f0-9]{32}$/'],
            'sync_every' => ['required', Rule::in([0, 6, 12, 24])],
        ]);
        $settings = MetaSetting::firstOrNew();
        $token = $data['token'] ?? $settings->token ?? throw ValidationException::withMessages(['token' => 'Informe o token.']);
        $secret = $data['app_secret'] ?? $settings->app_secret;

        try {
            $me = $this->graph->get('me', $token, $secret, ['fields' => 'name']);
        } catch (MetaException $e) {
            throw ValidationException::withMessages(['token' => $e->getMessage()]);
        }

        $settings->fill(['token' => $token, 'app_secret' => $secret, 'token_hint' => substr($token, -4), 'account_name' => mb_substr($me['name'] ?? '', 0, 191), 'sync_every' => $data['sync_every']])->save();
        Audit::record('integration.connected', null, ['integracao' => 'Meta', 'token_alterado' => ! empty($data['token'])]);

        return response()->noContent();
    }

    public function disconnect()
    {
        Gate::authorize('integrations.manage');
        MetaSetting::query()->delete();
        SocialChannel::query()->delete();
        Audit::record('integration.removed', null, ['integracao' => 'Meta']);

        return response()->noContent();
    }

    /** Contas de anúncios e Páginas que o token enxerga. */
    public function assets()
    {
        Gate::authorize('integrations.manage');
        [$settings, $pages, $accounts] = $this->load(withAccounts: true);

        return [
            'ad_accounts' => array_map(fn ($a) => ['id' => $a['account_id'], 'name' => $a['name'] ?? $a['account_id'], 'currency' => $a['currency'] ?? null], $accounts),
            // O token da Página nunca vai para o navegador.
            'pages' => array_map(fn ($p) => ['id' => $p['id'], 'name' => $p['name'], 'instagram' => $p['instagram_business_account']['username'] ?? null], $pages),
        ];
    }

    public function linkPage(Request $request)
    {
        Gate::authorize('integrations.manage');
        $data = $request->validate(['client_id' => ['required', 'integer'], 'page_id' => ['required', 'string', 'max:32']]);
        Client::findOrFail($data['client_id']);
        [, $pages] = $this->load();
        $page = collect($pages)->firstWhere('id', $data['page_id']);
        if (! $page || empty($page['access_token'])) {
            throw ValidationException::withMessages(['page_id' => 'Página não encontrada ou sem permissão de publicar.']);
        }

        SocialChannel::updateOrCreate(['client_id' => $data['client_id']], [
            'page_id' => $page['id'], 'page_name' => mb_substr($page['name'], 0, 191), 'page_token' => $page['access_token'],
            'ig_user_id' => $page['instagram_business_account']['id'] ?? null, 'ig_username' => $page['instagram_business_account']['username'] ?? null,
        ]);
        Audit::record('integration.page_linked', null, ['pagina' => $page['name']]);

        return response()->noContent();
    }

    public function unlinkPage(int $client)
    {
        Gate::authorize('integrations.manage');
        SocialChannel::where('client_id', $client)->delete();

        return response()->noContent();
    }

    public function linkAccount(Request $request)
    {
        Gate::authorize('integrations.manage');
        $data = $request->validate([
            'client_id' => ['required', 'integer'],
            'external_id' => ['required', 'string', 'regex:/^\d{5,32}$/'],
            'name' => ['required', 'string', 'max:120'],
            'lead_event' => ['required', Rule::in(array_keys(AdSync::LEAD_EVENTS))],
        ]);
        Client::findOrFail($data['client_id']);

        // Aproveita a conta já criada para importar CSV, com o mesmo ID ou nome.
        $account = AdAccount::where('platform', 'meta')->where('client_id', $data['client_id'])
            ->where(fn ($q) => $q->whereIn('external_id', [$data['external_id'], "act_{$data['external_id']}"])->orWhere('name', $data['name']))->first()
            ?? new AdAccount(['client_id' => $data['client_id'], 'platform' => 'meta', 'name' => $data['name']]);
        $account->forceFill(['external_id' => $data['external_id'], 'lead_event' => $data['lead_event'], 'synced_at' => null, 'sync_error' => null])->save();
        Audit::record('integration.account_linked', $account, ['conta' => $account->name]);

        return response()->noContent();
    }

    private function load(bool $withAccounts = false): array
    {
        $settings = MetaSetting::first() ?? throw ValidationException::withMessages(['token' => 'Conecte a Meta primeiro.']);

        try {
            $pages = $this->graph->all('me/accounts', $settings->token, $settings->app_secret, ['fields' => 'id,name,access_token,instagram_business_account{id,username}', 'limit' => 100]);
            $accounts = $withAccounts ? $this->graph->all('me/adaccounts', $settings->token, $settings->app_secret, ['fields' => 'account_id,name,currency', 'limit' => 200]) : [];
        } catch (MetaException $e) {
            throw ValidationException::withMessages(['token' => $e->getMessage()]);
        }

        return [$settings, $pages, $accounts];
    }
}
