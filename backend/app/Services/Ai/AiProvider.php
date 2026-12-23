<?php

namespace App\Services\Ai;

interface AiProvider
{
    /** @return list<string> */
    public function models(string $key): array;

    /** @return array{data: array, model: string, input: int, output: int} */
    public function generate(string $key, string $model, string $system, string $prompt, array $schema): array;
}
