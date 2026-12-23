<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Service;
use App\Services\Audit;
use App\Support\ClientOptions;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ServiceController extends Controller
{
    public function index()
    {
        Gate::authorize('clients.view');

        return Service::orderBy('name')->get(['id', 'name', 'type', 'is_active']);
    }

    public function store(Request $request)
    {
        Gate::authorize('services.manage');

        $service = Service::create($this->validated($request));
        Audit::record('service.created', $service, ['name' => $service->name]);

        return response()->json($service->only('id', 'name', 'type', 'is_active'), 201);
    }

    public function update(Request $request, Service $service)
    {
        Gate::authorize('services.manage');

        $service->update($this->validated($request, $service));
        Audit::record('service.updated', $service, ['name' => $service->name]);

        return $service->only('id', 'name', 'type', 'is_active');
    }

    private function validated(Request $request, ?Service $service = null): array
    {
        return $request->validate([
            'name' => [
                'required', 'string', 'max:120',
                Rule::unique('services', 'name')->where('organization_id', app(CurrentOrganization::class)->id())->ignore($service?->id),
            ],
            'type' => ['required', Rule::in(array_keys(ClientOptions::SERVICE_TYPES))],
            'is_active' => ['sometimes', 'boolean'],
        ]);
    }
}
