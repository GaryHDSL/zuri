<?php

use App\Support\PostgresDatabaseUrl;
use InvalidArgumentException;

$isProduction = env('APP_ENV') === 'production';
$requestedConnection = env('DB_CONNECTION', 'pgsql');

if ($isProduction && strtolower((string) $requestedConnection) !== 'pgsql') {
    throw new InvalidArgumentException('Production requires DB_CONNECTION=pgsql.');
}

$databaseUrl = PostgresDatabaseUrl::normalize(env('DATABASE_URL'));
$databaseSslMode = strtolower((string) env('DB_SSLMODE', 'require'));
$databaseHost = env('DB_HOST', $isProduction ? null : '127.0.0.1');
$databaseName = env('DB_DATABASE', $isProduction ? null : 'forge');
$databaseUser = env('DB_USERNAME', $isProduction ? null : 'forge');

if (! in_array($databaseSslMode, ['require', 'verify-ca', 'verify-full'], true)) {
    throw new InvalidArgumentException('PostgreSQL SSL mode must require encrypted connections.');
}

if ($isProduction) {
    $urlParts = $databaseUrl === null ? [] : parse_url($databaseUrl);
    $effectiveHost = $urlParts['host'] ?? $databaseHost;
    $effectiveName = isset($urlParts['path']) ? ltrim($urlParts['path'], '/') : $databaseName;
    $effectiveUser = $urlParts['user'] ?? $databaseUser;
    $effectivePassword = $urlParts['pass'] ?? env('DB_PASSWORD');

    if (! $effectiveHost || in_array(strtolower((string) $effectiveHost), ['localhost', '127.0.0.1', '::1'], true)
        || strtolower((string) $effectiveName) !== 'nova8i' || ! $effectiveUser || ! $effectivePassword) {
        throw new InvalidArgumentException('Production PostgreSQL connection settings are incomplete or unsafe.');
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
