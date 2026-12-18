<?php
require_once __DIR__.'/../config/bootstrap.php';
if(!zuri_origin_ok()) zuri_json(['ok'=>false,'error'=>'Invalid request origin.'],403);
try {
 $pdo=zuri_db(); $b=zuri_body(); $type=trim((string)($b['form_type']??'contact'));
 if(!in_array($type,['contact','sourcing'],true)) zuri_json(['ok'=>false,'error'=>'Unsupported enquiry type.'],400);
 $name=trim((string)($b['name']??'')); $email=strtolower(trim((string)($b['email']??'')));
 if($name===''||!filter_var($email,FILTER_VALIDATE_EMAIL)) zuri_json(['ok'=>false,'error'=>'Please provide your name and valid email.'],400);
 $phone=substr(trim((string)($b['phone']??'')),0,60);
 $subject=substr(trim((string)($b['subject']??$b['service']??$b['mineral']??'')),0,250);
 $message=trim((string)($b['message']??$b['details']??''));
 $extra=[]; foreach(['company','role','mineral','quantity','origin','destination','grade','location'] as $key) { if(isset($b[$key])&&is_scalar($b[$key])) $extra[]=$key.': '.trim((string)$b[$key]); }
 if($extra) $message=implode("\n",$extra).($message!==''?"\n\n":'').$message;
 $message=substr($message,0,5000);
 $q=$pdo->prepare('INSERT INTO enquiries(name,email,phone,subject,message,enquiry_type) VALUES(:n,:e,:p,:s,:m,:t) RETURNING id');
 $q->execute(['n'=>$name,'e'=>$email,'p'=>$phone,'s'=>$subject,'m'=>$message,'t'=>$type]);
 zuri_json(['ok'=>true,'id'=>$q->fetchColumn(),'message'=>'Your enquiry has been saved securely.'],201);
} catch(Throwable $e) { error_log($e->getMessage()); zuri_json(['ok'=>false,'error'=>'We could not save your enquiry.'],500); }
