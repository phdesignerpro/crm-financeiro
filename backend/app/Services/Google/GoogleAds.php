<?php

namespace App\Services\Google;

use App\Models\GoogleSetting;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * OAuth e consultas (GAQL) da Google Ads API. O "developer token" foi desativado pelo Google:
 * o nível de acesso é o do projeto do Google Cloud dono do client ID.
 */
class GoogleAds
{
    private const BASE = 'https://googleads.googleapis.com/v26/';

    private const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';

    private const TOKEN = 'https://oauth2.googleapis.com/token';

    /** @var array<int, array{0: string, 1: int}> token de acesso por organização, só em memória */
    private array $access = [];

    public static function redirectUri(): string
    {
        return rtrim((string) config('app.url'), '/').'/api/integrations/google/callback';
    }

    public function authorizeUrl(GoogleSetting $settings, string $state): string
    {
        return self::AUTH.'?'.http_build_query([
            'client_id' => $settings->client_id,
            'redirect_uri' => self::redirectUri(),
            'response_type' => 'code',
            'scope' => 'https://www.googleapis.com/auth/adwords',
            // offline + consent: garante o token de renovação, usado pelo cron.
            'access_type' => 'offline',
            'prompt' => 'consent',
            'state' => $state,
        ]);
    }

    /** Troca o código devolvido pelo Google pelo token de renovação. */
    public function exchange(GoogleSetting $settings, string $code): string
    {
        $tokens = $this->token($settings, ['grant_type' => 'authorization_code', 'code' => $code, 'redirect_uri' => self::redirectUri()]);

        return $tokens['refresh_token'] ?? throw new GoogleException('O Google não devolveu o token de renovação. Tente conectar de novo.');
    }

    public function revoke(string $refreshToken): void
    {
        try {
            Http::asForm()->timeout(20)->post('https://oauth2.googleapis.com/revoke', ['token' => $refreshToken]);
        } catch (ConnectionException) {
            // O token local é apagado de qualquer forma.
        }
    }

    /**
     * Contas de anúncios que o usuário conectado enxerga, inclusive as de contas administradoras.
     *
     * @param  ?GoogleException  $failure  última falha, quando só parte das contas pôde ser lida
     * @return list<array{id: string, name: string, currency: ?string, login_id: string}>
     */
    public function accounts(GoogleSetting $settings, ?GoogleException &$failure = null): array
    {
        $direct = $this->send(fn ($http) => $http->get(self::BASE.'customers:listAccessibleCustomers'), $settings)['resourceNames'] ?? [];
        $accounts = [];
        $failure = null;

        foreach (array_slice($direct, 0, 50) as $resource) {
            $login = str_replace('customers/', '', $resource);
            try {
                $rows = $this->search($settings, $login, $login, 'SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.manager FROM customer_client WHERE customer_client.status = \'ENABLED\'');
            } catch (GoogleException $e) {
                // Conta cancelada ou sem cadastro completo não esconde as outras.
                $failure = $e;

                continue;
            }
            foreach ($rows as $row) {
                $client = $row['customerClient'];
                $id = (string) $client['id'];
                if (! ($client['manager'] ?? false)) {
                    $accounts[$id] ??= ['id' => $id, 'name' => $client['descriptiveName'] ?? $id, 'currency' => $client['currencyCode'] ?? null, 'login_id' => $login];
                }
            }
        }
        if (! $accounts && $failure) {
            throw $failure;
        }

        return array_values($accounts);
    }

    /** Todas as linhas de uma consulta GAQL. */
    public function search(GoogleSetting $settings, string $customerId, ?string $loginId, string $query): array
    {
        $batches = $this->send(
            fn ($http) => $http->withHeaders($loginId ? ['login-customer-id' => $loginId] : [])
                ->post(self::BASE."customers/{$customerId}/googleAds:searchStream", ['query' => $query]),
            $settings,
        );

        return array_merge([], ...array_map(fn ($batch) => $batch['results'] ?? [], $batches));
    }

    private function send(callable $call, GoogleSetting $settings): array
    {
        [$token, $expires] = $this->access[$settings->organization_id] ?? [null, 0];
        if ($expires <= time()) {
            $response = $this->token($settings, ['grant_type' => 'refresh_token', 'refresh_token' => (string) $settings->refresh_token]);
            $token = (string) ($response['access_token'] ?? '');
            $this->access[$settings->organization_id] = [$token, time() + max(0, (int) ($response['expires_in'] ?? 0) - 60)];
        }

        try {
            /** @var Response $response */
            $response = $call(Http::withToken($token)->acceptJson()->timeout(60));
        } catch (ConnectionException) {
            throw new GoogleException('Não foi possível falar com o Google.');
        }
        if ($response->failed()) {
            throw new GoogleException($this->explain($response));
        }

        return $response->json() ?? [];
    }

    private function token(GoogleSetting $settings, array $params): array
    {
        try {
            $response = Http::asForm()->acceptJson()->timeout(30)
                ->post(self::TOKEN, $params + ['client_id' => $settings->client_id, 'client_secret' => $settings->client_secret]);
        } catch (ConnectionException) {
            throw new GoogleException('Não foi possível falar com o Google.');
        }
        if ($response->failed()) {
            throw new GoogleException(match ($response->json('error')) {
                'invalid_grant' => 'A autorização do Google expirou ou foi revogada. Conecte novamente nas Integrações.',
                'invalid_client' => 'Client ID ou chave secreta do Google incorretos.',
                default => 'O Google recusou a autorização. Confira o client ID, a chave e o endereço de redirecionamento.',
            });
        }

        return $response->json() ?? [];
    }

    private function explain(Response $response): string
    {
        // searchStream devolve o erro dentro de uma lista.
        $error = $response->json('0.error') ?? $response->json('error') ?? [];
        $codes = [];
        foreach ($error['details'] ?? [] as $detail) {
            array_push($codes, ...array_filter([$detail['reason'] ?? null]));
            foreach ($detail['errors'] ?? [] as $item) {
                array_push($codes, ...array_values($item['errorCode'] ?? []));
            }
        }

        return match (true) {
            in_array('CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION', $codes, true) => 'Google: o projeto do Google Cloud só tem acesso a contas de teste. Peça o nível Explorer ou Basic na página da Google Ads API do projeto.',
            in_array('SERVICE_DISABLED', $codes, true) => 'Google: ative a "Google Ads API" no projeto do Google Cloud.',
            in_array('CUSTOMER_NOT_ENABLED', $codes, true) => 'Google: esta conta do Google Ads está desativada ou com o cadastro incompleto.',
            in_array('USER_PERMISSION_DENIED', $codes, true) => 'Google: o usuário conectado não tem acesso a esta conta.',
            default => 'Google: '.($error['message'] ?? 'erro desconhecido'),
        };
    }
}
