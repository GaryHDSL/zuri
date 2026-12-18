<?php
require_once __DIR__.'/../../config/bootstrap.php';
try{$pdo=zuri_db();$t=zuri_token();if($t){$q=$pdo->prepare('DELETE FROM sessions WHERE token_hash=:h');$q->execute(['h'=>zuri_hash($t)]);}}catch(Throwable $e){error_log($e->getMessage());}
setcookie('zuri_session','',['expires'=>1,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);zuri_json(['ok'=>true]);
