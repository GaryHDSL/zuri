<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class MarketplaceListing extends Model
{
    protected $table = 'marketplace_listings';
    protected $fillable = ['id', 'seller_id', 'title', 'category', 'description', 'unit_price', 'currency', 'quantity', 'unit', 'location', 'photo_path', 'status'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['unit_price' => 'decimal:2', 'quantity' => 'decimal:3'];
    }

    protected static function booted(): void
    {
        static::creating(fn (self $listing) => $listing->id ??= (string) Str::uuid());
    }

    public function seller(): BelongsTo
    {
        return $this->belongsTo(User::class, 'seller_id');
    }
}
