<?php

namespace App\Support;

final class ProjectOptions
{
    public const PROJECT_STATUSES = ['planning' => 'Planejamento', 'active' => 'Em andamento', 'paused' => 'Pausado', 'done' => 'Concluído', 'canceled' => 'Cancelado'];

    public const TASK_STATUSES = ['todo' => 'A fazer', 'doing' => 'Em andamento', 'review' => 'Em revisão', 'done' => 'Concluída'];

    public const PRIORITIES = ['low' => 'Baixa', 'normal' => 'Normal', 'high' => 'Alta', 'urgent' => 'Urgente'];

    public const RECURRENCES = ['none' => 'Não repete', 'daily' => 'Diária', 'weekly' => 'Semanal', 'monthly' => 'Mensal'];
}
