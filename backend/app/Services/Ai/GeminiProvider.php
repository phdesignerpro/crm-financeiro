<?php

namespace App\Services\Ai;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

class GeminiProvider implements AiProvider
{
    private const BASE = 'https://generativelanguage.googleapis.com/v1beta';

    public function models(string $key): array
    {
        try {
            $response = $this->http($key, 20)->get(self::BASE.'/models', ['pageSize' => 200]);
        } catch (ConnectionException) {
            throw AiException::fromStatus(null);
        }
        if ($response->failed()) {
            throw AiException::fromStatus($response->status());
        }

        return collect($response->json('models'))
            ->filter(fn ($m) => in_array('generateContent', $m['supportedGenerationMethods'] ?? [], true))
            ->map(fn ($m) => str_replace('models/', '', $m['name']))->sort()->values()->all();
    }

    public function generate(string $key, string $model, string $system, string $prompt, array $schema): array
    {
        try {
            $response = $this->http($key, 150)->post(self::BASE.'/models/'.rawurlencode($model).':generateContent', [
                'systemInstruction' => ['parts' => [['text' => $system]]],
                'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
                'generationConfig' => ['responseMimeType' => 'application/json', 'responseJsonSchema' => $schema],
            ]);
        } catch (ConnectionException) {
            throw AiException::fromStatus(null);
        }
        if ($response->failed()) {
            throw AiException::fromStatus($response->status());
        }

        $input = (int) $response->json('usageMetadata.promptTokenCount');
        $output = (int) $response->json('usageMetadata.candidatesTokenCount') + (int) $response->json('usageMetadata.thoughtsTokenCount');
        $text = collect($response->json('candidates.0.content.parts'))->reject(fn ($p) => $p['thought'] ?? false)->pluck('text')->implode('');
        $data = json_decode($text, true);
        if ($response->json('candidates.0.finishReason') !== 'STOP' || ! is_array($data)) {
            throw new AiException('O modelo não concluiu a resposta. Tente novamente ou use outro modelo.', $input, $output);
        }

        return ['data' => $data, 'model' => $model, 'input' => $input, 'output' => $output];
    }

    private function http(string $key, int $timeout): PendingRequest
    {
        return Http::withHeaders(['x-goog-api-key' => $key])->acceptJson()->timeout($timeout);
    }
}
