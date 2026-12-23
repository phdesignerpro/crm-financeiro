<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiAnalysis;
use App\Models\AiSetting;
use App\Services\Ai\AiException;
use App\Services\Ai\AiProviders;
use App\Services\Ai\Intelligence;
use App\Services\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AiController extends Controller
{
    public function show(Intelligence $intelligence)
    {
        Gate::authorize('ai.manage');
        $settings = AiSetting::first();
        $history = AiAnalysis::with('user')->latest('id')->limit(30)->get();

        return [
            'providers' => AiProviders::NAMES,
            // A chave nunca volta: só os últimos caracteres.
            'settings' => $settings?->only('provider', 'model', 'key_hint', 'monthly_limit', 'price_input', 'price_output'),
            'used' => $intelligence->used(),
            'history' => $history->map(fn ($a) => [
                'id' => $a->id, 'report_id' => $a->report_id, 'model' => $a->model, 'status' => $a->status, 'error' => $a->error, 'user' => $a->user?->name,
                'input_tokens' => $a->input_tokens, 'output_tokens' => $a->output_tokens, 'cost' => $a->cost, 'created_at' => $a->created_at,
            ]),
        ];
    }

    /** Lista os modelos disponíveis para a chave (serve também para testá-la). */
    public function models(Request $request, AiProviders $providers)
    {
        Gate::authorize('ai.manage');
        $data = $request->validate(['provider' => ['required', Rule::in(array_keys(AiProviders::NAMES))], 'api_key' => ['nullable', 'string', 'max:300']]);

        try {
            return ['models' => $providers->get($data['provider'])->models($this->key($data))];
        } catch (AiException $e) {
            throw ValidationException::withMessages(['api_key' => $e->getMessage()]);
        }
    }

    public function update(Request $request)
    {
        Gate::authorize('ai.manage');
        $data = $request->validate([
            'provider' => ['required', Rule::in(array_keys(AiProviders::NAMES))],
            'api_key' => ['nullable', 'string', 'min:10', 'max:300'],
            'model' => ['required', 'string', 'max:100', 'regex:/^[A-Za-z0-9._:\-]+$/'],
            'monthly_limit' => ['required', 'integer', 'between:1,1000'],
            'price_input' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'price_output' => ['nullable', 'numeric', 'min:0', 'max:100000'],
        ]);
        $key = $this->key($data);

        $settings = AiSetting::firstOrNew();
        $settings->fill(['api_key' => $key, 'key_hint' => substr($key, -4)] + $data)->save();
        Audit::record('ai.configured', null, ['provedor' => $data['provider'], 'modelo' => $data['model'], 'chave_alterada' => ! empty($data['api_key'])]);

        return response()->noContent();
    }

    public function destroy()
    {
        Gate::authorize('ai.manage');
        AiSetting::query()->delete();
        Audit::record('ai.removed');

        return response()->noContent();
    }

    /** Chave nova, ou a já salva quando o provedor é o mesmo. */
    private function key(array $data): string
    {
        if (! empty($data['api_key'])) {
            return trim($data['api_key']);
        }
        $saved = AiSetting::where('provider', $data['provider'])->first();

        return $saved?->api_key ?? throw ValidationException::withMessages(['api_key' => 'Informe a chave de API.']);
    }
}
