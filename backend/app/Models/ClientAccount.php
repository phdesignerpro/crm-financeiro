<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class ClientAccount extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['platform', 'name', 'identifier', 'url'];
}
