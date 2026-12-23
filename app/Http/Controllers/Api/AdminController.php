<?php

namespace App\Http\Controllers\Api;

use App\Models\Admin;
use App\Models\Enquiry;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class AdminController
{
    public function setupFirstAdministrator(Request $request)
    {
        $data = $request->validate([
            'setup_token' => ['required', 'string', 'max:256'],
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:40'],
            'password' => ['required', 'string', 'min:12', 'max:200'],
        ]);
        $expected = (string) config('zuri.admin_setup_token');
        if ($expected === '' || ! hash_equals($expected, $data['setup_token'])) {
            return response()->json(['ok' => false, 'error' => 'Administrator setup is not configured or the setup key is invalid.'], 403);
        }

        if (Admin::query()->exists()) {
            return response()->json(['ok' => false, 'error' => 'First administrator setup is already complete.'], 409);
        }

        $email = mb_strtolower(trim($data['email']));
        $configuredEmail = mb_strtolower(trim((string) config('zuri.admin_email')));
        if ($configuredEmail === '' || ! hash_equals($configuredEmail, $email)) {
            return response()->json(['ok' => false, 'error' => 'Use the configured administrator email address.'], 403);
        }
        try {
            $created = DB::transaction(function () use ($data, $email): ?array {
                if (DB::connection()->getDriverName() === 'pgsql') {
                    DB::statement('LOCK TABLE admins IN EXCLUSIVE MODE');
                }
                if (Admin::query()->exists() || User::query()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                    return null;
                }
                $user = User::create([
                    'name' => trim($data['name']), 'email' => $email, 'phone' => $data['phone'] ?? null,
                    'password_hash' => Hash::make($data['password']), 'password_salt' => '',
                    'account_type' => 'admin', 'status' => 'active',
                ]);
                $admin = Admin::create(['user_id' => $user->getKey(), 'permissions' => Admin::PERMISSIONS, 'status' => 'active']);

                return [$user, $admin];
            });
        } catch (\Illuminate\Database\QueryException) {
            return response()->json(['ok' => false, 'error' => 'Administrator setup could not be completed.'], 409);
        }
        if (! $created) {
            return response()->json(['ok' => false, 'error' => 'First administrator setup is already complete.'], 409);
        }

        return response()->json(['ok' => true, 'administrator' => ['id' => $created[1]->id, 'user_id' => $created[0]->id, 'email' => $email]])
            ->cookie('zuri_session', app(\App\Services\AccountSessions::class)->issue($created[0]), max(5, (int) config('zuri.account_session_minutes', 10080)), '/', null, app()->environment('production') || $request->isSecure(), true, false, 'lax');
    }

    public function enquiries()
    {
        $items = Enquiry::query()->select([
            'id', 'form_type', 'name', 'email', 'phone', 'company', 'service', 'details', 'source_page', 'status', 'created_at',
        ])->latest()->limit(250)->get();

        return response()->json(['ok' => true, 'enquiries' => $items]);
    }

    public function pendingTransporters()
    {
        $accounts = DB::table('users as accounts')
            ->leftJoin('legacy_transporter_review_conversions as conversions', 'conversions.user_id', '=', 'accounts.id')
            ->where('accounts.account_type', 'transporter')
            ->where('accounts.status', 'pending_review')
            ->orderBy('accounts.created_at')
            ->get([
                'accounts.id', 'accounts.name', 'accounts.email', 'accounts.phone', 'accounts.created_at',
                'conversions.original_status as previous_status',
            ]);

        return response()->json(['ok' => true, 'accounts' => $accounts]);
    }

    public function approveTransporter(string $userId)
    {
        $account = DB::transaction(function () use ($userId): ?User {
            $user = User::query()
                ->whereKey($userId)
                ->where('account_type', 'transporter')
                ->where('status', 'pending_review')
                ->lockForUpdate()
                ->first();

            if (! $user) {
                return null;
            }

            $user->status = 'active';
            $user->save();
            $user->accountSessions()->delete();

            return $user;
        });

        if (! $account) {
            return response()->json(['ok' => false, 'error' => 'Pending transporter account not found.'], 404);
        }

        return response()->json(['ok' => true, 'account' => [
            'id' => $account->id,
            'name' => $account->name,
            'email' => $account->email,
            'account_type' => $account->account_type,
            'status' => $account->status,
        ]]);
    }

    public function updateEnquiry(Request $request)
    {
        $data = $request->validate([
            'id' => ['required', 'string', 'max:36', Rule::exists('enquiries', 'id')],
            'status' => ['required', Rule::in(['new', 'in_progress', 'completed', 'archived'])],
        ]);

        Enquiry::query()->whereKey($data['id'])->update(['status' => $data['status'], 'updated_at' => now()]);

        return response()->json(['ok' => true]);
    }

    public function createAdministrator(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email', 'max:254'],
            'phone' => ['nullable', 'string', 'max:40'],
            'password' => ['required', 'string', 'min:12', 'max:200'],
            'permissions' => ['sometimes', 'array'],
            'permissions.*' => [Rule::in(Admin::PERMISSIONS)],
        ]);

        $email = mb_strtolower(trim($data['email']));
        try {
            $created = DB::transaction(function () use ($data, $email): ?Admin {
            if (User::query()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                return null;
            }

            $user = User::create([
                'name' => trim($data['name']),
                'email' => $email,
                'phone' => $data['phone'] ?? null,
                'password_hash' => Hash::make($data['password']),
                'password_salt' => '',
                'account_type' => 'admin',
                'status' => 'active',
            ]);

            return Admin::create([
                'user_id' => $user->getKey(),
                'permissions' => array_values(array_unique($data['permissions'] ?? ['enquiries.manage'])),
                'status' => 'active',
            ]);
            });
        } catch (\Illuminate\Database\QueryException) {
            return response()->json(['ok' => false, 'error' => 'A user with this email already exists. No account was changed.'], 409);
        }

        if (! $created) {
            return response()->json(['ok' => false, 'error' => 'A user with this email already exists. No account was changed.'], 409);
        }

        return response()->json(['ok' => true, 'administrator' => [
            'id' => $created->id,
            'user_id' => $created->user_id,
            'email' => $email,
            'permissions' => $created->permissions,
            'status' => $created->status,
        ]], 201);
    }
}
