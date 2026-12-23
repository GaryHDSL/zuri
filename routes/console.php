<?php

use Illuminate\\Database\\QueryException;
use Illuminate\\Support\\Facades\\Artisan;
use App\\Models\\Admin;
use App\\Models\\User;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Hash;

Artisan::command('db:check', function () {
    try {
        DB::selectOne('select 1 as connection_ok');
    } catch (Throwable) {
        $this->error('Database connection failed. Check the Zuri Railway PostgreSQL variables and service logs.');
        return 1;
    }

    $this->info('Database connection successful.');
    return 0;
})->purpose('Safely verify the configured database connection without showing credentials');

Artisan::command('admin:create', function () {
    $email = strtolower(trim((string) env('ADMIN_EMAIL')));

    if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $this->error('Set a valid ADMIN_EMAIL in the Zuri service environment first.');
        return 1;
    }

    if (DB::table('admins')->exists() || DB::table('users')->whereRaw('LOWER(email) = ?', [$email])->exists()) {
        $this->error('First administrator setup is already complete or ADMIN_EMAIL is already in use. No account was changed.');
        return 1;
    }

    $name = trim((string) $this->ask('Administrator name'));
    if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
        $this->error('Enter a name between 2 and 120 characters.');
        return 1;
    }

    $password = (string) $this->secret('Administrator password (at least 12 characters)');
    $confirmation = (string) $this->secret('Confirm password');
    if (strlen($password) < 12 || strlen($password) > 200 || ! hash_equals($password, $confirmation)) {
        $this->error('Passwords must match and be between 12 and 200 characters. No account was created.');
        return 1;
    }

    try {
        DB::transaction(function () use ($name, $email, $password): void {
            if (DB::connection()->getDriverName() === 'pgsql') {
                DB::statement('LOCK TABLE admins IN EXCLUSIVE MODE');
            }
            if (Admin::query()->exists() || User::query()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                throw new \\RuntimeException('Administrator setup already completed.');
            }
            $user = User::create([
                'name' => $name, 'email' => $email,
                'password_hash' => Hash::make($password), 'password_salt' => '',
                'account_type' => 'admin', 'status' => 'active',
            ]);
            Admin::create(['user_id' => $user->getKey(), 'permissions' => Admin::PERMISSIONS, 'status' => 'active']);
        });
    } catch (QueryException) {
        $this->error('The account could not be created. No existing user was changed.');
        return 1;
    } catch (\\RuntimeException) {
        $this->error('First administrator setup is already complete. No account was changed.');
        return 1;
    }

    $this->info('Administrator account created. Sign in using ADMIN_EMAIL and the password you entered.');
    return 0;
})->purpose('Create the first administrator account interactively');
