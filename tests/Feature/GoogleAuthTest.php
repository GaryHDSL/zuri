<?php

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as GoogleUser;
use Tests\TestCase;

class GoogleAuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.google.client_id' => 'test-google-client',
            'services.google.client_secret' => 'test-google-secret',
            'services.google.redirect' => 'https://zuri.example.test/auth/google/callback',
        ]);
    }

    public function test_verified_google_user_is_created_as_a_client_and_signed_in(): void
    {
        Socialite::fake('google', $this->googleUser('google-sub-1', 'new-client@example.test', true));

        $this->get('/auth/google/callback')->assertRedirect('/marketplace.html')->assertCookie('zuri_session');
        $user = User::query()->where('email', 'new-client@example.test')->firstOrFail();
        $this->assertSame('google-sub-1', $user->google_id);
        $this->assertSame('client', $user->account_type);
        $this->assertSame('active', $user->status);
        $this->assertFalse($user->isAdministrator());
        $this->assertDatabaseCount('sessions', 1);
    }

    public function test_google_callback_rejects_unverified_email_and_provider_denial(): void
    {
        Socialite::fake('google', $this->googleUser('google-sub-2', 'unverified@example.test', false));
        $this->get('/auth/google/callback')->assertRedirect('/account.html?google_error=unverified');
        $this->assertDatabaseCount('users', 0);

        $this->get('/auth/google/callback?error=access_denied')->assertRedirect('/account.html?google_error=denied');
    }

    public function test_google_login_rejects_pending_review_transporter(): void
    {
        User::create([
            'name' => 'Pending Transporter', 'email' => 'pending-google@example.test',
            'google_id' => 'pending-google-subject', 'password_hash' => bcrypt('never-used-google-password'),
            'password_salt' => '', 'account_type' => 'transporter', 'status' => 'pending_review',
        ]);
        Socialite::fake('google', $this->googleUser('pending-google-subject', 'pending-google@example.test', true));

        $this->get('/auth/google/callback')->assertRedirect('/account.html?google_error=inactive');
        $this->assertDatabaseCount('sessions', 0);
    }

    public function test_invalid_google_callback_is_rejected_without_creating_an_account(): void
    {
        // No OAuth state or authorization code: Socialite rejects this callback.
        $this->get('/auth/google/callback')->assertRedirect('/account.html?google_error=invalid_callback');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_existing_email_is_not_automatically_linked_to_google(): void
    {
        $existing = User::create([
            'name' => 'Password User', 'email' => 'existing@example.test',
            'password_hash' => bcrypt('a password that is never shown'), 'password_salt' => '',
            'account_type' => 'client', 'status' => 'active',
        ]);
        Socialite::fake('google', $this->googleUser('new-google-subject', 'existing@example.test', true));

        $this->get('/auth/google/callback')->assertRedirect('/account.html?google_error=account_exists');
        $this->assertNull($existing->fresh()->google_id);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('sessions', 0);
    }

    public function test_google_login_cannot_access_administrator_routes(): void
    {
        Socialite::fake('google', $this->googleUser('google-sub-3', 'new-client@example.test', true));
        $this->get('/auth/google/callback')->assertRedirect('/marketplace.html');
        $user = User::query()->where('email', 'new-client@example.test')->firstOrFail();
        $token = app(\App\Services\AccountSessions::class)->issue($user);

        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/admin/enquiries')->assertForbidden();
        $this->assertDatabaseCount('admins', 0);
    }

    public function test_google_identity_already_explicitly_linked_to_an_admin_uses_that_account(): void
    {
        $adminUser = User::create([
            'name' => 'Authorized Administrator', 'email' => 'admin@example.test', 'google_id' => 'linked-admin-sub',
            'password_hash' => bcrypt('never-used-oauth-password'), 'password_salt' => '',
            'account_type' => 'admin', 'status' => 'active',
        ]);
        Admin::create(['user_id' => $adminUser->id, 'permissions' => Admin::PERMISSIONS, 'status' => 'active']);
        Socialite::fake('google', $this->googleUser('linked-admin-sub', 'admin@example.test', true));

        $this->get('/auth/google/callback')->assertRedirect('/admin.html')->assertCookie('zuri_session');
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('admins', 1);
    }

    public function test_google_migration_refuses_to_drop_existing_identity_links(): void
    {
        User::create([
            'name' => 'Linked Client', 'email' => 'linked@example.test', 'google_id' => 'existing-google-link',
            'password_hash' => bcrypt('never-used-google-password'), 'password_salt' => '',
            'account_type' => 'client', 'status' => 'active',
        ]);
        $migration = require base_path('database/migrations/2026_12_23_000001_add_google_id_to_users.php');

        try {
            $migration->down();
            $this->fail('The rollback should refuse to drop existing Google identity links.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('Google identity links exist', $exception->getMessage());
        }

        $this->assertDatabaseHas('users', ['email' => 'linked@example.test', 'google_id' => 'existing-google-link']);
    }

    private function googleUser(string $id, string $email, bool $verified): GoogleUser
    {
        return GoogleUser::fake([
            'id' => $id,
            'name' => 'Google Test User',
            'email' => $email,
            'email_verified' => $verified,
        ]);
    }
}
