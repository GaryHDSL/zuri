<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('marketplace_listings', function (Blueprint $table): void {
            $table->string('id', 36)->primary();
            $table->string('seller_id', 36);
            $table->string('title', 180);
            $table->string('category', 60);
            $table->text('description');
            $table->decimal('unit_price', 14, 2)->nullable();
            $table->char('currency', 3)->default('ZAR');
            $table->decimal('quantity', 14, 3)->nullable();
            $table->string('unit', 40)->nullable();
            $table->string('location', 180);
            $table->string('photo_path', 500)->nullable();
            $table->string('status', 20)->default('active');
            $table->timestampsTz();
            $table->foreign('seller_id')->references('id')->on('users')->cascadeOnDelete();
            $table->index(['status', 'category', 'created_at']);
            $table->index(['seller_id', 'status']);
        });

        Schema::create('marketplace_requests', function (Blueprint $table): void {
            $table->string('id', 36)->primary();
            $table->string('owner_id', 36);
            $table->string('title', 180);
            $table->string('category', 60);
            $table->text('description');
            $table->decimal('quantity', 14, 3);
            $table->string('unit', 40);
            $table->text('specifications')->nullable();
            $table->string('delivery_location', 180);
            $table->decimal('target_price', 14, 2)->nullable();
            $table->char('currency', 3)->default('ZAR');
            $table->string('status', 20)->default('open');
            $table->timestampsTz();
            $table->foreign('owner_id')->references('id')->on('users')->cascadeOnDelete();
            $table->index(['status', 'category', 'created_at']);
            $table->index(['owner_id', 'status']);
        });

        Schema::create('marketplace_enquiries', function (Blueprint $table): void {
            $table->string('id', 36)->primary();
            $table->string('listing_id', 36);
            $table->string('buyer_id', 36);
            $table->string('seller_id', 36);
            $table->decimal('quantity', 14, 3)->nullable();
            $table->text('message');
            $table->decimal('offer_price', 14, 2)->nullable();
            $table->char('currency', 3)->default('ZAR');
            $table->string('status', 20)->default('open');
            $table->timestampsTz();
            $table->foreign('listing_id')->references('id')->on('marketplace_listings')->cascadeOnDelete();
            $table->foreign('buyer_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('seller_id')->references('id')->on('users')->cascadeOnDelete();
            $table->index(['buyer_id', 'created_at']);
            $table->index(['seller_id', 'created_at']);
        });

        Schema::create('marketplace_messages', function (Blueprint $table): void {
            $table->string('id', 36)->primary();
            $table->string('enquiry_id', 36);
            $table->string('sender_id', 36);
            $table->text('body');
            $table->decimal('offer_price', 14, 2)->nullable();
            $table->char('currency', 3)->default('ZAR');
            $table->timestampsTz();
            $table->foreign('enquiry_id')->references('id')->on('marketplace_enquiries')->cascadeOnDelete();
            $table->foreign('sender_id')->references('id')->on('users')->cascadeOnDelete();
            $table->index(['enquiry_id', 'created_at']);
        });

        Schema::create('marketplace_offers', function (Blueprint $table): void {
            $table->string('id', 36)->primary();
            $table->string('request_id', 36);
            $table->string('supplier_id', 36);
            $table->decimal('quantity', 14, 3);
            $table->decimal('unit_price', 14, 2);
            $table->char('currency', 3)->default('ZAR');
            $table->unsignedSmallInteger('delivery_days')->nullable();
            $table->text('message')->nullable();
            $table->string('status', 20)->default('pending');
            $table->timestampsTz();
            $table->foreign('request_id')->references('id')->on('marketplace_requests')->cascadeOnDelete();
            $table->foreign('supplier_id')->references('id')->on('users')->cascadeOnDelete();
            $table->index(['request_id', 'status']);
            $table->index(['supplier_id', 'created_at']);
        });

        Schema::create('marketplace_orders', function (Blueprint $table): void {
            $table->string('id', 36)->primary();
            $table->string('listing_id', 36)->nullable();
            $table->string('request_id', 36)->nullable();
            $table->string('offer_id', 36)->nullable()->unique();
            $table->string('buyer_id', 36);
            $table->string('seller_id', 36);
            $table->decimal('quantity', 14, 3);
            $table->decimal('unit_price', 14, 2);
            $table->decimal('total', 14, 2);
            $table->char('currency', 3)->default('ZAR');
            $table->string('status', 20)->default('pending');
            $table->text('notes')->nullable();
            $table->timestampsTz();
            $table->foreign('listing_id')->references('id')->on('marketplace_listings')->nullOnDelete();
            $table->foreign('request_id')->references('id')->on('marketplace_requests')->nullOnDelete();
            $table->foreign('offer_id')->references('id')->on('marketplace_offers')->nullOnDelete();
            $table->foreign('buyer_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('seller_id')->references('id')->on('users')->cascadeOnDelete();
            $table->index(['buyer_id', 'status', 'created_at']);
            $table->index(['seller_id', 'status', 'created_at']);
        });
    }

    public function down(): void
    {
        foreach (['marketplace_orders', 'marketplace_offers', 'marketplace_messages', 'marketplace_enquiries', 'marketplace_requests', 'marketplace_listings'] as $table) {
            if (Schema::hasTable($table) && DB::table($table)->exists()) {
                throw new \RuntimeException('Marketplace tables contain business records; back up and migrate them before rollback.');
            }
        }

        Schema::dropIfExists('marketplace_orders');
        Schema::dropIfExists('marketplace_offers');
        Schema::dropIfExists('marketplace_messages');
        Schema::dropIfExists('marketplace_enquiries');
        Schema::dropIfExists('marketplace_requests');
        Schema::dropIfExists('marketplace_listings');
    }
};
