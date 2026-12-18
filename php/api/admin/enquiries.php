<?php
require_once __DIR__.'/../../config/bootstrap.php';
try {
 $pdo=zuri_db();
 if(!zuri_admin($pdo)) zuri_json(['ok'=>false,'error'=>'Administrator sign-in required.'],401);
 if($_SERVER['REQUEST_METHOD']==='GET') {
  $q=$pdo->query("SELECT id,name,email,phone,NULL::text AS company,subject AS service,message AS details,enquiry_type AS form_type,status,created_at FROM enquiries ORDER BY created_at DESC LIMIT 250");
  zuri_json(['ok'=>true,'enquiries'=>$q->fetchAll()]);
 }
 if($_SERVER['REQUEST_METHOD']==='PATCH') {
  $b=zuri_body(); $id=filter_var($b['id']??null,FILTER_VALIDATE_INT); $status=(string)($b['status']??'');
  if(!$id||!in_array($status,['new','in_progress','completed','archived'],true)) zuri_json(['ok'=>false,'error'=>'Invalid enquiry update.'],400);
  $q=$pdo->prepare('UPDATE enquiries SET status=:s,updated_at=NOW() WHERE id=:id'); $q->execute(['s'=>$status,'id'=>$id]);
  if(!$q->rowCount()) zuri_json(['ok'=>false,'error'=>'Enquiry not found.'],404);
  zuri_json(['ok'=>true]);
 }
 zuri_json(['ok'=>false,'error'=>'Method not allowed.'],405);
} catch(Throwable $e) { error_log($e->getMessage()); zuri_json(['ok'=>false,'error'=>'Unable to process administrator request.'],500); }
