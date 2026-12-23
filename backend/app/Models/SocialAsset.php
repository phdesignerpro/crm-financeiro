<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class SocialAsset extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['client_id', 'name', 'path', 'mime', 'size', 'uploaded_by'];
}
