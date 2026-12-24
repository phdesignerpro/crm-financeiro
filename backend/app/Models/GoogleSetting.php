<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class GoogleSetting extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['client_id', 'client_secret', 'refresh_token', 'sync_every'];

    protected $hidden = ['client_secret', 'refresh_token'];

    protected function casts(): array
    {
        return ['client_secret' => 'encrypted', 'refresh_token' => 'encrypted', 'sync_every' => 'integer'];
    }
}
