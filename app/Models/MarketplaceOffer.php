<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class MarketplaceOffer extends Model
{
    protected $table = 'marketplace_offers';
    protected $fillable = ['id', 'request_id', 'supplier_id', 'quantity', 'unit_price', 'currency', 'delivery_days', 'message', 'status'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected function casts(): array { return ['quantity' => 'decimal:3', 'unit_price' => 'decimal:2']; }
    protected static function booted(): void { static::creating(fn (self $offer) => $offer->id ??= (string) Str::uuid()); }
    public function sourcingRequest(): BelongsTo { return $this->belongsTo(SourcingRequest::class, 'request_id'); }
    public function supplier(): BelongsTo { return $this->belongsTo(User::class, 'supplier_id'); }
}
