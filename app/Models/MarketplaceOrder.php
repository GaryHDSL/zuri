<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class MarketplaceOrder extends Model
{
    protected $table = 'marketplace_orders';
    protected $fillable = ['id', 'listing_id', 'request_id', 'offer_id', 'buyer_id', 'seller_id', 'quantity', 'unit_price', 'total', 'currency', 'status', 'notes'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected function casts(): array { return ['quantity' => 'decimal:3', 'unit_price' => 'decimal:2', 'total' => 'decimal:2']; }
    protected static function booted(): void { static::creating(fn (self $order) => $order->id ??= (string) Str::uuid()); }
    public function listing(): BelongsTo { return $this->belongsTo(MarketplaceListing::class, 'listing_id'); }
    public function sourcingRequest(): BelongsTo { return $this->belongsTo(SourcingRequest::class, 'request_id'); }
    public function buyer(): BelongsTo { return $this->belongsTo(User::class, 'buyer_id'); }
    public function seller(): BelongsTo { return $this->belongsTo(User::class, 'seller_id'); }
}
