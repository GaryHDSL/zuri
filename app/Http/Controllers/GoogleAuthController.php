<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AccountSessions;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;

class GoogleAuthController
{
    public function redirect()
    {
        if (! filled(config('services.google.client_id')) || ! filled(config('services.google.client_secret'))) {
            return redirect('/account.html?google_error=unavailable');
        }

        return Socialite::driver('google')->scopes(['openid', 'profile', 'email'])->redirect();
    }

    public function callback(Request $request, AccountSessions $sessions)
    {
        if ($request->filled('error')) {
            return redirect('/account.html?google_error=denied');
        }

        try {
            $google = Socialite::driver('google')->user();
        } catch (\Throwable) {
            return redirect('/account.html?google_error=invalid_callback');
        }

        $googleId = trim((string) $google->getId());
        $email = mb_strtolower(trim((string) $google->getEmail()));
        $raw = is_array($google->user ?? null) ? $google->user : [];
        $emailVerified = filter_var($raw['email_verified'] ?? $raw['verified_email'] ?? false, FILTER_VALIDATE_BOOLEAN);
        if ($googleId === '' || strlen($googleId) > 255 || ! filter_var($email, FILTER_VALIDATE_EMAIL) || ! $emailVerified) {
            return redirect('/account.html?google_error=unverified');
        }

        try {
            $result = DB::transaction(function () use ($google, $googleId, $email, $sessions): array {
                $user = User::query()->with('admin')->where('google_id', $googleId)->lockForUpdate()->first();
                if ($user) {
                    if ($user->status !== 'active' || ($user->account_type === 'admin' && ! $user->isAdministrator())) {
                        return ['error' => 'inactive'];
                    }

                    return ['user' => $user, 'token' => $sessions->issue($user)];
                }

                // Never infer consent to link a Google identity from matching email alone.
                if (User::query()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                    return ['error' => 'account_exists'];
                }

                $name = trim((string) $google->getName());
                if ($name === '') {
                    $name = mb_substr(strstr($email, '@', true) ?: 'Google user', 0, 120);
                }

                $user = User::create([
                    'name' => mb_substr($name, 0, 120),
                    'email' => $email,
                    'google_id' => $googleId,
                    'password_hash' => Hash::make(Str::random(64)),
                    'password_salt' => '',
                    'account_type' => 'client',
                    'status' => 'active',
                ]);

                return ['user' => $user, 'token' => $sessions->issue($user)];
            });
        } catch (QueryException) {
            // A concurrent Google callback or password registration may have claimed the email.
            $linked = User::query()->with('admin')->where('google_id', $googleId)->first();
            if (! $linked || $linked->status !== 'active' || ($linked->account_type === 'admin' && ! $linked->isAdministrator())) {
                return redirect('/account.html?google_error=account_exists');
            }
            $result = ['user' => $linked, 'token' => $sessions->issue($linked)];
        }

        if (isset($result['error'])) {
            return redirect('/account.html?google_error='.$result['error']);
        }

        return redirect($result['user']->isAdministrator() ? '/admin.html' : '/marketplace.html')->withCookie(cookie(
            'zuri_session',
            $result['token'],
            max(5, (int) config('zuri.account_session_minutes', 10080)),
            '/',
            null,
            app()->environment('production') || $request->isSecure(),
            true,
            false,
            'lax'
        ));
    }
}
