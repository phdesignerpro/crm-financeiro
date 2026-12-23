<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectTemplate;
use App\Support\CurrentOrganization;
use App\Support\ProjectOptions;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ProjectTemplateController extends Controller
{
    public function index()
    {
        Gate::authorize('projects.view');

        return ProjectTemplate::orderBy('name')->get(['id', 'name', 'tasks']);
    }

    public function store(Request $request)
    {
        Gate::authorize('projects.manage');

        return response()->json(ProjectTemplate::create($this->validated($request))->only('id', 'name', 'tasks'), 201);
    }

    public function update(Request $request, ProjectTemplate $template)
    {
        Gate::authorize('projects.manage');
        $template->update($this->validated($request, $template->id));

        return $template->only('id', 'name', 'tasks');
    }

    /** Salva as tarefas de um projeto como modelo, com prazos relativos ao início. */
    public function fromProject(Request $request, Project $project)
    {
        Gate::authorize('projects.manage');

        $name = $request->validate(['name' => $this->nameRules()])['name'];
        $start = $project->start_date ? CarbonImmutable::parse($project->start_date->toDateString()) : null;
        $tasks = $project->tasks()->whereNull('parent_id')->orderByRaw('due_date is null')->orderBy('due_date')->orderBy('id')->limit(100)->get()
            ->map(fn ($t) => [
                'title' => $t->title,
                'priority' => $t->priority,
                'offset_days' => $start && $t->due_date ? max(0, (int) $start->diffInDays(CarbonImmutable::parse($t->due_date->toDateString()))) : null,
                'checklist' => array_column($t->checklist ?? [], 'text'),
                'is_delivery' => $t->is_delivery,
            ])->all();
        abort_if($tasks === [], 422, 'O projeto não tem tarefas.');

        return response()->json(ProjectTemplate::create(['name' => $name, 'tasks' => $tasks])->only('id', 'name', 'tasks'), 201);
    }

    public function destroy(ProjectTemplate $template)
    {
        Gate::authorize('projects.manage');
        $template->delete();

        return response()->noContent();
    }

    private function nameRules(?int $ignore = null): array
    {
        return ['required', 'string', 'max:120', Rule::unique('project_templates', 'name')
            ->where('organization_id', app(CurrentOrganization::class)->id())->ignore($ignore)];
    }

    private function validated(Request $request, ?int $ignore = null): array
    {
        $data = $request->validate([
            'name' => $this->nameRules($ignore),
            'tasks' => ['required', 'array', 'min:1', 'max:100'],
            'tasks.*.title' => ['required', 'string', 'max:200'],
            'tasks.*.priority' => ['required', Rule::in(array_keys(ProjectOptions::PRIORITIES))],
            'tasks.*.offset_days' => ['nullable', 'integer', 'min:0', 'max:730'],
            'tasks.*.checklist' => ['present', 'array', 'max:50'],
            'tasks.*.checklist.*' => ['required', 'string', 'max:200'],
            'tasks.*.is_delivery' => ['required', 'boolean'],
        ]);
        $data['tasks'] = array_map(fn ($t) => [
            'title' => $t['title'], 'priority' => $t['priority'], 'offset_days' => $t['offset_days'] ?? null,
            'checklist' => array_values($t['checklist']), 'is_delivery' => (bool) $t['is_delivery'],
        ], array_values($data['tasks']));

        return $data;
    }
}
