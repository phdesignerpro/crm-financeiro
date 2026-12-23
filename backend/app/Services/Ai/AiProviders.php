<?php

namespace App\Services\Ai;

class AiProviders
{
    public const NAMES = ['anthropic' => 'Anthropic (Claude)', 'openai' => 'OpenAI (GPT)', 'gemini' => 'Google (Gemini)'];

    public function get(string $provider): AiProvider
    {
        return app(match ($provider) {
            'anthropic' => AnthropicProvider::class,
            'openai' => OpenAiProvider::class,
            'gemini' => GeminiProvider::class,
        });
    }
}
