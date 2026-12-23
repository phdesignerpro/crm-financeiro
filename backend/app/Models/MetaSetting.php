<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class MetaSetting extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['token', 'app_secret', 'token_hint', 'account_name', 'sync_every'];

    protected $hidden = ['token', 'app_secret'];

    protected function casts(): array
    {
        return ['token' => 'encrypted', 'app_secret' => 'encrypted', 'sync_every' => 'integer'];
    }
}
