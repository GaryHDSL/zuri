<?php
require_once __DIR__.'/../../config/bootstrap.php';
if(!zuri_origin_ok())zuri_json(['ok'=>false,'error'=>'Invalid request origin.'],403);
try {
 $pdo=zuri_db(); $b=zuri_body(); $name=trim((string)($b['name']??'')); $email=strtolower(trim((string)($b['email']??''))); $pw=(string)($b['password']??'');
 if(mb_strlen($name)<2||!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($pw)<12||strlen($pw)>200)zuri_json(['ok'=>false,'error'=>'Enter your name, valid email and password of at least 12 characters.'],400);
 $admin=strtolower(trim((string)getenv('ADMIN_EMAIL'))); if($admin!==''&&$email===$admin)zuri_json(['ok'=>false,'error'=>'This email is reserved for administrator setup.'],403);
 $q=$pdo->prepare('INSERT INTO users(name,email,password_hash) VALUES(:n,:e,:p) RETURNING id,name,email'); $q->execute(['n'=>$name,'e'=>$email,'p'=>zuri_password($pw)]); $u=$q->fetch(); zuri_set_session($pdo,(int)$u['id']);
 zuri_json(['ok'=>true,'user'=>['id'=>$u['id'],'name'=>$u['name'],'email'=>$u['email'],'is_admin'=>false]],201);
} catch(PDOException $e) { error_log($e->getMessage()); if(($e->errorInfo[0]??'')==='23505')zuri_json(['ok'=>false,'error'=>'An account with this email already exists.'],409); zuri_json(['ok'=>false,'error'=>'Registration service unavailable.'],500); }
