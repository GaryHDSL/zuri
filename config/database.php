<?php

use App\Support\PostgresDatabaseUrl;

$isProduction = env('APP_ENV') === 'production';
$requestedConnection = env('DB_CONNECTION', 'pgsql');

if ($isProduction && strtolower((string) $requestedConnection) !== 'pgsql') {
    throw new \InvalidArgumentException('Production requires DB_CONNECTION=pgsql.');
}

$databaseUrl = PostgresDatabaseUrl::normalize(env('DATABASE_URL'));
$databaseSslMode = 'verify-full';
$databaseHost = env('DB_HOST', $isProduction ? null : '127.0.0.1');
$databaseName = env('DB_DATABASE', $isProduction ? null : 'forge');
$databaseUser = env('DB_USERNAME', $isProduction ? null : 'forge');

if ($isProduction) {
    $urlParts = $databaseUrl === null ? [] : parse_url($databaseUrl);
    $effectiveName = isset($urlParts['path']) ? ltrim($urlParts['path'], '/') : null;
    $effectiveHost = $urlParts['host'] ?? null;
    $effectiveUser = $urlParts['user'] ?? null;
    $effectivePassword = $urlParts['pass'] ?? null;

    if (! $effectiveHost || ! str_ends_with(strtolower((string) $effectiveHost), '.pg.psdb.cloud')
        || strtolower((string) $effectiveName) !== 'postgres' || ! $effectiveUser || ! $effectivePassword) {
        throw new \InvalidArgumentException('Production requires a PlanetScale PostgreSQL DATABASE_URL for the nova8i service.');
    }
}

return [
    'default' => $isProduction ? 'pgsql' : $requestedConnection,
    'connections' => [
        'pgsql' => [
            'driver' => 'pgsql',
            'url' => $databaseUrl,
            'host' => $databaseHost,
            'port' => env('DB_PORT', '5432'),
            'database' => $databaseName,
            'username' => $databaseUser,
            'password' => env('DB_PASSWORD', ''),
            'charset' => 'utf8',
            'prefix' => '',
            'prefix_indexes' => true,
            'search_path' => env('DB_SCHEMA', 'public'),
            'sslmode' => $databaseSslMode,
        ],
        'sqlite' => [
            'driver' => 'sqlite',
            'url' => env('DATABASE_URL'),
            'database' => env('DB_DATABASE', database_path('database.sqlite')),
            'prefix' => '',
            'foreign_key_constraints' => env('DB_FOREIGN_KEYS', true),
            'busy_timeout' => null,
            'journal_mode' => null,
            'synchronous' => null,
        ],
    ],
    'migrations' => ['table' => 'migrations', 'update_date_on_publish' => true],
];
