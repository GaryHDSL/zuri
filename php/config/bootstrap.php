<?php
declare(strict_types=1);
require_once __DIR__ . '/database.php';
function zuri_json(array $data, int $status=200, array $headers=[]): never {
 http_response_code($status); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
 foreach($headers as $k=>$v) header($k.': '.$v);
 echo json_encode($data, JSON_UNESCAPED_SLASHES); exit;
}
function zuri_body(): array { $v=json_decode(file_get_contents('php://input'),true); return is_array($v)?$v:[]; }
function zuri_token(): ?string { $c=$_COOKIE['zuri_session']??''; return preg_match('/^[a-f0-9]{64}$/i',$c)?$c:null; }
function zuri_hash(string $v): string { return hash('sha256',$v); }
function zuri_user(PDO $pdo): ?array {
 $t=zuri_token(); if(!$t)return null;
 $q=$pdo->prepare('SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=:h AND s.expires_at>NOW()');
 $q->execute(['h'=>zuri_hash($t)]); return $q->fetch()?:null;
}
function zuri_admin(PDO $pdo): ?array {
 $u=zuri_user($pdo); $email=strtolower(trim((string)getenv('ADMIN_EMAIL')));
 return $u && $email!=='' && strtolower($u['email'])===$email ? $u : null;
}
function zuri_password(string $password): string { return password_hash($password, PASSWORD_ARGON2ID); }
function zuri_set_session(PDO $pdo, int $userId): void {
 $token=bin2hex(random_bytes(32)); $q=$pdo->prepare('INSERT INTO sessions(user_id,token_hash,expires_at) VALUES(:u,:h,NOW()+INTERVAL \'7 days\')');
 $q->execute(['u'=>$userId,'h'=>zuri_hash($token)]);
 setcookie('zuri_session',$token,['expires'=>time()+604800,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
}
function zuri_origin_ok(): bool {
 $origin=$_SERVER['HTTP_ORIGIN']??''; if($origin==='')return true;
 $expected=($_SERVER['HTTPS']??'')==='on'?'https://':'http://'; $expected.=$_SERVER['HTTP_HOST']??'';
 return hash_equals($expected,$origin);
}
