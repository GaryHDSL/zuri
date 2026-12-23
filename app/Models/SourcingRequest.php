<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class SourcingRequest extends Model
{
    protected $table = 'marketplace_requests';
    protected $fillable = ['id', 'owner_id', 'title', 'category', 'description', 'quantity', 'unit', 'specifications', 'delivery_location', 'target_price', 'currency', 'status'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['quantity' => 'decimal:3', 'target_price' => 'decimal:2'];
    }

    protected static function booted(): void
    {
        static::creating(fn (self $request) => $request->id ??= (string) Str::uuid());
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function offers(): HasMany
    {
        return $this->hasMany(MarketplaceOffer::class, 'request_id');
    }
}
