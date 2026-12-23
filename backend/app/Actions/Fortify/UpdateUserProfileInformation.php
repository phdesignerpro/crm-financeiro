<?php

namespace App\Actions\Fortify;

use App\Models\User;
use Illuminate\Support\Facades\Validator;
use Laravel\Fortify\Contracts\UpdatesUserProfileInformation;

class UpdateUserProfileInformation implements UpdatesUserProfileInformation
{
    /** Apenas o nome. Troca de e-mail exigirá confirmação (versão futura). */
    public function update(User $user, array $input): void
    {
        $data = Validator::make($input, ['name' => ['required', 'string', 'max:120']])->validate();

        $user->update($data);
    }
}
