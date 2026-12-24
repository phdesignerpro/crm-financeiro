<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AdAccount;
use App\Models\Client;
use App\Models\GoogleSetting;
use App\Services\Audit;
use App\Services\Google\AdSync;
use App\Services\Google\GoogleAds;
use App\Services\Google\GoogleException;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class GoogleIntegrationController extends Controller
{
    public function __construct(private GoogleAds $google) {}

    public function show()
    {
        Gate::authorize('integrations.manage');
        $settings = GoogleSetting::first();

        return [
            'settings' => $settings ? ['client_id' => $settings->client_id, 'connected' => $settings->refresh_token !== null, 'sync_every' => $settings->sync_every] : null,
            'redirect_uri' => GoogleAds::redirectUri(),
            'lead_events' => AdSync::LEAD_EVENTS,
            'accounts' => AdAccount::where('platform', 'google')->whereNotNull('external_id')->get()->map->only('id', 'client_id', 'name', 'external_id', 'lead_event', 'synced_at', 'sync_error'),
        ];
    }

    public function save(Request $request)
    {
        Gate::authorize('integrations.manage');
        $data = $request->validate([
            'client_id' => ['required', 'string', 'max:191', 'regex:/^[0-9a-z\-]+\.apps\.googleusercontent\.com$/'],
            'client_secret' => ['nullable', 'string', 'min:10', 'max:200', 'regex:/^[A-Za-z0-9_\-]+$/'],
            'sync_every' => ['required', Rule::in([0, 6, 12, 24])],
        ]);
        $settings = GoogleSetting::firstOrNew();
        $secret = $data['client_secret'] ?? $settings->client_secret ?? throw ValidationException::withMessages(['client_secret' => 'Informe a chave secreta do cliente.']);
        // Outro client ID invalida a autorização anterior.
        if ($settings->exists && $settings->client_id !== $data['client_id']) {
            $settings->refresh_token = null;
        }
        $settings->fill(['client_id' => $data['client_id'], 'client_secret' => $secret, 'sync_every' => $data['sync_every']])->save();
        Audit::record('integration.configured', null, ['integracao' => 'Google Ads']);

        return response()->noContent();
    }

    /** Endereço da tela de autorização do Google. */
    public function authorizeUrl(Request $request)
    {
        Gate::authorize('integrations.manage');
        $settings = GoogleSetting::first() ?? throw ValidationException::withMessages(['client_id' => 'Salve o client ID e a chave primeiro.']);
        $state = Str::random(40);
        $request->session()->put('google_oauth', ['state' => $state, 'organization' => app(CurrentOrganization::class)->get()->id]);

        return ['url' => $this->google->authorizeUrl($settings, $state)];
    }

    /** O Google devolve a pessoa para cá. O resultado vai para a tela como código, nunca como texto da URL. */
    public function callback(Request $request)
    {
        Gate::authorize('integrations.manage');
        $pending = $request->session()->pull('google_oauth');
        $settings = GoogleSetting::first();
        $valid = $pending && $settings
            && $pending['organization'] === app(CurrentOrganization::class)->get()->id
            && hash_equals($pending['state'], (string) $request->query('state'));

        if (! $valid) {
            return redirect('/integracoes?google=expirado');
        }
        if (! is_string($code = $request->query('code'))) {
            return redirect('/integracoes?google=cancelado');
        }

        try {
            $settings->update(['refresh_token' => $this->google->exchange($settings, $code)]);
        } catch (GoogleException) {
            return redirect('/integracoes?google=erro');
        }
        Audit::record('integration.connected', null, ['integracao' => 'Google Ads']);

        return redirect('/integracoes?google=ok');
    }

    public function disconnect()
    {
        Gate::authorize('integrations.manage');
        $settings = GoogleSetting::first();
        if ($settings?->refresh_token) {
            $this->google->revoke($settings->refresh_token);
        }
        GoogleSetting::query()->delete();
        Audit::record('integration.removed', null, ['integracao' => 'Google Ads']);

        return response()->noContent();
    }

    public function accounts()
    {
        Gate::authorize('integrations.manage');

        [$settings, $accounts] = $this->load();
        // Vincular usa a mesma lista que a pessoa está vendo, sem consultar o Google de novo.
        Cache::put($this->cacheKey($settings), $accounts, now()->addMinutes(30));

        return ['accounts' => $accounts];
    }

    public function linkAccount(Request $request)
    {
        Gate::authorize('integrations.manage');
        $data = $request->validate([
            'client_id' => ['required', 'integer'],
            'external_id' => ['required', 'string', 'regex:/^\d{8,12}$/'],
            'lead_event' => ['required', Rule::in(array_keys(AdSync::LEAD_EVENTS))],
        ]);
        Client::findOrFail($data['client_id']);
        // O nome e o caminho de acesso vêm do Google, não do navegador.
        $settings = $this->connected();
        $found = collect(Cache::get($this->cacheKey($settings), []))->firstWhere('id', $data['external_id']);
        if (! $found) {
            [, $accounts, $failure] = $this->load();
            $found = collect($accounts)->firstWhere('id', $data['external_id'])
                ?? throw ValidationException::withMessages(['external_id' => $failure?->getMessage() ?? 'Conta não encontrada no Google Ads conectado.']);
        }
        $id = $found['id'];
        $dashed = preg_replace('/^(\d{3})(\d{3})(\d+)$/', '$1-$2-$3', $id);

        // Aproveita a conta já criada para importar CSV, com o mesmo ID ou nome.
        $account = AdAccount::where('platform', 'google')->where('client_id', $data['client_id'])
            ->where(fn ($q) => $q->whereIn('external_id', [$id, $dashed])->orWhere('name', mb_substr($found['name'], 0, 120)))->first()
            ?? new AdAccount(['client_id' => $data['client_id'], 'platform' => 'google', 'name' => mb_substr($found['name'], 0, 120)]);
        $account->forceFill(['external_id' => $id, 'login_id' => $found['login_id'], 'lead_event' => $data['lead_event'], 'synced_at' => null, 'sync_error' => null])->save();
        Audit::record('integration.account_linked', $account, ['conta' => $account->name]);

        return response()->noContent();
    }

    private function connected(): GoogleSetting
    {
        $settings = GoogleSetting::first();
        if (! $settings?->refresh_token) {
            throw ValidationException::withMessages(['client_id' => 'Conecte o Google Ads primeiro.']);
        }

        return $settings;
    }

    /** Muda quando a conexão muda, para não reaproveitar contas de outra autorização. */
    private function cacheKey(GoogleSetting $settings): string
    {
        return "google.accounts.{$settings->organization_id}.".md5((string) $settings->getRawOriginal('refresh_token'));
    }

    /** @return array{0: GoogleSetting, 1: array, 2: ?GoogleException} */
    private function load(): array
    {
        $settings = $this->connected();
        $failure = null;

        try {
            $accounts = $this->google->accounts($settings, $failure);
        } catch (GoogleException $e) {
            throw ValidationException::withMessages(['client_id' => $e->getMessage()]);
        }

        return [$settings, $accounts, $failure];
    }
}
