<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Membership;
use App\Models\Project;
use App\Models\Task;
use App\Services\TaskFlow;
use App\Support\CurrentOrganization;
use App\Support\ProjectOptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaskController extends Controller
{
    private const LIMIT = 500;

    public function __construct(private TaskFlow $flow) {}

    /** Alimenta quadro, lista e calendário. */
    public function index(Request $request, CurrentOrganization $context)
    {
        Gate::authorize('projects.view');

        $filters = $request->validate([
            'project_id' => ['nullable', 'integer'],
            'assignee_id' => ['nullable', 'integer'],
            'mine' => ['nullable', 'boolean'],
            'open' => ['nullable', 'boolean'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'search' => ['nullable', 'string', 'max:100'],
        ]);
        $today = now($context->get()->timezone)->toDateString();

        $query = Task::with(['project', 'assignee.user'])->whereHas('project')
            ->withCount(['subtasks', 'subtasks as subtasks_done' => fn ($q) => $q->where('status', 'done'), 'dependencies as blocked_by' => fn ($q) => $q->where('status', '!=', 'done')])
            ->when($filters['project_id'] ?? null, fn ($q, $id) => $q->where('project_id', $id))
            ->when($filters['assignee_id'] ?? null, fn ($q, $id) => $q->where('assignee_id', $id))
            ->when($filters['mine'] ?? false, fn ($q) => $q->where('assignee_id', $context->membership()->id))
            ->when($filters['open'] ?? false, fn ($q) => $q->where('status', '!=', 'done'))
            ->when($filters['from'] ?? null, fn ($q, $from) => $q->where('due_date', '>=', $from))
            ->when($filters['to'] ?? null, fn ($q, $to) => $q->where('due_date', '<=', $to))
            ->when($filters['search'] ?? null, fn ($q, $s) => $q->where('title', 'like', '%'.addcslashes($s, '%_\\').'%'));

        $total = (clone $query)->count();

        return [
            'total' => $total,
            'tasks' => $query->orderByRaw("status = 'done'")->orderByRaw('due_date is null')->orderBy('due_date')->orderBy('id')
                ->limit(self::LIMIT)->get()->map(fn (Task $t) => $this->card($t, $today)),
        ];
    }

    public function store(Request $request, Project $project)
    {
        Gate::authorize('projects.manage');

        $data = $this->validated($request);
        $this->checkParent($data['parent_id'] ?? null, $project->id);

        $task = DB::transaction(function () use ($data, $project) {
            $task = new Task($data);
            $task->project_id = $project->id;
            $task->save();
            $task->log('Tarefa criada.');
            $this->flow->notify($task, $task->assignee_id, "Nova tarefa para você: {$task->title}");

            return $task;
        });

        return response()->json($this->present($task), 201);
    }

    public function show(Task $task)
    {
        Gate::authorize('projects.view');
        $this->ensureAlive($task);

        return $this->present($task);
    }

    public function update(Request $request, Task $task)
    {
        Gate::authorize('projects.manage');
        $this->ensureAlive($task);

        $data = $this->validated($request);
        $this->checkParent($data['parent_id'] ?? $task->parent_id, $task->project_id, $task);
        $dependencies = $request->validate(['depends_on' => ['sometimes', 'array', 'max:20'], 'depends_on.*' => ['integer', 'distinct']])['depends_on'] ?? null;

        DB::transaction(function () use ($task, $data, $dependencies) {
            // Mudar a recorrência permite gerar a próxima novamente.
            $task->fill($data);
            $reassigned = $task->isDirty('assignee_id');
            $dirty = $task->isDirty();
            $task->save();

            if ($dependencies !== null) {
                $this->checkDependencies($task, $dependencies);
                $dirty = count(array_filter($task->dependencies()->sync($dependencies))) > 0 || $dirty;
            }

            if ($dirty) {
                $task->log('Tarefa atualizada.');
            }

            if ($reassigned) {
                $this->flow->notify($task, $task->assignee_id, "Tarefa atribuída a você: {$task->title}");
            }
        });

        return $this->present($task->refresh());
    }

    public function status(Request $request, Task $task)
    {
        Gate::authorize('projects.work');
        $this->ensureAlive($task);

        $status = $request->validate(['status' => ['required', Rule::in(array_keys(ProjectOptions::TASK_STATUSES))]])['status'];
        $this->flow->changeStatus($task, $status);

        return $this->present($task->refresh());
    }

    public function checklist(Request $request, Task $task)
    {
        Gate::authorize('projects.work');
        $this->ensureAlive($task);

        $data = $request->validate([
            'items' => ['present', 'array', 'max:50'],
            'items.*.text' => ['required', 'string', 'max:200'],
            'items.*.done' => ['required', 'boolean'],
        ]);
        $task->update(['checklist' => array_map(fn ($i) => ['text' => $i['text'], 'done' => (bool) $i['done']], array_values($data['items']))]);

        return $this->present($task);
    }

    public function destroy(Task $task)
    {
        Gate::authorize('projects.manage');
        $this->ensureAlive($task);

        DB::transaction(function () use ($task) {
            $ids = $task->subtasks()->pluck('id')->push($task->id);
            DB::table('task_dependencies')->whereIn('depends_on_id', $ids)->delete();
            Task::whereIn('id', $ids)->delete();
        });

        return response()->noContent();
    }

    public static function ensureAlive(Task $task): void
    {
        abort_unless($task->project()->exists(), 404);
    }

    private function checkParent(?int $parentId, int $projectId, ?Task $task = null): void
    {
        if (! $parentId) {
            return;
        }

        $parent = Task::where('project_id', $projectId)->whereNull('parent_id')->find($parentId);

        if (! $parent || ($task && ($parent->id === $task->id || $task->subtasks()->exists()))) {
            throw ValidationException::withMessages(['parent_id' => 'Tarefa principal inválida (há apenas um nível de subtarefas).']);
        }
    }

    private function checkDependencies(Task $task, array $ids): void
    {
        if (Task::where('project_id', $task->project_id)->whereKeyNot($task->id)->whereIn('id', $ids)->count() !== count($ids)) {
            throw ValidationException::withMessages(['depends_on' => 'Dependências precisam ser tarefas do mesmo projeto.']);
        }

        // Percorre as dependências das dependências para impedir ciclos.
        $pending = $ids;
        $seen = [];

        while ($pending) {
            if (in_array($task->id, $pending, false)) {
                throw ValidationException::withMessages(['depends_on' => 'Essa dependência criaria um ciclo.']);
            }

            $seen = array_merge($seen, $pending);
            $pending = DB::table('task_dependencies')->whereIn('task_id', $pending)->whereNotIn('depends_on_id', $seen)->pluck('depends_on_id')->all();
        }
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['nullable', 'string', 'max:5000'],
            'priority' => ['required', Rule::in(array_keys(ProjectOptions::PRIORITIES))],
            'assignee_id' => ['nullable', 'integer'],
            'due_date' => ['nullable', 'date_format:Y-m-d'],
            'parent_id' => ['nullable', 'integer'],
            'is_delivery' => ['boolean'],
            'recurrence' => ['required', Rule::in(array_keys(ProjectOptions::RECURRENCES))],
        ]);

        if (! empty($data['assignee_id']) && ! Membership::whereKey($data['assignee_id'])->exists()) {
            throw ValidationException::withMessages(['assignee_id' => 'Responsável inválido.']);
        }

        return $data;
    }

    private function card(Task $t, string $today): array
    {
        $due = $t->due_date?->toDateString();
        $checklist = $t->checklist ?? [];

        return $t->only('id', 'title', 'status', 'priority', 'project_id', 'parent_id', 'assignee_id', 'is_delivery') + [
            'project' => $t->project->name,
            'assignee' => $t->assignee?->user->name,
            'due_date' => $due,
            'overdue' => $due !== null && $due < $today && $t->status !== 'done',
            'subtasks' => (int) ($t->subtasks_count ?? 0),
            'subtasks_done' => (int) ($t->subtasks_done ?? 0),
            'checklist' => count($checklist),
            'checklist_done' => count(array_filter($checklist, fn ($i) => $i['done'])),
            'blocked' => ($t->blocked_by ?? 0) > 0,
        ];
    }

    private function present(Task $task): array
    {
        $task->load(['project', 'assignee.user', 'subtasks.assignee.user', 'dependencies', 'events.user', 'attachments.uploader', 'timeEntries.user']);

        return $task->only('id', 'title', 'description', 'status', 'priority', 'project_id', 'parent_id', 'assignee_id', 'is_delivery', 'recurrence') + [
            'project' => $task->project->name,
            'due_date' => $task->due_date?->toDateString(),
            'checklist' => $task->checklist ?? [],
            'subtasks' => $task->subtasks->map(fn (Task $s) => $s->only('id', 'title', 'status') + ['assignee' => $s->assignee?->user->name])->values(),
            'depends_on' => $task->dependencies->map(fn (Task $d) => $d->only('id', 'title', 'status'))->values(),
            'events' => $task->events->sortByDesc('id')->values()->map(fn ($e) => [
                'id' => $e->id, 'type' => $e->type, 'body' => $e->body, 'user' => $e->user?->name, 'created_at' => $e->created_at->toIso8601String(),
            ]),
            'attachments' => $task->attachments->map(fn ($a) => $a->only('id', 'original_name', 'size') + ['uploaded_by' => $a->uploader?->name])->values(),
            'time' => [
                'total' => (int) $task->timeEntries->sum('minutes'),
                'entries' => $task->timeEntries->sortByDesc('id')->values()->map(fn ($e) => [
                    'id' => $e->id, 'work_date' => $e->work_date->toDateString(), 'minutes' => $e->minutes, 'note' => $e->note,
                    'user' => $e->user->name, 'mine' => $e->user_id === auth()->id(), 'started_at' => $e->started_at?->toIso8601String(),
                ]),
            ],
        ];
    }
}
