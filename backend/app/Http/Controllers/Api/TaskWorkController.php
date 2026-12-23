<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Task;
use App\Models\TaskAttachment;
use App\Models\TimeEntry;
use App\Services\TaskFlow;
use App\Support\CurrentOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\File;

/** Comentários, anexos e horas de uma tarefa. */
class TaskWorkController extends Controller
{
    private const TYPES = ['pdf', 'docx', 'xlsx', 'png', 'jpg', 'jpeg', 'webp'];

    public function comment(Request $request, Task $task, TaskFlow $flow)
    {
        $this->work($task);

        $body = $request->validate(['body' => ['required', 'string', 'max:2000']])['body'];
        $task->log($body, 'comment');
        $flow->notify($task, $task->assignee_id, "{$request->user()->name} comentou em: {$task->title}");

        return response()->noContent();
    }

    public function attach(Request $request, Task $task)
    {
        $this->work($task);

        $request->validate(['file' => ['required', File::types(self::TYPES)->max(10 * 1024), 'extensions:'.implode(',', self::TYPES)]]);
        $file = $request->file('file');
        $name = mb_substr(basename($file->getClientOriginalName()), -191);
        $path = $file->storeAs("organizations/{$task->organization_id}/tasks/{$task->id}", Str::random(40).'.'.strtolower($file->getClientOriginalExtension()), 'local');

        $task->attachments()->create(['original_name' => $name, 'path' => $path, 'size' => $file->getSize(), 'uploaded_by' => $request->user()->id]);
        $task->log("Arquivo anexado: {$name}.");

        return response()->noContent();
    }

    public function download(TaskAttachment $attachment)
    {
        Gate::authorize('projects.view');
        TaskController::ensureAlive($attachment->task()->firstOrFail());
        abort_unless(Storage::disk('local')->exists($attachment->path), 404);

        return Storage::disk('local')->download($attachment->path, $attachment->original_name);
    }

    public function detach(TaskAttachment $attachment)
    {
        $task = $attachment->task()->firstOrFail();
        $this->work($task);
        // Colaborador exclui o que enviou; quem gerencia exclui qualquer um.
        abort_unless($attachment->uploaded_by === auth()->id() || Gate::allows('projects.manage'), 403);

        Storage::disk('local')->delete($attachment->path);
        $attachment->delete();
        $task->log("Arquivo excluído: {$attachment->original_name}.");

        return response()->noContent();
    }

    public function addTime(Request $request, Task $task)
    {
        $this->work($task);

        $data = $request->validate([
            'work_date' => ['required', 'date_format:Y-m-d'],
            'minutes' => ['required', 'integer', 'min:1', 'max:1440'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);
        $task->timeEntries()->create($data + ['user_id' => $request->user()->id]);

        return response()->noContent();
    }

    public function startTimer(Task $task, CurrentOrganization $context)
    {
        $this->work($task);

        DB::transaction(function () use ($task, $context) {
            $this->stopRunning();
            $task->timeEntries()->create(['user_id' => auth()->id(), 'work_date' => now($context->get()->timezone)->toDateString(), 'started_at' => now()]);
        });

        return response()->noContent();
    }

    public function stopTimer()
    {
        Gate::authorize('projects.work');
        $this->stopRunning();

        return response()->noContent();
    }

    /** Cronômetro ativo da pessoa, mostrado em qualquer tela. */
    public function running()
    {
        Gate::authorize('projects.view');
        $entry = TimeEntry::with('task')->where('user_id', auth()->id())->whereNull('minutes')->latest('id')->first();

        return ['running' => $entry?->task ? [
            'task_id' => $entry->task_id, 'project_id' => $entry->task->project_id, 'title' => $entry->task->title,
            'started_at' => $entry->started_at->toIso8601String(),
        ] : null];
    }

    public function removeTime(TimeEntry $entry)
    {
        Gate::authorize('projects.work');
        abort_unless($entry->user_id === auth()->id() || Gate::allows('projects.manage'), 403);
        $entry->delete();

        return response()->noContent();
    }

    private function stopRunning(): void
    {
        TimeEntry::where('user_id', auth()->id())->whereNull('minutes')->lockForUpdate()->get()
            // Mínimo 1 minuto; teto de 24 h para cronômetro esquecido.
            ->each(fn (TimeEntry $e) => $e->update(['minutes' => min(1440, max(1, (int) round($e->started_at->diffInSeconds(now()) / 60)))]));
    }

    private function work(Task $task): void
    {
        Gate::authorize('projects.work');
        TaskController::ensureAlive($task);
    }
}
