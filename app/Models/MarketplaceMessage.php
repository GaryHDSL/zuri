<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class MarketplaceMessage extends Model
{
    protected $table = 'marketplace_messages';
    protected $fillable = ['id', 'enquiry_id', 'sender_id', 'body', 'offer_price', 'currency'];
    public $incrementing = false;
    protected $keyType = 'string';

    protected function casts(): array { return ['offer_price' => 'decimal:2']; }
    protected static function booted(): void { static::creating(fn (self $message) => $message->id ??= (string) Str::uuid()); }
    public function enquiry(): BelongsTo { return $this->belongsTo(MarketplaceEnquiry::class, 'enquiry_id'); }
    public function sender(): BelongsTo { return $this->belongsTo(User::class, 'sender_id'); }
}
