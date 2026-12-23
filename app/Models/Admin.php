<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class Admin extends Model
{
    public const PERMISSIONS = ['enquiries.manage', 'admins.manage', 'marketplace.manage'];

    protected $table = 'admins';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = ['id', 'user_id', 'permissions', 'status'];

    protected function casts(): array
    {
        return ['permissions' => 'array'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $admin): void {
            $admin->id ??= (string) Str::uuid();
            $admin->permissions ??= ['enquiries.manage'];
            $admin->status ??= 'active';
        });
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function hasPermission(string $permission): bool
    {
        return $this->status === 'active'
            && in_array($permission, $this->permissions ?? [], true);
    }
}
