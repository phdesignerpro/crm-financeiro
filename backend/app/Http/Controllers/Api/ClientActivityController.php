<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientActivity;
use App\Support\ClientOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ClientActivityController extends Controller
{
    public function index(Client $client)
    {
        Gate::authorize('clients.view');

        return $client->activities()->with('user')->orderByDesc('occurred_at')->orderByDesc('id')
            ->paginate(20)->through(fn (ClientActivity $a) => $this->present($a));
    }

    /** Registros manuais. O histórico não é editável: corrija com um novo registro. */
    public function store(Request $request, Client $client)
    {
        Gate::authorize('clients.manage');

        $data = $request->validate([
            'type' => ['required', Rule::in(array_keys(ClientOptions::ACTIVITY_TYPES))],
            'body' => ['required', 'string', 'max:2000'],
        ]);

        return response()->json($this->present($client->log($data['body'], $data['type'])->load('user')), 201);
    }

    private function present(ClientActivity $activity): array
    {
        return [
            'id' => $activity->id,
            'type' => $activity->type,
            'body' => $activity->body,
            'user' => $activity->user?->name,
            'occurred_at' => $activity->occurred_at->toIso8601String(),
        ];
    }
}
