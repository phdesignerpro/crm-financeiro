<?php

namespace App\Services\Ai;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

class OpenAiProvider implements AiProvider
{
    private const BASE = 'https://api.openai.com/v1';

    public function models(string $key): array
    {
        try {
            $response = $this->http($key, 20)->get(self::BASE.'/models');
        } catch (ConnectionException) {
            throw AiException::fromStatus(null);
        }
        if ($response->failed()) {
            throw AiException::fromStatus($response->status());
        }

        return collect($response->json('data'))->pluck('id')
            ->reject(fn ($id) => preg_match('/embedding|tts|whisper|dall-e|image|audio|realtime|moderation|transcribe|sora/', $id))->sort()->values()->all();
    }

    public function generate(string $key, string $model, string $system, string $prompt, array $schema): array
    {
        try {
            $response = $this->http($key, 220)->post(self::BASE.'/chat/completions', [
                'model' => $model,
                'messages' => [['role' => 'system', 'content' => $system], ['role' => 'user', 'content' => $prompt]],
                'max_completion_tokens' => 16000,
                'response_format' => ['type' => 'json_schema', 'json_schema' => ['name' => 'analise', 'strict' => true, 'schema' => $schema]],
            ]);
        } catch (ConnectionException) {
            throw AiException::fromStatus(null);
        }
        if ($response->failed()) {
            throw AiException::fromStatus($response->status());
        }

        [$input, $output] = [(int) $response->json('usage.prompt_tokens'), (int) $response->json('usage.completion_tokens')];
        $data = json_decode((string) $response->json('choices.0.message.content'), true);
        if ($response->json('choices.0.finish_reason') !== 'stop' || ! is_array($data)) {
            throw new AiException('O modelo não concluiu a resposta. Tente novamente ou use outro modelo.', $input, $output);
        }

        return ['data' => $data, 'model' => (string) ($response->json('model') ?: $model), 'input' => $input, 'output' => $output];
    }

    private function http(string $key, int $timeout): PendingRequest
    {
        return Http::withToken($key)->acceptJson()->timeout($timeout);
    }
}
