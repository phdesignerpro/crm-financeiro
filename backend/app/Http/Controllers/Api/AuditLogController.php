<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Support\Facades\Gate;

class AuditLogController extends Controller
{
    public function index()
    {
        Gate::authorize('audit.view');

        return AuditLog::with('user')->orderByDesc('id')->paginate(30)->through(fn (AuditLog $log) => [
            'id' => $log->id,
            'action' => $log->action,
            'user' => $log->user?->name,
            'details' => $log->details,
            'ip_address' => $log->ip_address,
            'created_at' => $log->created_at->toIso8601String(),
        ]);
    }
}
