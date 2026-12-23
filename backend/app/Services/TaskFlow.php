<?php

namespace App\Services;

use App\Models\Membership;
use App\Models\Notice;
use App\Models\Task;
use App\Support\CurrentOrganization;
use App\Support\ProjectOptions;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TaskFlow
{
    public function changeStatus(Task $task, string $status): void
    {
        DB::transaction(function () use ($task, $status) {
            // Bloqueio: duas conclusões simultâneas não geram duas recorrências.
            $locked = Task::whereKey($task->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === $status) {
                return;
            }

            if ($status === 'done') {
                $blocking = $locked->dependencies()->where('status', '!=', 'done')->pluck('title');

                if ($blocking->isNotEmpty()) {
                    throw ValidationException::withMessages(['status' => 'Conclua antes: '.$blocking->implode(', ').'.']);
                }

                if ($locked->subtasks()->where('status', '!=', 'done')->exists()) {
                    throw ValidationException::withMessages(['status' => 'Ainda há subtarefas abertas.']);
                }
            }

            $from = ProjectOptions::TASK_STATUSES[$locked->status];
            $locked->forceFill(['status' => $status, 'completed_at' => $status === 'done' ? now() : null])->save();
            $locked->log("Situação alterada de \"{$from}\" para \"".ProjectOptions::TASK_STATUSES[$status].'".');

            if ($status === 'done' && $locked->recurrence !== 'none' && ! $locked->recurrence_spawned) {
                $this->spawnNext($locked);
            }
        });
    }

    /** A próxima ocorrência nasce quando a atual é concluída; não depende de cron. */
    private function spawnNext(Task $task): void
    {
        $base = CarbonImmutable::parse($task->due_date?->toDateString() ?? now(app(CurrentOrganization::class)->get()->timezone)->toDateString());

        $next = $task->replicate(['status', 'completed_at', 'recurrence_spawned']);
        $next->status = 'todo';
        $next->due_date = match ($task->recurrence) {
            'daily' => $base->addDay(),
            'weekly' => $base->addWeek(),
            'monthly' => $base->addMonthNoOverflow(),
        };
        $next->checklist = array_map(fn ($item) => ['text' => $item['text'], 'done' => false], $task->checklist ?? []);
        $next->save();
        $next->log('Criada pela recorrência.');

        $task->forceFill(['recurrence_spawned' => true])->save();
    }

    /** Aviso para um membro, exceto quando é a própria pessoa agindo. */
    public function notify(Task $task, ?int $membershipId, string $title): void
    {
        $userId = $membershipId ? Membership::whereKey($membershipId)->where('is_active', true)->value('user_id') : null;

        if (! $userId || $userId === auth()->id()) {
            return;
        }

        Notice::create(['user_id' => $userId, 'title' => mb_substr($title, 0, 255), 'link' => "/projetos/{$task->project_id}?tarefa={$task->id}"]);
    }
}
