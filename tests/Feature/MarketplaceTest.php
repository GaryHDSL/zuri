<?php

namespace Tests\Feature;

use App\Models\SourcingRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class MarketplaceTest extends TestCase
{
    use RefreshDatabase;

    public function test_clients_and_transporters_can_both_list_products_and_source_products(): void
    {
        foreach (['client', 'transporter'] as $type) {
            $user = $this->user($type, $type.'@example.test');
            $token = app(\App\Services\AccountSessions::class)->issue($user);
            $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/marketplace/listings', [
                'title' => ucfirst($type).' product', 'category' => 'general_wholesale', 'description' => 'Available for sale to Zuri members.',
                'unit_price' => 125, 'currency' => 'ZAR', 'quantity' => 8, 'unit' => 'units', 'location' => 'Johannesburg',
            ])->assertCreated();
            $this->withHeader('Authorization', 'Bearer '.$token)->postJson('/api/marketplace/requests', [
                'title' => ucfirst($type).' sourcing request', 'category' => 'construction_materials', 'description' => 'Need building materials for a project.',
                'quantity' => 20, 'unit' => 'tonnes', 'specifications' => 'Grade and size to be confirmed.',
                'delivery_location' => 'Durban', 'target_price' => 900, 'currency' => 'ZAR',
            ])->assertCreated();
        }

        $this->assertDatabaseCount('marketplace_listings', 2);
        $this->assertDatabaseCount('marketplace_requests', 2);
    }

    public function test_buyer_and_seller_can_negotiate_but_other_accounts_cannot_read_the_thread(): void
    {
        $seller = $this->user('transporter', 'seller@example.test');
        $buyer = $this->user('client', 'buyer@example.test');
        $outsider = $this->user('client', 'outsider@example.test');
        $listing = $this->listing($seller);

        $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->postJson('/api/marketplace/products/'.$listing->id.'/enquiries', [
            'quantity' => 2, 'message' => 'Can you deliver this next week?', 'offer_price' => 110,
        ])->assertCreated();
        $enquiry = \App\Models\MarketplaceEnquiry::firstOrFail();
        $this->withHeader('Authorization', 'Bearer '.$this->token($seller))->postJson('/api/marketplace/enquiries/'.$enquiry->id.'/messages', [
            'message' => 'Yes, delivery is available.', 'offer_price' => 118,
        ])->assertCreated();
        $this->withHeader('Authorization', 'Bearer '.$this->token($outsider))->postJson('/api/marketplace/enquiries/'.$enquiry->id.'/messages', [
            'message' => 'I should not see this conversation.',
        ])->assertForbidden();
        $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->getJson('/api/marketplace/enquiries')
            ->assertOk()->assertJsonPath('enquiries.data.0.messages.1.body', 'Yes, delivery is available.');
    }

    public function test_order_status_is_limited_to_buyer_and_seller_and_updates_stock(): void
    {
        $seller = $this->user('transporter', 'seller@example.test');
        $buyer = $this->user('client', 'buyer@example.test');
        $outsider = $this->user('client', 'outsider@example.test');
        $listing = $this->listing($seller, 5, 100);

        $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->postJson('/api/marketplace/orders', [
            'listing_id' => $listing->id, 'quantity' => 2,
        ])->assertCreated();
        $order = \App\Models\MarketplaceOrder::firstOrFail();
        $this->withHeader('Authorization', 'Bearer '.$this->token($outsider))->patchJson('/api/marketplace/orders/'.$order->id, ['status' => 'accepted'])->assertForbidden();
        $sellerToken = $this->token($seller);
        $this->withHeader('Authorization', 'Bearer '.$sellerToken)->patchJson('/api/marketplace/orders/'.$order->id, ['status' => 'accepted'])->assertOk();
        $this->assertDatabaseHas('marketplace_listings', ['id' => $listing->id, 'quantity' => '3.000']);
        $this->withHeader('Authorization', 'Bearer '.$sellerToken)->patchJson('/api/marketplace/orders/'.$order->id, ['status' => 'processing'])->assertOk();
        $this->withHeader('Authorization', 'Bearer '.$sellerToken)->patchJson('/api/marketplace/orders/'.$order->id, ['status' => 'shipped'])->assertOk();
        $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->patchJson('/api/marketplace/orders/'.$order->id, ['status' => 'completed'])->assertOk();

        // Reverse the roles: a transporter can also buy from a client seller.
        $clientSeller = $this->user('client', 'client-seller@example.test');
        $transporterBuyer = $this->user('transporter', 'transporter-buyer@example.test');
        $clientListing = $this->listing($clientSeller, 3, 25);
        $this->withHeader('Authorization', 'Bearer '.$this->token($transporterBuyer))->postJson('/api/marketplace/orders', [
            'listing_id' => $clientListing->id, 'quantity' => 1,
        ])->assertCreated();
    }

    public function test_public_sadc_demand_board_lists_open_requests_without_customer_contact_details(): void
    {
        $buyer = $this->user('client', 'private-buyer@example.test');
        SourcingRequest::create([
            'owner_id' => $buyer->id,
            'title' => 'Bulk diesel supply required',
            'category' => 'fuel_logistics_supplies',
            'description' => 'Need 20,000 litres delivered to Gaborone, Botswana. Contact buyer@example.test or +267 71234567.',
            'quantity' => 20000,
            'unit' => 'litres',
            'delivery_location' => 'Gaborone, Botswana',
            'currency' => 'BWP',
            'status' => 'open',
        ]);

        $this->getJson('/api/marketplace/public-demand')
            ->assertOk()
            ->assertJsonPath('count', 1)
            ->assertJsonPath('demands.0.destination_country', 'Botswana')
            ->assertJsonPath('demands.0.title', 'Bulk diesel supply required')
            ->assertDontSee('private-buyer@example.test')
            ->assertDontSee('+267 71234567');

        $this->getJson('/api/marketplace/public-demand?country=Zambia')
            ->assertOk()
            ->assertJsonPath('count', 0);
    }

    public function test_sourcing_offer_acceptance_creates_an_order_and_closes_request(): void
    {
        $buyer = $this->user('client', 'buyer@example.test');
        $supplier = $this->user('transporter', 'supplier@example.test');
        $request = $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->postJson('/api/marketplace/requests', [
            'title' => 'Source diesel', 'category' => 'fuel_logistics_supplies', 'description' => 'Need low sulphur diesel.',
            'quantity' => 1000, 'unit' => 'litres', 'delivery_location' => 'Gaborone', 'currency' => 'ZAR',
        ])->assertCreated()->json('request');
        $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->postJson('/api/marketplace/requests/'.$request['id'].'/offers', [
            'quantity' => 1000, 'unit_price' => 24, 'message' => 'Can supply within five days.',
        ])->assertForbidden();
        $offer = $this->withHeader('Authorization', 'Bearer '.$this->token($supplier))->postJson('/api/marketplace/requests/'.$request['id'].'/offers', [
            'quantity' => 1000, 'unit_price' => 24, 'delivery_days' => 5, 'message' => 'Can supply within five days.',
        ])->assertCreated()->json('offer');
        $this->withHeader('Authorization', 'Bearer '.$this->token($buyer))->patchJson('/api/marketplace/offers/'.$offer['id'], ['status' => 'accepted'])
            ->assertOk()->assertJsonPath('order.total', '24000.00');
        $this->assertDatabaseHas('marketplace_requests', ['id' => $request['id'], 'status' => 'fulfilled']);
        $this->assertDatabaseHas('marketplace_orders', ['offer_id' => $offer['id'], 'buyer_id' => $buyer->id, 'seller_id' => $supplier->id]);
    }

    public function test_listing_ownership_and_marketplace_role_are_enforced_without_exposing_seller_email(): void
    {
        $seller = $this->user('client', 'private-seller@example.test');
        $other = $this->user('transporter', 'other@example.test');
        $admin = $this->user('admin', 'admin@example.test');
        \App\Models\Admin::create(['user_id' => $admin->id, 'permissions' => [], 'status' => 'active']);
        $listing = $this->listing($seller);
        $this->withHeader('Authorization', 'Bearer '.$this->token($other))->patchJson('/api/marketplace/listings/'.$listing->id, ['title' => 'Hijacked listing'])->assertForbidden();
        $response = $this->withHeader('Authorization', 'Bearer '.$this->token($other))->getJson('/api/marketplace/products')->assertOk();
        $this->assertStringNotContainsString('private-seller@example.test', $response->getContent());
        $this->withHeader('Authorization', 'Bearer '.$this->token($admin))->getJson('/api/marketplace/products')->assertForbidden();
        $this->withHeader('Authorization', '')->getJson('/api/marketplace/products')->assertUnauthorized();
    }

    public function test_marketplace_oversight_requires_an_administrator_permission(): void
    {
        $client = $this->user('client', 'client@example.test');
        $this->withHeader('Authorization', 'Bearer '.$this->token($client))->getJson('/api/admin/marketplace/oversight')->assertForbidden();
        $admin = $this->user('admin', 'admin@example.test');
        \App\Models\Admin::create(['user_id' => $admin->id, 'permissions' => ['marketplace.manage'], 'status' => 'active']);
        $this->withHeader('Authorization', 'Bearer '.$this->token($admin))->getJson('/api/admin/marketplace/oversight')
            ->assertOk()->assertJsonPath('marketplace.active_listings', 0);
    }

    public function test_marketplace_migration_refuses_to_drop_existing_business_records(): void
    {
        $seller = $this->user('transporter', 'rollback-seller@example.test');
        $listing = $this->listing($seller);
        $migration = require base_path('database/migrations/2026_12_23_000002_create_marketplace_tables.php');

        try {
            $migration->down();
            $this->fail('The rollback should refuse to drop existing marketplace records.');
        } catch (\RuntimeException $exception) {
            $this->assertStringContainsString('contain business records', $exception->getMessage());
        }

        $this->assertDatabaseHas('marketplace_listings', ['id' => $listing->id, 'seller_id' => $seller->id]);
    }

    private function listing(User $seller, int $quantity = 10, float $price = 100): \App\Models\MarketplaceListing
    {
        return \App\Models\MarketplaceListing::create([
            'seller_id' => $seller->id, 'title' => 'Heavy duty trailer', 'category' => 'trucks_trailers',
            'description' => 'A well maintained commercial trailer.', 'unit_price' => $price, 'currency' => 'ZAR',
            'quantity' => $quantity, 'unit' => 'units', 'location' => 'Harare', 'status' => 'active',
        ]);
    }

    private function user(string $type, string $email): User
    {
        return User::create(['name' => ucfirst($type).' Member', 'email' => $email, 'password_hash' => Hash::make('member-password'), 'password_salt' => '', 'account_type' => $type, 'status' => 'active']);
    }

    private function token(User $user): string
    {
        return app(\App\Services\AccountSessions::class)->issue($user);
    }
}
