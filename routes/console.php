<?php

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

Artisan::command('admin:create', function () {
    $email = strtolower(trim((string) env('ADMIN_EMAIL')));

    if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $this->error('Set a valid ADMIN_EMAIL in the Zuri service environment first.');
        return 1;
    }

    if (DB::table('users')->whereRaw('LOWER(email) = ?', [$email])->exists()) {
        $this->error('A user with ADMIN_EMAIL already exists. No account was changed.');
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
        DB::table('users')->insert([
            'id' => (string) Str::uuid(),
            'name' => $name,
            'email' => $email,
            'password_hash' => Hash::make($password),
            'password_salt' => '',
            'created_at' => now(),
        ]);
    } catch (QueryException) {
        $this->error('The account could not be created. No existing user was changed.');
        return 1;
    }

    $this->info('Administrator account created. Sign in using ADMIN_EMAIL and the password you entered.');
    return 0;
})->purpose('Create the first administrator account interactively');
