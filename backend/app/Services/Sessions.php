<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class Sessions
{
    public static function revokeOthers(User $user): int
    {
        return DB::table('sessions')
            ->where('user_id', $user->id)
            ->where('id', '!=', request()->session()->getId())
            ->delete();
    }

    /** Identificador exposto ao navegador: o ID real da sessão nunca sai do servidor. */
    public static function publicId(string $sessionId): string
    {
        return hash_hmac('sha256', $sessionId, config('app.key'));
    }
}
