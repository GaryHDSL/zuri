<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Str;

class User extends Authenticatable
{
    use Notifiable;

    protected $table = 'users';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id', 'name', 'email', 'phone', 'google_id', 'password_hash', 'password_salt',
        'account_type', 'status',
    ];

    protected $hidden = ['password_hash', 'password_salt', 'google_id'];

    protected function casts(): array
    {
        return ['created_at' => 'immutable_datetime', 'updated_at' => 'immutable_datetime'];
    }

    protected static function booted(): void
    {
        static::creating(function (self $user): void {
            $user->id ??= (string) Str::uuid();
            $user->email = mb_strtolower(trim((string) $user->email));
            $user->password_salt ??= '';
            $user->account_type ??= 'client';
            $user->status ??= 'active';
        });
    }

    public function getAuthPassword(): string
    {
        return (string) $this->password_hash;
    }

    public function getFullNameAttribute(): string
    {
        return (string) $this->name;
    }

    public function admin(): HasOne
    {
        return $this->hasOne(Admin::class, 'user_id');
    }

    public function accountSessions(): HasMany
    {
        return $this->hasMany(AccountSession::class, 'user_id');
    }

    public function passwordResetTokens(): HasMany
    {
        return $this->hasMany(PasswordResetToken::class, 'user_id');
    }

    public function enquiries(): HasMany
    {
        return $this->hasMany(Enquiry::class, 'user_id');
    }

    public function quotations(): HasMany
    {
        return $this->hasMany(Quotation::class, 'transporter_id');
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class, 'transporter_id');
    }

    public function marketplaceListings(): HasMany
    {
        return $this->hasMany(MarketplaceListing::class, 'seller_id');
    }

    public function sourcingRequests(): HasMany
    {
        return $this->hasMany(SourcingRequest::class, 'owner_id');
    }

    public function marketplaceOrdersAsBuyer(): HasMany
    {
        return $this->hasMany(MarketplaceOrder::class, 'buyer_id');
    }

    public function marketplaceOrdersAsSeller(): HasMany
    {
        return $this->hasMany(MarketplaceOrder::class, 'seller_id');
    }

    public function isAdministrator(): bool
    {
        return $this->status === 'active'
            && $this->account_type === 'admin'
            && $this->admin?->status === 'active';
    }
}
