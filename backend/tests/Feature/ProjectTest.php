<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProjectTest extends TestCase
{
    use RefreshDatabase;

    private function project(array $data = []): int
    {
        return $this->postJson('/api/projects', $data + ['name' => 'Site novo', 'status' => 'active'])->assertCreated()->json('id');
    }

    private function task(int $project, array $data = []): int
    {
        return $this->postJson("/api/projects/{$project}/tasks", $data + ['title' => 'Layout', 'priority' => 'normal', 'recurrence' => 'none'])
            ->assertCreated()->json('id');
    }

    private function mark(int $task, string $status)
    {
        return $this->postJson("/api/tasks/{$task}/status", ['status' => $status]);
    }

    public function test_progresso_dependencias_e_subtarefas(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $project = $this->project();
        $a = $this->task($project, ['title' => 'Briefing']);
        $b = $this->task($project);
        $sub = $this->task($project, ['title' => 'Mobile', 'parent_id' => $b]);
        $this->patchJson("/api/tasks/{$b}", ['title' => 'Layout', 'priority' => 'high', 'recurrence' => 'none', 'depends_on' => [$a]])->assertOk();

        // Ciclo e segundo nível de subtarefa são recusados.
        $this->patchJson("/api/tasks/{$a}", ['title' => 'Briefing', 'priority' => 'normal', 'recurrence' => 'none', 'depends_on' => [$b]])->assertStatus(422);
        $this->postJson("/api/projects/{$project}/tasks", ['title' => 'x', 'priority' => 'normal', 'recurrence' => 'none', 'parent_id' => $sub])->assertStatus(422);

        $this->mark($b, 'done')->assertStatus(422)->assertJsonValidationErrors('status');
        $this->mark($a, 'done')->assertOk();
        $this->mark($b, 'done')->assertStatus(422); // subtarefa aberta
        $this->mark($sub, 'done')->assertOk();
        $this->mark($b, 'done')->assertOk();
        $this->getJson("/api/projects/{$project}")->assertJsonPath('progress', 100);
    }

    public function test_recorrencia_gera_uma_unica_proxima(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $project = $this->project();
        $task = $this->task($project, ['recurrence' => 'monthly', 'due_date' => '2027-01-31']);
        $this->putJson("/api/tasks/{$task}/checklist", ['items' => [['text' => 'Relatório', 'done' => true]]])->assertOk();

        $this->mark($task, 'done')->assertOk();
        $this->mark($task, 'todo')->assertOk();
        $this->mark($task, 'done')->assertOk();

        $list = $this->getJson('/api/tasks?project_id='.$project)->assertJsonPath('total', 2)->json('tasks');
        $this->assertSame(['2027-02-28', 'todo', 0], [$list[0]['due_date'], $list[0]['status'], $list[0]['checklist_done']]);
    }

    public function test_modelos_criam_tarefas_com_prazos_relativos(): void
    {
        [, $owner] = $this->agency();
        $this->actingAs($owner);
        $template = $this->postJson('/api/project-templates', ['name' => 'Implantação', 'tasks' => [
            ['title' => 'Briefing', 'priority' => 'high', 'offset_days' => 2, 'checklist' => ['Acessos'], 'is_delivery' => false],
            ['title' => 'Entrega', 'priority' => 'normal', 'offset_days' => 10, 'checklist' => [], 'is_delivery' => true],
        ]])->assertCreated()->json('id');

        $project = $this->project(['start_date' => '2027-03-01', 'template_id' => $template]);
        $this->getJson('/api/tasks?project_id='.$project)->assertJsonPath('tasks.0.due_date', '2027-03-03')->assertJsonPath('tasks.1.due_date', '2027-03-11');
        $this->postJson("/api/projects/{$project}/template", ['name' => 'Cópia'])->assertCreated()->assertJsonPath('tasks.1.offset_days', 10);
        $this->postJson("/api/projects/{$project}/template", ['name' => 'Cópia'])->assertStatus(422);
    }

    public function test_cronometro_horas_anexos_e_avisos(): void
    {
        Storage::fake('local');
        $this->travelTo('2027-01-10 12:00:00');
        [$org, $owner] = $this->agency();
        [$member, $membership] = $this->member($org, 'member');
        $this->actingAs($owner);
        $project = $this->project();
        $task = $this->task($project, ['assignee_id' => $membership->id]);

        $this->actingAs($member);
        $this->getJson('/api/notices')->assertJsonPath('unread', 1);
        $this->postJson("/api/tasks/{$task}/timer")->assertNoContent();
        $this->travel(90)->minutes();
        $this->getJson('/api/timer')->assertJsonPath('running.task_id', $task);
        $this->postJson('/api/timer/stop')->assertNoContent();
        $this->postJson("/api/tasks/{$task}/time", ['work_date' => '2027-01-10', 'minutes' => 30])->assertNoContent();
        $this->post("/api/tasks/{$task}/attachments", ['file' => UploadedFile::fake()->create('a.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])->assertNoContent();
        $this->getJson("/api/tasks/{$task}")->assertJsonPath('time.total', 120)->assertJsonCount(1, 'attachments');
        $this->getJson("/api/projects/{$project}")->assertJsonPath('time.total', 120);

        // Colaborador trabalha na tarefa, mas não cria nem exclui.
        $this->mark($task, 'doing')->assertOk();
        $this->postJson('/api/projects', ['name' => 'x', 'status' => 'active'])->assertForbidden();
        $this->deleteJson("/api/tasks/{$task}")->assertForbidden();
        $this->postJson('/api/notices/read')->assertNoContent();
        $this->getJson('/api/notices')->assertJsonPath('unread', 0);
    }

    public function test_isolamento_entre_organizacoes_e_exclusao(): void
    {
        [, $ownerA] = $this->agency('A');
        [, $ownerB] = $this->agency('B');
        $membershipA = $this->membershipOf($ownerA);
        $this->actingAs($ownerA);
        $project = $this->project();
        $task = $this->task($project);

        $this->actingAs($ownerB);
        $this->getJson("/api/projects/{$project}")->assertNotFound();
        $this->getJson("/api/tasks/{$task}")->assertNotFound();
        $this->mark($task, 'done')->assertNotFound();
        $this->getJson('/api/tasks')->assertJsonPath('total', 0);
        $mine = $this->project();
        $this->postJson("/api/projects/{$mine}/tasks", ['title' => 'x', 'priority' => 'normal', 'recurrence' => 'none', 'assignee_id' => $membershipA->id])->assertStatus(422);

        $this->actingAs($ownerA);
        $this->deleteJson("/api/projects/{$project}")->assertNoContent();
        $this->getJson("/api/tasks/{$task}")->assertNotFound();
        $this->getJson('/api/dashboard')->assertJsonPath('projects.open_tasks', 0);
    }
}
