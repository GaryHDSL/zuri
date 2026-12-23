<?php

namespace App\Services;

use App\Models\AccountSession;
use App\Models\User;
use Illuminate\Http\Request;

class AccountSessions
{
    public function issue(User $user): string
    {
        if ($user->status !== 'active') {
            throw new \LogicException('An active account is required to create a session.');
        }

        $token = bin2hex(random_bytes(32));
        $minutes = max(5, (int) config('zuri.account_session_minutes', 10080));

        AccountSession::create([
            'token_hash' => hash('sha256', $token),
            'user_id' => $user->getKey(),
            'expires_at' => now()->addMinutes($minutes),
            'created_at' => now(),
        ]);

        return $token;
    }

    public function userFromRequest(Request $request): ?User
    {
        $token = $request->cookie('zuri_session');
        if (! is_string($token) || ! preg_match('/^[a-f0-9]{64}$/i', $token)) {
            $authorization = (string) $request->header('Authorization', '');
            $token = preg_match('/^Bearer ([a-f0-9]{64})$/i', $authorization, $matches)
                ? $matches[1]
                : null;
        }

        if (! $token) {
            return null;
        }

        $session = AccountSession::query()
            ->with(['user.admin'])
            ->whereKey(hash('sha256', $token))
            ->where('expires_at', '>', now())
            ->first();

        $user = $session?->user;
        if (! $user || $user->status !== 'active') {
            return null;
        }

        if ($user->account_type === 'admin' && ! $user->isAdministrator()) {
            return null;
        }

        return $user;
    }

    public function revokeRequestToken(Request $request): void
    {
        $token = $request->cookie('zuri_session');
        if (! is_string($token) || ! preg_match('/^[a-f0-9]{64}$/i', $token)) {
            $authorization = (string) $request->header('Authorization', '');
            $token = preg_match('/^Bearer ([a-f0-9]{64})$/i', $authorization, $matches)
                ? $matches[1]
                : null;
        }

        if ($token) {
            AccountSession::query()->whereKey(hash('sha256', $token))->delete();
        }
    }
}
