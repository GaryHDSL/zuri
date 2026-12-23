<?php

namespace App\Http\Controllers\Api;

use App\Models\AccountSession;
use App\Models\PasswordResetToken;
use App\Models\User;
use App\Services\AccountSessions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AuthController
{
    public function register(Request $request, AccountSessions $sessions)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:40'],
            'password' => ['required', 'string', 'min:12', 'max:200'],
            'account_type' => ['nullable', Rule::in(['client', 'transporter'])],
            'role' => ['nullable', Rule::in(['client', 'transporter'])],
        ]);

        $email = mb_strtolower(trim($data['email']));
        $adminEmail = mb_strtolower(trim((string) config('zuri.admin_email')));
        if ($adminEmail !== '' && hash_equals($adminEmail, $email)) {
            return response()->json(['ok' => false, 'error' => 'This email is reserved for administrator setup.'], 403);
        }

        $accountType = $data['account_type'] ?? $data['role'] ?? 'client';
        try {
            $result = DB::transaction(function () use ($data, $email, $accountType, $sessions): array {
                if (User::query()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                    return ['conflict' => true];
                }

                $user = User::create([
                    'name' => trim($data['name']), 'email' => $email, 'phone' => $data['phone'] ?? null,
                    'password_hash' => Hash::make($data['password']), 'password_salt' => '',
                    'account_type' => $accountType, 'status' => 'active',
                ]);
                $token = $sessions->issue($user);

                return ['user' => $user, 'token' => $token];
            });
        } catch (\Illuminate\Database\QueryException) {
            return response()->json(['ok' => false, 'error' => 'An account with this email already exists. Please sign in.'], 409);
        }

        if (isset($result['conflict'])) {
            return response()->json(['ok' => false, 'error' => 'An account with this email already exists. Please sign in.'], 409);
        }

        return $this->authenticatedResponse($request, $result['user'], $result['token'], 201);
    }

    public function login(Request $request, AccountSessions $sessions)
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'password' => ['required', 'string', 'max:200'],
        ]);

        $email = mb_strtolower(trim($data['email']));
        $user = User::query()->with('admin')->whereRaw('LOWER(email) = ?', [$email])->first();
        $password = $data['password'];
        $valid = false;

        if ($user && $user->password_salt !== '') {
            $legacyHash = hash_pbkdf2('sha256', $password, (string) $user->password_salt, 210000, 64, false);
            $valid = hash_equals((string) $user->password_hash, $legacyHash);
            if ($valid) {
                $user->password_hash = Hash::make($password);
                $user->password_salt = '';
            }
        } elseif ($user) {
            $valid = Hash::check($password, (string) $user->password_hash);
        }

        if (! $user || ! $valid || $user->status !== 'active'
            || ($user->account_type === 'admin' && ! $user->isAdministrator())) {
            return response()->json(['ok' => false, 'error' => 'Email or password is incorrect.'], 401);
        }

        $token = DB::transaction(function () use ($user, $sessions): string {
            if ($user->isDirty(['password_hash', 'password_salt'])) {
                $user->save();
            }

            return $sessions->issue($user);
        });

        return $this->authenticatedResponse($request, $user, $token);
    }

    public function me(Request $request)
    {
        $user = $request->attributes->get('auth_user');
        if (! $user) {
            return response()->json(['ok' => false, 'user' => null], 401);
        }

        return response()->json(['ok' => true, 'user' => $this->userPayload($user)]);
    }

    public function logout(Request $request, AccountSessions $sessions)
    {
        $sessions->revokeRequestToken($request);

        return response()->json(['ok' => true])->withoutCookie('zuri_session');
    }

    public function forgot(Request $request)
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:254']]);
        $generic = ['ok' => true, 'message' => 'If an account exists for that email, a password reset link will be sent shortly.'];
        $apiKey = (string) config('zuri.resend_api_key');
        if ($apiKey === '') {
            return response()->json(['ok' => false, 'error' => 'Password recovery is temporarily unavailable.'], 503);
        }

        $email = mb_strtolower(trim($data['email']));
        $user = User::query()->where('email', $email)->where('status', 'active')->first();
        if (! $user) {
            return response()->json($generic);
        }

        $recent = PasswordResetToken::query()->where('user_id', $user->getKey())
            ->where('created_at', '>', now()->subMinute())->exists();
        if ($recent) {
            return response()->json($generic);
        }

        $token = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);
        $reset = DB::transaction(function () use ($user, $tokenHash): PasswordResetToken {
            PasswordResetToken::query()->where('user_id', $user->getKey())->whereNull('used_at')->update(['used_at' => now()]);

            return PasswordResetToken::create([
                'user_id' => $user->getKey(),
                'token_hash' => $tokenHash,
                'expires_at' => now()->addMinutes(max(5, (int) config('zuri.password_reset_minutes', 30))),
                'created_at' => now(),
            ]);
        });

        $link = rtrim((string) config('app.url'), '/').'/reset-password.html?token='.$token;
        $safeName = e($user->name);
        $html = '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#102b45">'
            .'<h2>Reset your Zuri password</h2><p>Hello '.$safeName.',</p>'
            .'<p>Use this one-time link within 30 minutes:</p><p><a href="'.e($link).'">Reset your password</a></p>'
            .'<p>If you did not request this, you can ignore this email.</p><p>Zuri Logistics Group</p></div>';
        $text = "Hello {$user->name},\n\nUse this one-time link to reset your Zuri password:\n{$link}\n\nIf you did not request this, ignore this email.\n\nZuri Logistics Group";

        try {
            $response = Http::withToken($apiKey)->acceptJson()->asJson()->timeout(10)->post('https://api.resend.com/emails', [
                'from' => config('zuri.mail_from_name').' <'.config('zuri.mail_from_address').'>',
                'to' => [$user->email],
                'subject' => 'Reset your Zuri account password',
                'text' => $text,
                'html' => $html,
            ]);
        } catch (\Throwable $exception) {
            $reset->update(['used_at' => now()]);
            report($exception);

            return response()->json(['ok' => false, 'error' => 'We could not send the reset email. Please try again later.'], 502);
        }

        if (! $response->successful()) {
            $reset->update(['used_at' => now()]);

            return response()->json(['ok' => false, 'error' => 'We could not send the reset email. Please try again later.'], 502);
        }

        return response()->json($generic);
    }

    public function reset(Request $request)
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/i'],
            'password' => ['required', 'string', 'min:12', 'max:200', 'confirmed'],
        ]);

        $updated = DB::transaction(function () use ($data): bool {
            $record = PasswordResetToken::query()->where('token_hash', hash('sha256', strtolower($data['token'])))
                ->whereNull('used_at')->where('expires_at', '>', now())->lockForUpdate()->first();
            if (! $record || ! $record->user || $record->user->status !== 'active') {
                return false;
            }

            $record->update(['used_at' => now()]);
            $record->user->update(['password_hash' => Hash::make($data['password']), 'password_salt' => '']);
            AccountSession::query()->where('user_id', $record->user_id)->delete();
            PasswordResetToken::query()->where('user_id', $record->user_id)->whereNull('used_at')->update(['used_at' => now()]);

            return true;
        });

        if (! $updated) {
            return response()->json(['ok' => false, 'error' => 'This reset link is invalid or has expired. Request a new one.'], 400);
        }

        return response()->json(['ok' => true, 'message' => 'Your password has been reset. Please sign in again.'])
            ->withoutCookie('zuri_session');
    }

    private function authenticatedResponse(Request $request, User $user, string $token, int $status = 200)
    {
        $secure = app()->environment('production') || $request->isSecure();

        return response()->json(['ok' => true, 'user' => $this->userPayload($user)], $status)
            ->cookie('zuri_session', $token, max(5, (int) config('zuri.account_session_minutes', 10080)), '/', null, $secure, true, false, 'lax');
    }

    private function userPayload(User $user): array
    {
        $admin = $user->isAdministrator();
        $dashboard = $admin ? '/admin.html' : match ($user->account_type) {
            'client', 'transporter' => '/marketplace.html',
            default => '/dashboard.html',
        };

        return [
            'id' => $user->id,
            'name' => $user->name,
            'full_name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'account_type' => $user->account_type,
            'is_admin' => $admin,
            'dashboard_url' => $dashboard,
        ];
    }
}
