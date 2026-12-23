<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class MarketplaceEnquiry extends Model
{
    protected $table = 'marketplace_enquiries';
    protected $fillable = ['id', 'listing_id', 'buyer_id', 'seller_id', 'quantity', 'message', 'offer_price', 'currency', 'status'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['quantity' => 'decimal:3', 'offer_price' => 'decimal:2'];
    }

    protected static function booted(): void
    {
        static::creating(fn (self $enquiry) => $enquiry->id ??= (string) Str::uuid());
    }

    public function listing(): BelongsTo { return $this->belongsTo(MarketplaceListing::class, 'listing_id'); }
    public function buyer(): BelongsTo { return $this->belongsTo(User::class, 'buyer_id'); }
    public function seller(): BelongsTo { return $this->belongsTo(User::class, 'seller_id'); }
    public function messages(): HasMany { return $this->hasMany(MarketplaceMessage::class, 'enquiry_id')->orderBy('created_at'); }
}
