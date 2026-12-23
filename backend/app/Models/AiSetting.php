<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;

class AiSetting extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['provider', 'api_key', 'key_hint', 'model', 'monthly_limit', 'price_input', 'price_output'];

    // A chave nunca sai em JSON e fica cifrada no banco.
    protected $hidden = ['api_key'];

    protected function casts(): array
    {
        return ['api_key' => 'encrypted', 'monthly_limit' => 'integer', 'price_input' => 'float', 'price_output' => 'float'];
    }
}
