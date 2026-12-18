<?php
declare(strict_types=1);
// Backward-compatible include for PHP pages that need the Zuri PostgreSQL PDO connection.
require_once __DIR__ . '/php/config/database.php';
$pdo = zuri_db();
