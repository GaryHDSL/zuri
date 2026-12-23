<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('users')) {
            Schema::create('users', function (Blueprint $table): void {
                // UUID-formatted string keys preserve compatibility with the existing PostgreSQL schema.
                $table->string('id', 36)->primary();
                $table->string('name', 120);
                $table->string('email', 254);
                $table->string('phone', 40)->nullable();
                $table->text('password_hash');
                $table->text('password_salt')->default('');
                $table->string('account_type', 20)->default('client');
                $table->string('status', 20)->default('active');
                $table->timestampsTz();
            });
        } else {
            Schema::table('users', function (Blueprint $table): void {
                if (! Schema::hasColumn('users', 'phone')) {
                    $table->string('phone', 40)->nullable();
                }
                if (! Schema::hasColumn('users', 'account_type')) {
                    $table->string('account_type', 20)->default('client');
                }
                if (! Schema::hasColumn('users', 'status')) {
                    $table->string('status', 20)->default('active');
                }
                if (! Schema::hasColumn('users', 'created_at')) {
                    $table->timestampTz('created_at')->useCurrent();
                }
                if (! Schema::hasColumn('users', 'updated_at')) {
                    $table->timestampTz('updated_at')->nullable();
                }
            });
        }

        if (! Schema::hasTable('legacy_transporter_review_conversions')) {
            Schema::create('legacy_transporter_review_conversions', function (Blueprint $table): void {
                $table->string('user_id', 36)->primary();
                $table->string('original_account_type', 20);
                $table->string('original_status', 20)->nullable();
                $table->timestampTz('converted_at')->useCurrent();
            });
        }

        // Keep the exact old role and status so a rollback can restore only
        // accounts that are still awaiting review. IDs, credentials and documents
        // remain on their original rows and are never copied or rewritten.
        $legacyAccounts = DB::table('users')->whereIn('account_type', ['engineer', 'agent'])
            ->get(['id', 'account_type', 'status']);
        foreach ($legacyAccounts as $legacyAccount) {
            DB::table('legacy_transporter_review_conversions')->insertOrIgnore([
                'user_id' => $legacyAccount->id,
                'original_account_type' => $legacyAccount->account_type,
                'original_status' => $legacyAccount->status,
            ]);
        }
        DB::table('users')->whereIn('account_type', ['engineer', 'agent'])
            ->update(['account_type' => 'transporter', 'status' => 'pending_review']);
        if ($legacyAccounts->isNotEmpty() && Schema::hasTable('sessions')) {
            DB::table('sessions')->whereIn('user_id', $legacyAccounts->pluck('id'))->delete();
        }

        // Canonical lowercase emails are used in application code; this index also blocks case variants.
        DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique ON users (LOWER(email))');

        if (! Schema::hasTable('admins')) {
            Schema::create('admins', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('user_id', 36)->unique();
                $table->json('permissions')->default('[]');
                $table->string('status', 20)->default('active');
                $table->timestampsTz();
                $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            });
        }

        if (! Schema::hasTable('sessions')) {
            Schema::create('sessions', function (Blueprint $table): void {
                $table->string('token_hash', 64)->primary();
                $table->string('user_id', 36);
                $table->timestampTz('expires_at');
                $table->timestampTz('created_at')->useCurrent();
                $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
                $table->index('user_id');
                $table->index('expires_at');
            });
        }

        if (! Schema::hasTable('password_reset_tokens')) {
            Schema::create('password_reset_tokens', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('user_id', 36);
                $table->string('token_hash', 64)->unique();
                $table->timestampTz('expires_at');
                $table->timestampTz('created_at')->useCurrent();
                $table->timestampTz('used_at')->nullable();
                $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
                $table->index(['user_id', 'created_at']);
                $table->index('expires_at');
            });
        }

        if (! Schema::hasTable('enquiries')) {
            Schema::create('enquiries', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('user_id', 36)->nullable();
                $table->string('form_type', 20);
                $table->string('name', 160);
                $table->string('email', 254);
                $table->string('phone', 60)->nullable();
                $table->string('company', 180)->nullable();
                $table->string('service', 180)->nullable();
                $table->text('details')->nullable();
                $table->json('payload_json')->default('{}');
                $table->string('source_page', 180)->nullable();
                $table->string('status', 24)->default('new');
                $table->timestampsTz();
                $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
                $table->index('created_at');
                $table->index('email');
                $table->index('status');
            });
        } else {
            Schema::table('enquiries', function (Blueprint $table): void {
                if (! Schema::hasColumn('enquiries', 'user_id')) {
                    $table->string('user_id', 36)->nullable();
                    $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
                }
                if (! Schema::hasColumn('enquiries', 'updated_at')) {
                    $table->timestampTz('updated_at')->nullable();
                }
            });
        }
    }

    public function down(): void
    {
        // Restore the legacy role and status only for accounts that remain
        // pending. An administrator-approved account stays an active transporter.
        if (Schema::hasTable('legacy_transporter_review_conversions') && Schema::hasTable('users')) {
            $conversions = DB::table('legacy_transporter_review_conversions')->get();
            foreach ($conversions as $conversion) {
                DB::table('users')
                    ->where('id', $conversion->user_id)
                    ->where('account_type', 'transporter')
                    ->where('status', 'pending_review')
                    ->update([
                        'account_type' => $conversion->original_account_type,
                        'status' => $conversion->original_status,
                    ]);
            }
            Schema::dropIfExists('legacy_transporter_review_conversions');
        }

        // Keep shared account, administrator, auth and enquiry data intact.
    }
};
