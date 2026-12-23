<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class SocialEvent extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['author', 'type', 'body'];
}
