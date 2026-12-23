<?php

namespace App\Actions\Fortify;

use App\Models\User;
use App\Services\Audit;
use App\Services\Sessions;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;
use Laravel\Fortify\Contracts\UpdatesUserPasswords;

class UpdateUserPassword implements UpdatesUserPasswords
{
    public function update(User $user, array $input): void
    {
        Validator::make($input, [
            'current_password' => ['required', 'string', 'current_password:web'],
            'password' => ['required', 'string', Password::default(), 'confirmed'],
        ])->validate();

        $user->forceFill(['password' => $input['password']])->save();

        Sessions::revokeOthers($user);
        Audit::record('auth.password_changed', user: $user);
    }
}
