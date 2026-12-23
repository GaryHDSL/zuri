<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('quotations')) {
            Schema::create('quotations', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('quotation_number', 32)->unique();
                $table->string('transporter_id', 36);
                $table->string('client_user_id', 36)->nullable();
                $table->string('client_name', 160);
                $table->string('client_email', 254)->nullable();
                $table->char('currency', 3)->default('ZAR');
                $table->decimal('subtotal', 14, 2)->default(0);
                $table->decimal('tax', 14, 2)->default(0);
                $table->decimal('total', 14, 2)->default(0);
                $table->string('status', 20)->default('draft');
                $table->date('valid_until')->nullable();
                $table->text('notes')->nullable();
                $table->timestampsTz();
                $table->foreign('transporter_id')->references('id')->on('users')->cascadeOnDelete();
                $table->foreign('client_user_id')->references('id')->on('users')->nullOnDelete();
                $table->index(['transporter_id', 'created_at']);
                $table->index('client_user_id');
            });
        }

        if (! Schema::hasTable('quotation_items')) {
            Schema::create('quotation_items', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('quotation_id', 36);
                $table->string('description', 500);
                $table->decimal('quantity', 12, 3);
                $table->decimal('unit_price', 14, 2);
                $table->decimal('line_total', 14, 2);
                $table->timestampsTz();
                $table->foreign('quotation_id')->references('id')->on('quotations')->cascadeOnDelete();
                $table->index('quotation_id');
            });
        }

        if (! Schema::hasTable('invoices')) {
            Schema::create('invoices', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('invoice_number', 32)->unique();
                $table->string('transporter_id', 36);
                $table->string('client_user_id', 36)->nullable();
                $table->string('quotation_id', 36)->nullable();
                $table->string('client_name', 160);
                $table->string('client_email', 254)->nullable();
                $table->char('currency', 3)->default('ZAR');
                $table->decimal('subtotal', 14, 2)->default(0);
                $table->decimal('tax', 14, 2)->default(0);
                $table->decimal('total', 14, 2)->default(0);
                $table->string('status', 20)->default('draft');
                $table->date('due_date')->nullable();
                $table->text('notes')->nullable();
                $table->timestampsTz();
                $table->foreign('transporter_id')->references('id')->on('users')->cascadeOnDelete();
                $table->foreign('client_user_id')->references('id')->on('users')->nullOnDelete();
                $table->foreign('quotation_id')->references('id')->on('quotations')->nullOnDelete();
                $table->index(['transporter_id', 'created_at']);
                $table->index('client_user_id');
            });
        }

        if (! Schema::hasTable('invoice_items')) {
            Schema::create('invoice_items', function (Blueprint $table): void {
                $table->string('id', 36)->primary();
                $table->string('invoice_id', 36);
                $table->string('description', 500);
                $table->decimal('quantity', 12, 3);
                $table->decimal('unit_price', 14, 2);
                $table->decimal('line_total', 14, 2);
                $table->timestampsTz();
                $table->foreign('invoice_id')->references('id')->on('invoices')->cascadeOnDelete();
                $table->index('invoice_id');
            });
        }
    }

    public function down(): void
    {
        foreach (['invoice_items', 'invoices', 'quotation_items', 'quotations'] as $table) {
            if (Schema::hasTable($table) && DB::table($table)->exists()) {
                throw new \RuntimeException('Transporter document tables contain business records; back up and migrate them before rollback.');
            }
        }

        Schema::dropIfExists('invoice_items');
        Schema::dropIfExists('invoices');
        Schema::dropIfExists('quotation_items');
        Schema::dropIfExists('quotations');
    }
};
