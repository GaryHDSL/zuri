<?php
require_once __DIR__.'/../../config/bootstrap.php';
try{$pdo=zuri_db();$u=zuri_user($pdo);if(!$u)zuri_json(['ok'=>false,'user'=>null],401);$admin=strtolower(trim((string)getenv('ADMIN_EMAIL')));$u['is_admin']=$admin!==''&&strtolower($u['email'])===$admin;zuri_json(['ok'=>true,'user'=>$u]);}catch(Throwable $e){zuri_json(['ok'=>false,'error'=>'Authentication service unavailable.'],503);}
