<?php

namespace App\Http\Controllers\Api;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class HealthController
{
    public function show()
    {
        try {
            DB::select('SELECT 1');
            $required = ['users', 'admins', 'sessions', 'password_reset_tokens', 'enquiries', 'quotations', 'invoices', 'marketplace_listings', 'marketplace_requests', 'marketplace_enquiries', 'marketplace_messages', 'marketplace_offers', 'marketplace_orders'];
            $missing = array_values(array_filter($required, fn (string $table): bool => ! Schema::hasTable($table)));

            if ($missing !== []) {
                return response()->json([
                    'ok' => false,
                    'database' => 'connected',
                    'engine' => DB::connection()->getDriverName(),
                    'schema' => 'incomplete',
                    'missing_tables' => $missing,
                ], 503);
            }

            return response()->json([
                'ok' => true,
                'database' => 'connected',
                'engine' => DB::connection()->getDriverName(),
                'schema' => 'ready',
            ]);
        } catch (\Throwable $exception) {
            report($exception);

            return response()->json([
                'ok' => false,
                'database' => 'error',
                'engine' => config('database.default'),
                'schema' => 'unknown',
                'error' => 'Database connection or schema check failed.',
            ], 503);
        }
    }
}
