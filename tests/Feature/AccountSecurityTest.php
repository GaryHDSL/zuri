<?php

namespace Tests\Feature;

use App\Models\AccountSession;
use App\Models\Admin;
use App\Models\PasswordResetToken;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AccountSecurityTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_registration_creates_only_client_and_transporter_accounts_with_hashed_passwords(): void
    {
        foreach (['client', 'transporter'] as $role) {
            $response = $this->postJson('/api/auth/register', [
                'name' => ucfirst($role).' User', 'email' => $role.'@example.test',
                'phone' => '123456', 'password' => 'correct horse battery', 'account_type' => $role,
            ])->assertCreated()->assertJsonPath('user.account_type', $role);
            $response->assertJsonPath('user.dashboard_url', '/marketplace.html');
            $user = User::query()->where('email', $role.'@example.test')->firstOrFail();
            $this->assertNotSame('correct horse battery', $user->password_hash);
            $this->assertTrue(Hash::check('correct horse battery', $user->password_hash));
            $this->assertFalse($response->json('user.is_admin'));
        }
        foreach (['engineer', 'agent', 'admin'] as $unsupported) {
            $this->postJson('/api/auth/register', [
                'name' => ucfirst($unsupported).' User', 'email' => $unsupported.'@example.test',
                'password' => 'correct horse battery', 'account_type' => $unsupported,
            ])->assertUnprocessable();
        }
    }

    public function test_legacy_account_review_conversion_preserves_identity_credentials_and_documents(): void
    {
        $legacyEngineer = User::create([
            'name' => 'Legacy Engineer', 'email' => 'legacy-engineer@example.test',
            'password_hash' => hash_pbkdf2('sha256', 'preserved password', 'legacy-engineer-salt', 210000, 64, false),
            'password_salt' => 'legacy-engineer-salt',
            'account_type' => 'engineer', 'status' => 'active',
        ]);
        $legacyAgent = User::create([
            'name' => 'Legacy Agent', 'email' => 'legacy-agent@example.test',
            'password_hash' => hash_pbkdf2('sha256', 'another preserved password', 'legacy-agent-salt', 210000, 64, false),
            'password_salt' => 'legacy-agent-salt',
            'account_type' => 'agent', 'status' => 'inactive',
        ]);
        $activeClient = User::create([
            'name' => 'Active Client', 'email' => 'active-client@example.test',
            'password_hash' => Hash::make('client password'), 'password_salt' => '',
            'account_type' => 'client', 'status' => 'active',
        ]);
        $activeTransporter = User::create([
            'name' => 'Active Transporter', 'email' => 'active-transporter@example.test',
            'password_hash' => Hash::make('transporter password'), 'password_salt' => '',
            'account_type' => 'transporter', 'status' => 'active',
        ]);
        $adminUser = User::create([
            'name' => 'Existing Administrator', 'email' => 'existing-admin@example.test',
            'password_hash' => Hash::make('admin password'), 'password_salt' => '',
            'account_type' => 'admin', 'status' => 'active',
        ]);
        $adminRecord = Admin::create(['user_id' => $adminUser->id, 'permissions' => ['admins.manage'], 'status' => 'active']);
        $quotation = \App\Models\Quotation::create([
            'quotation_number' => 'QTE-LEGACY-1', 'transporter_id' => $legacyEngineer->id,
            'client_name' => 'Legacy Client', 'subtotal' => 100, 'tax' => 0, 'total' => 100,
            'status' => 'draft',
        ]);
        $invoice = \App\Models\Invoice::create([
            'invoice_number' => 'INV-LEGACY-1', 'transporter_id' => $legacyAgent->id,
            'client_name' => 'Legacy Client', 'subtotal' => 100, 'tax' => 0, 'total' => 100,
            'status' => 'draft',
        ]);
        $listing = \App\Models\MarketplaceListing::create([
            'seller_id' => $legacyEngineer->id, 'title' => 'Legacy truck', 'category' => 'trucks_trailers',
            'description' => 'Existing transporter listing.', 'unit_price' => 100, 'currency' => 'ZAR',
            'quantity' => 1, 'unit' => 'unit', 'location' => 'Johannesburg', 'status' => 'active',
        ]);
        $sourcingRequest = \App\Models\SourcingRequest::create([
            'owner_id' => $legacyAgent->id, 'title' => 'Legacy sourcing request', 'category' => 'truck_parts_tyres',
            'description' => 'Existing request.', 'quantity' => 2, 'unit' => 'units',
            'delivery_location' => 'Durban', 'currency' => 'ZAR', 'status' => 'open',
        ]);
        $legacySessionToken = app(\App\Services\AccountSessions::class)->issue($legacyEngineer);
        $engineerId = $legacyEngineer->id;
        $engineerEmail = $legacyEngineer->email;
        $engineerPasswordHash = $legacyEngineer->password_hash;
        $engineerPasswordSalt = $legacyEngineer->password_salt;
        $agentId = $legacyAgent->id;
        $agentEmail = $legacyAgent->email;
        $agentPasswordHash = $legacyAgent->password_hash;
        $agentPasswordSalt = $legacyAgent->password_salt;

        $migration = require base_path('database/migrations/2026_12_22_000001_create_zuri_account_system.php');
        $migration->up();

        $this->assertDatabaseHas('users', [
            'id' => $engineerId, 'email' => $engineerEmail, 'password_hash' => $engineerPasswordHash,
            'password_salt' => $engineerPasswordSalt, 'account_type' => 'transporter', 'status' => 'pending_review',
        ]);
        $this->assertDatabaseMissing('sessions', ['token_hash' => hash('sha256', $legacySessionToken)]);
        $this->assertDatabaseHas('users', [
            'id' => $agentId, 'email' => $agentEmail, 'password_hash' => $agentPasswordHash,
            'password_salt' => $agentPasswordSalt, 'account_type' => 'transporter', 'status' => 'pending_review',
        ]);
        $this->assertDatabaseHas('quotations', ['id' => $quotation->id, 'transporter_id' => $engineerId]);
        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'transporter_id' => $agentId]);
        $this->assertDatabaseHas('marketplace_listings', ['id' => $listing->id, 'seller_id' => $engineerId]);
        $this->assertDatabaseHas('marketplace_requests', ['id' => $sourcingRequest->id, 'owner_id' => $agentId]);
        $this->assertDatabaseHas('users', ['id' => $activeClient->id, 'account_type' => 'client', 'status' => 'active']);
        $this->assertDatabaseHas('users', ['id' => $activeTransporter->id, 'account_type' => 'transporter', 'status' => 'active']);

        // Rolling back restores pending legacy records without undoing approval
        // or deleting associated commercial documents and administrator data.
        User::query()->whereKey($engineerId)->update(['status' => 'active']);
        $migration->down();
        $this->assertDatabaseHas('users', ['id' => $engineerId, 'account_type' => 'transporter', 'status' => 'active']);
        $this->assertDatabaseHas('users', ['id' => $agentId, 'account_type' => 'agent', 'status' => 'inactive']);
        $this->assertDatabaseHas('quotations', ['id' => $quotation->id, 'transporter_id' => $engineerId]);
        $this->assertDatabaseHas('invoices', ['id' => $invoice->id, 'transporter_id' => $agentId]);
        $this->assertDatabaseHas('marketplace_listings', ['id' => $listing->id, 'seller_id' => $engineerId]);
        $this->assertDatabaseHas('marketplace_requests', ['id' => $sourcingRequest->id, 'owner_id' => $agentId]);
        $this->assertTrue(\Illuminate\Support\Facades\Schema::hasTable('admins'));
        $this->assertDatabaseHas('admins', ['id' => $adminRecord->id, 'user_id' => $adminUser->id]);
    }

    public function test_pending_review_transporter_cannot_login_or_access_commercial_features(): void
    {
        $transporter = User::create([
            'name' => 'Pending Transporter', 'email' => 'pending@example.test',
            'password_hash' => Hash::make('correct password'), 'password_salt' => '',
            'account_type' => 'transporter', 'status' => 'pending_review',
        ]);
        $token = str_repeat('a', 64);
        AccountSession::create([
            'token_hash' => hash('sha256', $token), 'user_id' => $transporter->id,
            'expires_at' => now()->addHour(), 'created_at' => now(),
        ]);

        $this->postJson('/api/auth/login', ['email' => $transporter->email, 'password' => 'correct password'])->assertUnauthorized();
        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/auth/me')->assertUnauthorized();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/marketplace/listings', [
            'title' => 'Pending truck', 'category' => 'trucks_trailers', 'description' => 'Not approved yet.',
            'location' => 'Johannesburg',
        ])->assertUnauthorized();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/marketplace/requests', [
            'title' => 'Pending sourcing request', 'category' => 'truck_parts_tyres',
            'description' => 'This request must wait for approval.', 'quantity' => 1,
            'unit' => 'unit', 'delivery_location' => 'Johannesburg',
        ])->assertUnauthorized();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/transporter/quotations', [
            'client_name' => 'Client', 'items' => [['description' => 'Transport', 'quantity' => 1, 'unit_price' => 100]],
        ])->assertUnauthorized();
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/transporter/invoices', [
            'client_name' => 'Client', 'items' => [['description' => 'Transport', 'quantity' => 1, 'unit_price' => 100]],
        ])->assertUnauthorized();
        $this->assertDatabaseCount('marketplace_listings', 0);
        $this->assertDatabaseCount('marketplace_requests', 0);
        $this->assertDatabaseCount('quotations', 0);
        $this->assertDatabaseCount('invoices', 0);
    }

    public function test_pending_review_transporter_cannot_be_issued_a_new_session(): void
    {
        $transporter = User::create([
            'name' => 'Pending Transporter', 'email' => 'pending-session@example.test',
            'password_hash' => Hash::make('correct password'), 'password_salt' => '',
            'account_type' => 'transporter', 'status' => 'pending_review',
        ]);

        $this->expectException(\LogicException::class);
        app(\App\Services\AccountSessions::class)->issue($transporter);
    }

    public function test_transporter_document_migration_refuses_to_drop_existing_documents(): void
    {
        $transporter = User::create([
            'name' => 'Transporter User', 'email' => 'document-owner@example.test',
            'password_hash' => Hash::make('correct password'), 'password_salt' => '',
            'account_type' => 'transporter', 'status' => 'active',
        ]);
        $quotation = \App\Models\Quotation::create([
            'quotation_number' => 'QTE-ROLLBACK-1', 'transporter_id' => $transporter->id,
            'client_name' => 'Client', 'subtotal' => 100, 'tax' => 0, 'total' => 100,
            'status' => 'draft',
        ]);
        $migration = require base_path('database/migrations/2026_12_22_000002_create_transporter_documents.php');

        try {
            $migration->down();
            $this->fail('The rollback should refuse to drop existing transporter documents.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('contain business records', $exception->getMessage());
        }

        $this->assertDatabaseHas('quotations', ['id' => $quotation->id, 'transporter_id' => $transporter->id]);
    }

    public function test_administrator_can_review_and_approve_pending_transporter(): void
    {
        $pending = User::create([
            'name' => 'Pending Transporter', 'email' => 'pending@example.test',
            'password_hash' => Hash::make('correct password'), 'password_salt' => '',
            'account_type' => 'transporter', 'status' => 'pending_review',
        ]);
        $admin = User::create([
            'name' => 'Admin User', 'email' => 'admin@example.test',
            'password_hash' => Hash::make('admin password'), 'password_salt' => '',
            'account_type' => 'admin', 'status' => 'active',
        ]);
        $limitedAdmin = User::create([
            'name' => 'Limited Admin', 'email' => 'limited-admin@example.test',
            'password_hash' => Hash::make('limited admin password'), 'password_salt' => '',
            'account_type' => 'admin', 'status' => 'active',
        ]);
        Admin::create(['user_id' => $admin->id, 'permissions' => ['admins.manage'], 'status' => 'active']);
        Admin::create(['user_id' => $limitedAdmin->id, 'permissions' => ['enquiries.manage'], 'status' => 'active']);
        $adminToken = app(\App\Services\AccountSessions::class)->issue($admin);
        $limitedAdminToken = app(\App\Services\AccountSessions::class)->issue($limitedAdmin);
        $pendingToken = str_repeat('b', 64);
        AccountSession::create([
            'token_hash' => hash('sha256', $pendingToken), 'user_id' => $pending->id,
            'expires_at' => now()->addHour(), 'created_at' => now(),
        ]);

        $this->withHeader('Authorization', 'Bearer '.$pendingToken)->getJson('/api/admin/accounts/pending')->assertUnauthorized();
        $client = User::create([
            'name' => 'Client User', 'email' => 'client@example.test',
            'password_hash' => Hash::make('client password'), 'password_salt' => '',
            'account_type' => 'client', 'status' => 'active',
        ]);
        $clientToken = app(\App\Services\AccountSessions::class)->issue($client);
        $this->withHeader('Authorization', 'Bearer '.$clientToken)->getJson('/api/admin/accounts/pending')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '.$clientToken)->postJson('/api/admin/accounts/'.$pending->id.'/approve')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '.$limitedAdminToken)->getJson('/api/admin/accounts/pending')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '.$limitedAdminToken)->postJson('/api/admin/accounts/'.$pending->id.'/approve')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '.$adminToken)->getJson('/api/admin/accounts/pending')
            ->assertOk()->assertJsonPath('accounts.0.id', $pending->id)->assertJsonMissingPath('accounts.0.password_hash');
        $this->withHeader('Authorization', 'Bearer '.$adminToken)->postJson('/api/admin/accounts/'.$pending->id.'/approve')
            ->assertOk()->assertJsonPath('account.status', 'active')->assertJsonPath('account.account_type', 'transporter');

        $this->assertDatabaseHas('users', ['id' => $pending->id, 'status' => 'active']);
        $this->withHeader('Authorization', 'Bearer '.$pendingToken)->getJson('/api/transporter/quotations')->assertUnauthorized();
        $this->postJson('/api/auth/login', ['email' => $pending->email, 'password' => 'correct password'])->assertOk();
        $approvedToken = app(\App\Services\AccountSessions::class)->issue($pending->fresh());
        $this->withHeader('Authorization', 'Bearer '.$approvedToken)->getJson('/api/transporter/quotations')->assertOk();
    }

    public function test_login_rejects_unknown_invalid_and_inactive_accounts_and_accepts_valid_password(): void
    {
        $this->postJson('/api/auth/login', ['email' => 'missing@example.test', 'password' => 'incorrect password'])->assertUnauthorized();
        $user = User::create(['name' => 'Client User', 'email' => 'client@example.test', 'password_hash' => Hash::make('correct password'), 'password_salt' => '', 'account_type' => 'client', 'status' => 'active']);
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'incorrect password'])->assertUnauthorized();
        $user->update(['status' => 'inactive']);
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'correct password'])->assertUnauthorized();
        $user->update(['status' => 'active']);
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'correct password'])
            ->assertOk()->assertJsonPath('user.is_admin', false)->assertCookie('zuri_session');
        $this->assertDatabaseCount('sessions', 1);
    }

    public function test_first_admin_setup_creates_admin_record_and_only_admin_can_create_another(): void
    {
        config(['zuri.admin_email' => 'first@example.test', 'zuri.admin_setup_token' => 'a-test-only-setup-secret']);
        $this->postJson('/api/admin/setup', ['setup_token' => 'bad', 'name' => 'First Admin', 'email' => 'first@example.test', 'password' => 'correct horse battery'])
            ->assertForbidden();
        $this->postJson('/api/admin/setup', ['setup_token' => 'a-test-only-setup-secret', 'name' => 'First Admin', 'email' => 'first@example.test', 'password' => 'correct horse battery'])
            ->assertOk();
        $admin = Admin::with('user')->firstOrFail();
        $this->assertTrue($admin->user->isAdministrator());
        $this->postJson('/api/auth/login', ['email' => 'first@example.test', 'password' => 'correct horse battery'])
            ->assertOk()->assertJsonPath('user.is_admin', true)->assertJsonPath('user.dashboard_url', '/admin.html');
        $this->postJson('/api/admin/setup', ['setup_token' => 'a-test-only-setup-secret', 'name' => 'Second Admin', 'email' => 'second@example.test', 'password' => 'correct horse battery'])
            ->assertConflict();

        $this->postJson('/api/admin/administrators', ['name' => 'Second Admin', 'email' => 'second@example.test', 'password' => 'another secure password'])
            ->assertUnauthorized();
        $this->actingAs($admin->user);
        $sessionToken = app(\App\Services\AccountSessions::class)->issue($admin->user);
        $this->withHeader('Authorization', 'Bearer '. $sessionToken)
            ->postJson('/api/admin/administrators', ['name' => 'Second Admin', 'email' => 'second@example.test', 'password' => 'another secure password'])
            ->assertCreated();
        $this->assertDatabaseCount('admins', 2);
        $this->withHeader('Authorization', 'Bearer '. $sessionToken)
            ->postJson('/api/admin/administrators', ['name' => 'Duplicate Admin', 'email' => 'second@example.test', 'password' => 'another secure password'])
            ->assertConflict();
    }

    public function test_client_cannot_access_admin_or_transporter_document_routes_and_logout_revokes_session(): void
    {
        $user = User::create(['name' => 'Client User', 'email' => 'client@example.test', 'password_hash' => Hash::make('correct password'), 'password_salt' => '', 'account_type' => 'client', 'status' => 'active']);
        $token = app(\App\Services\AccountSessions::class)->issue($user);
        $this->withHeader('Authorization', 'Bearer '. $token)->getJson('/api/admin/enquiries')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '. $token)->getJson('/api/transporter/quotations')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '. $token)->postJson('/api/auth/logout')->assertOk();
        $this->assertDatabaseMissing('sessions', ['token_hash' => hash('sha256', $token)]);
    }

    public function test_transporter_can_create_quotations_and_invoices(): void
    {
        $transporter = User::create(['name' => 'Transporter User', 'email' => 'transporter@example.test', 'password_hash' => Hash::make('correct password'), 'password_salt' => '', 'account_type' => 'transporter', 'status' => 'active']);
        $token = app(\App\Services\AccountSessions::class)->issue($transporter);
        $payload = ['client_name' => 'Client Company', 'client_email' => 'client@example.test', 'items' => [['description' => 'Transport service', 'quantity' => 2, 'unit_price' => 100]], 'tax' => 15];
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/transporter/quotations', $payload)
            ->assertCreated()->assertJsonPath('quotation.total', '215.00');
        $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/transporter/invoices', $payload)
            ->assertCreated()->assertJsonPath('invoice.total', '215.00');
        $this->assertDatabaseHas('quotations', ['transporter_id' => $transporter->id]);
        $this->assertDatabaseHas('invoices', ['transporter_id' => $transporter->id]);
        $this->assertDatabaseCount('quotations', 1);
        $this->assertDatabaseCount('invoices', 1);
    }

    public function test_password_reset_consumes_token_and_revokes_existing_sessions(): void
    {
        $user = User::create(['name' => 'Client User', 'email' => 'client@example.test', 'password_hash' => Hash::make('old secure password'), 'password_salt' => '', 'account_type' => 'client', 'status' => 'active']);
        $sessionToken = app(\App\Services\AccountSessions::class)->issue($user);
        $rawToken = str_repeat('a', 64);
        PasswordResetToken::create(['user_id' => $user->id, 'token_hash' => hash('sha256', $rawToken), 'expires_at' => now()->addMinutes(20), 'created_at' => now()]);
        $this->postJson('/api/auth/reset', ['token' => $rawToken, 'password' => 'new secure password', 'password_confirmation' => 'new secure password'])->assertOk();
        $this->assertDatabaseCount('sessions', 0);
        $this->assertDatabaseHas('password_reset_tokens', ['token_hash' => hash('sha256', $rawToken)]);
        $this->postJson('/api/auth/reset', ['token' => $rawToken, 'password' => 'new secure password', 'password_confirmation' => 'new secure password'])->assertBadRequest();
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'new secure password'])->assertOk();
    }

    public function test_expired_session_is_not_authenticated(): void
    {
        $user = User::create(['name' => 'Client User', 'email' => 'client@example.test', 'password_hash' => Hash::make('correct password'), 'password_salt' => '', 'account_type' => 'client', 'status' => 'active']);
        $token = app(\App\Services\AccountSessions::class)->issue($user);
        AccountSession::query()->whereKey(hash('sha256', $token))->update(['expires_at' => now()->subSecond()]);
        $this->withHeader('Authorization', 'Bearer '.$token)->getJson('/api/auth/me')->assertUnauthorized();
    }
}
