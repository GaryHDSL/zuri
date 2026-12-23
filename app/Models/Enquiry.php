<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Enquiry extends Model
{
    protected $table = 'enquiries';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'user_id', 'form_type', 'name', 'email', 'phone', 'company',
        'service', 'details', 'payload_json', 'source_page', 'status',
    ];

    protected function casts(): array
    {
        return ['payload_json' => 'array'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $enquiry): void {
            $enquiry->id ??= (string) Str::uuid();
            $enquiry->status ??= 'new';
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
