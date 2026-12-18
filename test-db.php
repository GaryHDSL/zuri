<?php
declare(strict_types=1);
require_once __DIR__ . '/php/config/bootstrap.php';
try {
 $pdo = zuri_db();
 $version = $pdo->query('SELECT version()')->fetchColumn();
 header('Content-Type: application/json; charset=utf-8');
 header('Cache-Control: no-store');
 echo json_encode(['ok'=>true,'database'=>'connected','engine'=>'postgresql','server_version'=>$version]);
} catch (Throwable $e) {
 error_log('Zuri database test: '.$e->getMessage());
 zuri_json(['ok'=>false,'database'=>'disconnected','error'=>'PostgreSQL connection failed.'],503);
}
