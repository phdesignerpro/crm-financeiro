<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\Membership;
use App\Models\Project;
use App\Models\ProjectTemplate;
use App\Models\Task;
use App\Models\TimeEntry;
use App\Services\Audit;
use App\Support\ProjectOptions;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProjectController extends Controller
{
    public function index(Request $request)
    {
        Gate::authorize('projects.view');

        $filters = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'status' => ['nullable', 'string', 'max:12']]);

        return $this->withProgress(Project::with(['client', 'owner.user']))
            ->when($filters['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->when($filters['search'] ?? null, fn ($q, $s) => $q->where('name', 'like', '%'.addcslashes($s, '%_\\').'%'))
            ->orderByRaw('due_date is null')->orderBy('due_date')->orderBy('name')
            ->paginate(24)->through(fn (Project $p) => $this->present($p));
    }

    /** Listas auxiliares dos formulários: não exigem acesso ao cadastro de clientes. */
    public function options()
    {
        Gate::authorize('projects.view');

        return [
            'members' => Membership::with('user')->where('is_active', true)->get()
                ->map(fn (Membership $m) => ['id' => $m->id, 'name' => $m->user->name, 'me' => $m->user_id === auth()->id()])->sortBy('name')->values(),
            'clients' => Client::orderBy('trade_name')->get(['id', 'trade_name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->trade_name]),
        ];
    }

    public function store(Request $request)
    {
        Gate::authorize('projects.manage');

        $data = $this->validated($request);
        $templateId = $request->validate(['template_id' => ['nullable', 'integer']])['template_id'] ?? null;
        $template = $templateId ? ProjectTemplate::findOrFail($templateId) : null;

        $project = DB::transaction(function () use ($data, $template) {
            $project = Project::create($data);
            $start = $project->start_date ? CarbonImmutable::parse($project->start_date->toDateString()) : null;

            foreach ($template?->tasks ?? [] as $item) {
                $task = new Task([
                    'title' => $item['title'],
                    'priority' => $item['priority'],
                    'due_date' => $start && $item['offset_days'] !== null ? $start->addDays($item['offset_days']) : null,
                    'checklist' => array_map(fn ($text) => ['text' => $text, 'done' => false], $item['checklist']),
                    'is_delivery' => $item['is_delivery'],
                ]);
                $task->project_id = $project->id;
                $task->save();
                $task->log("Criada pelo modelo \"{$template->name}\".");
            }

            return $project;
        });

        Audit::record('project.created', $project, ['projeto' => $project->name]);

        return response()->json($this->present($this->withProgress(Project::query())->find($project->id)), 201);
    }

    public function show(Project $project)
    {
        Gate::authorize('projects.view');

        $project = $this->withProgress(Project::with(['client', 'owner.user']))->findOrFail($project->id);
        $time = TimeEntry::with('user')->whereHas('task', fn ($q) => $q->where('project_id', $project->id))->whereNotNull('minutes')->get();

        return $this->present($project) + [
            'description' => $project->description,
            'time' => [
                'total' => (int) $time->sum('minutes'),
                'by_member' => $time->groupBy('user_id')->map(fn ($e) => ['name' => $e->first()->user->name, 'minutes' => (int) $e->sum('minutes')])->sortByDesc('minutes')->values(),
            ],
        ];
    }

    public function update(Request $request, Project $project)
    {
        Gate::authorize('projects.manage');

        $project->update($this->validated($request));

        return $this->present($this->withProgress(Project::with(['client', 'owner.user']))->find($project->id));
    }

    public function destroy(Project $project)
    {
        Gate::authorize('projects.manage');

        $project->delete();
        Audit::record('project.deleted', $project, ['projeto' => $project->name]);

        return response()->noContent();
    }

    private function withProgress($query)
    {
        return $query->withCount(['tasks', 'tasks as done_count' => fn ($q) => $q->where('status', 'done')]);
    }

    private function present(Project $p): array
    {
        return $p->only('id', 'name', 'status', 'client_id', 'owner_id') + [
            'start_date' => $p->start_date?->toDateString(),
            'due_date' => $p->due_date?->toDateString(),
            'client' => $p->client?->trade_name,
            'owner' => $p->owner?->user->name,
            'tasks_count' => (int) $p->tasks_count,
            'done_count' => (int) $p->done_count,
            'progress' => $p->tasks_count ? (int) floor($p->done_count / $p->tasks_count * 100) : 0,
        ];
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'client_id' => ['nullable', 'integer'],
            'description' => ['nullable', 'string', 'max:5000'],
            'status' => ['required', Rule::in(array_keys(ProjectOptions::PROJECT_STATUSES))],
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'due_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_date'],
            'owner_id' => ['nullable', 'integer'],
        ]);

        if (! empty($data['client_id'])) {
            Client::findOrFail($data['client_id']);
        }

        if (! empty($data['owner_id']) && ! Membership::whereKey($data['owner_id'])->exists()) {
            throw ValidationException::withMessages(['owner_id' => 'Responsável inválido.']);
        }

        return $data;
    }
}
