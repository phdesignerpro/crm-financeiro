<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use App\Support\CurrentOrganization;
use Illuminate\Database\Eloquent\Model;

class Audit
{
    /** Nunca registrar senhas, tokens ou segredos em `$details`. */
    public static function record(string $action, ?Model $subject = null, array $details = [], ?User $user = null): void
    {
        $user ??= auth()->user();
        $context = app(CurrentOrganization::class);

        $log = new AuditLog;
        $log->forceFill([
            'organization_id' => $context->has() ? $context->id() : $user?->current_organization_id,
            'user_id' => $user?->id,
            'action' => $action,
            'subject_type' => $subject ? class_basename($subject) : null,
            'subject_id' => $subject?->getKey(),
            'details' => $details ?: null,
            'ip_address' => request()->ip(),
            'user_agent' => mb_substr((string) request()->userAgent(), 0, 255) ?: null,
        ]);

        // saveQuietly evita que o escopo de organização sobrescreva um organization_id nulo.
        $log->saveQuietly();
    }
}
