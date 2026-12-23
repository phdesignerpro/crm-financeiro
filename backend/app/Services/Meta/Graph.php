<?php

namespace App\Services\Meta;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/** Chamadas à Graph API. Versão conforme o SDK oficial da Meta 27.0. */
class Graph
{
    private const BASE = 'https://graph.facebook.com/v27.0/';

    public function get(string $path, string $token, ?string $secret, array $params = []): array
    {
        return $this->send('get', $path, $token, $secret, $params);
    }

    public function post(string $path, string $token, ?string $secret, array $params = []): array
    {
        return $this->send('post', $path, $token, $secret, $params);
    }

    public function delete(string $path, string $token, ?string $secret): array
    {
        return $this->send('delete', $path, $token, $secret, []);
    }

    /** Percorre as páginas pelo cursor (a URL "next" traz o token e não é usada). */
    public function all(string $path, string $token, ?string $secret, array $params = [], int $maxPages = 20): array
    {
        $items = [];
        for ($page = 0; $page < $maxPages; $page++) {
            $result = $this->get($path, $token, $secret, $params);
            array_push($items, ...($result['data'] ?? []));
            if (empty($result['paging']['next']) || empty($result['paging']['cursors']['after'])) {
                return $items;
            }
            $params['after'] = $result['paging']['cursors']['after'];
        }

        throw new MetaException('Dados demais em uma só consulta. Sincronize um período menor.');
    }

    private function send(string $method, string $path, string $token, ?string $secret, array $params): array
    {
        $params['access_token'] = $token;
        if ($secret) {
            $params['appsecret_proof'] = hash_hmac('sha256', $token, $secret);
        }

        try {
            $request = Http::acceptJson()->timeout(60);
            /** @var Response $response */
            $response = match ($method) {
                'get' => $request->get(self::BASE.$path, $params),
                'post' => $request->asForm()->post(self::BASE.$path, $params),
                'delete' => $request->withQueryParameters($params)->delete(self::BASE.$path),
            };
        } catch (ConnectionException) {
            // A mensagem original traz a URL com o token: não repassar. Num POST, não se sabe se chegou.
            throw new MetaException('Não foi possível falar com a Meta.', uncertain: $method !== 'get');
        }

        if ($response->failed()) {
            $error = $response->json('error', []);
            $message = $error['error_user_msg'] ?? $error['message'] ?? 'Erro desconhecido';
            if (($error['code'] ?? null) === 190) {
                $message = 'Token inválido ou expirado. Gere um novo nas Integrações.';
            }

            throw new MetaException('Meta: '.str_replace([$token, (string) $secret ?: "\0"], '***', $message), uncertain: $method !== 'get' && $response->serverError());
        }

        return $response->json() ?? [];
    }
}
