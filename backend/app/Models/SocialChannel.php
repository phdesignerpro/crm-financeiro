<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class SocialChannel extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['client_id', 'page_id', 'page_name', 'page_token', 'ig_user_id', 'ig_username'];

    protected $hidden = ['page_token'];

    protected function casts(): array
    {
        return ['page_token' => 'encrypted'];
    }
}
