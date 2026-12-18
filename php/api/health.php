<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/../config/database.php';

try {
    $pdo = zuri_db();
    $stmt = $pdo->query(
        "SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name IN ('users', 'sessions', 'password_reset_tokens', 'enquiries')
         ORDER BY table_name"
    );
    $tables = array_column($stmt->fetchAll(), 'table_name');
    $required = ['enquiries', 'password_reset_tokens', 'sessions', 'users'];
    $ready = count(array_diff($required, $tables)) === 0;

    http_response_code($ready ? 200 : 503);
    echo json_encode([
        'ok' => $ready,
        'database' => 'connected',
        'engine' => 'postgresql',
        'schema' => $ready ? 'ready' : 'incomplete',
        'tables' => $tables,
        'missing_tables' => array_values(array_diff($required, $tables)),
    ], JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    error_log('Zuri PHP health check: ' . $e->getMessage());
    http_response_code(503);
    echo json_encode([
        'ok' => false,
        'database' => 'disconnected',
        'engine' => 'postgresql',
        'error' => 'Database connection failed.',
    ]);
}
