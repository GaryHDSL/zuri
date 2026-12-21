<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('zuri_users', function (Blueprint $table) {
            $table->id(); $table->string('name'); $table->string('email')->unique();
            $table->timestamp('email_verified_at')->nullable(); $table->string('password')->nullable();
            $table->string('role')->default('customer')->index(); $table->string('google_id')->nullable()->unique();
            $table->text('avatar')->nullable(); $table->rememberToken(); $table->timestamps();
        });
        Schema::create('zuri_password_reset_tokens', function (Blueprint $table) {
            $table->string('email')->primary(); $table->string('token'); $table->timestamp('created_at')->nullable();
        });
        Schema::create('zuri_sessions', function (Blueprint $table) {
            $table->string('id')->primary(); $table->foreignId('user_id')->nullable()->index();
            $table->string('ip_address',45)->nullable(); $table->text('user_agent')->nullable();
            $table->longText('payload'); $table->integer('last_activity')->index();
        });
        Schema::create('zuri_site_pages', function (Blueprint $table) {
            $table->id(); $table->string('slug')->unique(); $table->string('title');
            $table->json('content')->nullable(); $table->string('meta_title')->nullable();
            $table->string('meta_description',320)->nullable(); $table->boolean('is_published')->default(false);
            $table->timestamps();
        });
        Schema::create('zuri_site_settings', function (Blueprint $table) {
            $table->id(); $table->string('key')->unique(); $table->json('value')->nullable(); $table->timestamps();
        });
        Schema::create('zuri_services', function (Blueprint $table) {
            $table->id(); $table->string('slug')->unique(); $table->string('title');
            $table->text('summary')->nullable(); $table->longText('body')->nullable();
            $table->string('image')->nullable(); $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0); $table->timestamps();
        });
        Schema::create('zuri_enquiries', function (Blueprint $table) {
            $table->id(); $table->string('name'); $table->string('email'); $table->string('phone')->nullable();
            $table->string('subject'); $table->text('message'); $table->string('status')->default('new')->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['zuri_enquiries','zuri_services','zuri_site_settings','zuri_site_pages','zuri_sessions','zuri_password_reset_tokens','zuri_users'] as $table) Schema::dropIfExists($table);
    }
};
