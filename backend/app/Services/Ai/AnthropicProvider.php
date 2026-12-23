<?php

namespace App\Services\Ai;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIException;
use Anthropic\Core\Exceptions\APIStatusException;
use GuzzleHttp\Client as Guzzle;
use Psr\Http\Client\ClientInterface;

class AnthropicProvider implements AiProvider
{
    /** Modelos com fallback automático no servidor quando um filtro de segurança recusa o pedido. */
    private const FALLBACK = ['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5'];

    public function models(string $key): array
    {
        try {
            return array_values(array_map(fn ($m) => $m->id, $this->client($key, 20)->models->list(limit: 100)->getItems()));
        } catch (APIException $e) {
            throw $this->error($e);
        }
    }

    public function generate(string $key, string $model, string $system, string $prompt, array $schema): array
    {
        $request = [
            'maxTokens' => 16000,
            'model' => $model,
            'system' => $system,
            'messages' => [['role' => 'user', 'content' => $prompt]],
            'outputConfig' => ['format' => ['type' => 'json_schema', 'schema' => $schema]],
        ];

        try {
            $client = $this->client($key, 150);
            $message = in_array($model, self::FALLBACK, true)
                ? $client->beta->messages->create(...$request, fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'])
                : $client->messages->create(...$request);
        } catch (APIException $e) {
            throw $this->error($e);
        }

        [$input, $output] = [$message->usage->inputTokens, $message->usage->outputTokens];
        if ($message->stopReason !== 'end_turn') {
            throw new AiException($message->stopReason === 'refusal' ? 'O modelo recusou o pedido.' : 'O modelo não concluiu a resposta. Tente novamente ou use outro modelo.', $input, $output);
        }

        $text = '';
        foreach ($message->content as $block) {
            if ($block->type === 'text') {
                $text = $block->text;
            }
        }
        $data = json_decode($text, true);
        if (! is_array($data)) {
            throw new AiException('A resposta do modelo veio em formato inesperado.', $input, $output);
        }

        return ['data' => $data, 'model' => (string) $message->model, 'input' => $input, 'output' => $output];
    }

    private function client(string $key, int $timeout): Client
    {
        // Chave sempre explícita: nunca usar variáveis de ambiente do servidor.
        return new Client(apiKey: $key, requestOptions: ['transporter' => $this->transporter($timeout), 'maxRetries' => 0]);
    }

    protected function transporter(int $timeout): ClientInterface
    {
        return new Guzzle(['timeout' => $timeout]);
    }

    private function error(APIException $e): AiException
    {
        return AiException::fromStatus($e instanceof APIStatusException ? $e->status : null);
    }
}
