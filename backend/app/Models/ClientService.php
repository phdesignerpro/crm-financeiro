<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClientService extends Model
{
    use BelongsToOrganization;

    protected $fillable = ['service_id', 'amount', 'billing', 'due_day', 'status', 'start_date', 'end_date', 'description'];

    protected $attributes = ['status' => 'active'];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'due_day' => 'integer', 'start_date' => 'date:Y-m-d', 'end_date' => 'date:Y-m-d'];
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(Service::class);
    }

    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }
}
