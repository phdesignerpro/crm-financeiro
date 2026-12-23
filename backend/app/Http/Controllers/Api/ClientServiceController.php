<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\ClientService;
use App\Models\Service;
use App\Services\Audit;
use App\Support\ClientOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ClientServiceController extends Controller
{
    public function index(Client $client)
    {
        Gate::authorize('clients.view');

        return $client->services()->with('service')->orderByDesc('start_date')->get()->map(fn ($s) => $this->present($s));
    }

    public function store(Request $request, Client $client)
    {
        $item = $this->save($request, $client, $client->services()->make());

        return response()->json($this->present($item), 201);
    }

    public function update(Request $request, Client $client, ClientService $service)
    {
        return $this->present($this->save($request, $client, $service));
    }

    public function destroy(Client $client, ClientService $service)
    {
        $this->authorizeWrite();

        $name = $service->service->name;
        $service->delete();
        $client->log("Serviço removido: {$name}.");
        Audit::record('client.service_removed', $client, ['cliente' => $client->trade_name, 'servico' => $name]);

        return response()->noContent();
    }

    /** Contratar serviço envolve valor: exige as duas permissões. */
    private function authorizeWrite(): void
    {
        Gate::authorize('clients.manage');
        Gate::authorize('clients.financial');
    }

    private function save(Request $request, Client $client, ClientService $item): ClientService
    {
        $this->authorizeWrite();

        $data = $request->validate([
            'service_id' => ['required', 'integer'],
            'amount' => ['required', 'numeric', 'decimal:0,2', 'min:0', 'max:999999999.99'],
            'due_day' => ['nullable', 'integer', 'min:1', 'max:31'],
            'billing' => ['required', Rule::in(array_keys(ClientOptions::BILLING))],
            'status' => ['required', Rule::in(array_keys(ClientOptions::SERVICE_STATUSES))],
            'start_date' => ['required', 'date_format:Y-m-d'],
            'end_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'description' => ['nullable', 'string', 'max:255'],
        ]);

        $service = Service::findOrFail($data['service_id']); // escopo da organização
        $new = ! $item->exists;
        $item->fill($data)->save();
        $item->setRelation('service', $service);

        $client->log(($new ? 'Serviço contratado: ' : 'Contratação atualizada: ').$service->name.'.');
        Audit::record($new ? 'client.service_added' : 'client.service_updated', $client, ['cliente' => $client->trade_name, 'servico' => $service->name]);

        return $item;
    }

    private function present(ClientService $item): array
    {
        return [
            'id' => $item->id,
            'service_id' => $item->service_id,
            'name' => $item->service->name,
            'type' => $item->service->type,
            'billing' => $item->billing,
            'due_day' => $item->due_day,
            'status' => $item->status,
            'start_date' => $item->start_date->toDateString(),
            'end_date' => $item->end_date?->toDateString(),
            'description' => $item->description,
        ] + (Gate::allows('clients.financial') ? ['amount' => $item->amount] : []);
    }
}
