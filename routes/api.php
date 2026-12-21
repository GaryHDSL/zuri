<?php
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Hash;
use Illuminate\\Support\\Facades\\Route;
use Illuminate\\Support\\Facades\\Schema;
use Illuminate\\Support\\Str;

$clean=static fn($v,$n=2000)=>is_string($v)?mb_substr(trim($v),0,$n):'';
$getUser=static function(Request $r){
 $t=$r->cookie('zuri_session'); if(!$t)return null;
 return DB::table('sessions')->join('users','users.id','=','sessions.user_id')->where('sessions.token_hash',hash('sha256',$t))->where('sessions.expires_at','>',now())->select('users.id','users.name','users.email')->first();
};
$admin=static function(Request $r)use($getUser){$u=$getUser($r);$e=strtolower(trim((string)env('ADMIN_EMAIL')));return $u&&$e!==''&&strtolower($u->email)===$e?$u:null;};

Route::get('/health',function(){
 try{DB::select('SELECT 1');$tables=['enquiries','users','sessions','password_reset_tokens'];foreach($tables as $t)if(!Schema::hasTable($t))return response()->json(['ok'=>false,'database'=>'connected','engine'=>'postgresql','schema'=>'incomplete','missing_table'=>$t],503);
 return response()->json(['ok'=>true,'database'=>'connected','engine'=>'postgresql','schema'=>'ready','tables'=>$tables,'administrator_email_configured'=>filled(env('ADMIN_EMAIL')),'password_recovery_email_configured'=>filled(env('RESEND_API_KEY'))]);}
 catch(\\Throwable $e){report($e);return response()->json(['ok'=>false,'database'=>'error','engine'=>'postgresql','error'=>'Database connection or schema check failed.'],503);}
});
Route::post('/enquiries',function(Request $r)use($clean){
 if($r->header('Origin')&&$r->header('Origin')!==$r->getSchemeAndHttpHost())return response()->json(['ok'=>false,'error'=>'Invalid request origin.'],403);
 if(!$r->isJson())return response()->json(['ok'=>false,'error'=>'Send the enquiry as JSON.'],415);
 if(strlen($r->getContent())>12000)return response()->json(['ok'=>false,'error'=>'Enquiry is too large.'],413);
 $d=$r->json()->all();if($clean($d['website']??'',200)!=='')return response()->json(['ok'=>true,'message'=>'Enquiry received.'],201);
 $type=$clean($d['form_type']??'',20);$name=$clean($d['name']??'',160);$email=strtolower($clean($d['email']??'',254));
 if(!in_array($type,['contact','sourcing'],true))return response()->json(['ok'=>false,'error'=>'Unsupported enquiry type.'],400);
 if($name===''||!filter_var($email,FILTER_VALIDATE_EMAIL))return response()->json(['ok'=>false,'error'=>'Please provide your name and a valid email address.'],400);
 $p=[];foreach(['role','mineral','quantity','origin','destination','grade','subject','location']as $k){$v=$clean($d[$k]??'',500);if($v!=='')$p[$k]=$v;}
 try{DB::table('enquiries')->insert(['id'=>(string)Str::uuid(),'form_type'=>$type,'name'=>$name,'email'=>$email,'phone'=>$clean($d['phone']??'',60),'company'=>$clean($d['company']??'',180),'service'=>$clean($d['service']??($d['mineral']??''),180),'details'=>$clean($d['details']??($d['message']??''),5000),'payload_json'=>json_encode($p,JSON_THROW_ON_ERROR),'source_page'=>$clean($d['source_page']??'',180),'status'=>'new','created_at'=>now()]);return response()->json(['ok'=>true,'message'=>'Your enquiry has been saved securely.'],201);}
 catch(\\Throwable $e){report($e);return response()->json(['ok'=>false,'error'=>'We could not save your enquiry. Please try again.'],500);}
});
Route::post('/auth/register',function(Request $r)use($clean){
 $n=$clean($r->input('name'),120);$e=strtolower($clean($r->input('email'),254));$p=(string)$r->input('password','');
 if(mb_strlen($n)<2||!filter_var($e,FILTER_VALIDATE_EMAIL)||strlen($p)<12||strlen($p)>200)return response()->json(['ok'=>false,'error'=>'Enter your name, a valid email and a password of at least 12 characters.'],400);
 if(filled(env('ADMIN_EMAIL'))&&$e===strtolower(trim(env('ADMIN_EMAIL'))))return response()->json(['ok'=>false,'error'=>'This email is reserved for administrator setup.'],403);
 $id=(string)Str::uuid();$token=bin2hex(random_bytes(32));
 try{DB::table('users')->insert(['id'=>$id,'name'=>$n,'email'=>$e,'password_hash'=>Hash::make($p),'password_salt'=>'','created_at'=>now()]);DB::table('sessions')->insert(['token_hash'=>hash('sha256',$token),'user_id'=>$id,'expires_at'=>now()->addDays(7),'created_at'=>now()]);
 return response()->json(['ok'=>true,'user'=>['id'=>$id,'name'=>$n,'email'=>$e,'is_admin'=>false]],201)->cookie('zuri_session',$token,10080,'/',null,true,true,false,'lax');}
 catch(\\Illuminate\\Database\\QueryException $x){report($x);return response()->json(['ok'=>false,'error'=>'An account with this email may already exist. Please sign in.'],409);}
});
Route::post('/auth/login',function(Request $r)use($clean){
 if($r->header('Origin')&&$r->header('Origin')!==$r->getSchemeAndHttpHost())return response()->json(['ok'=>false,'error'=>'Invalid request origin.'],403);
 $e=strtolower($clean($r->input('email'),254));$p=(string)$r->input('password','');$u=DB::table('users')->whereRaw('LOWER(email)=?',[$e])->first();$valid=false;
 if($u&&$u->password_salt!==''){$legacy=hash_pbkdf2('sha256',$p,$u->password_salt,210000,64,false);$valid=hash_equals((string)$u->password_hash,$legacy);if($valid)DB::table('users')->where('id',$u->id)->update(['password_hash'=>Hash::make($p),'password_salt'=>'']);}
 elseif($u)$valid=Hash::check($p,(string)$u->password_hash);
 if(!$valid)return response()->json(['ok'=>false,'error'=>'Email or password is incorrect.'],401);
 $token=bin2hex(random_bytes(32));DB::table('sessions')->insert(['token_hash'=>hash('sha256',$token),'user_id'=>$u->id,'expires_at'=>now()->addDays(7),'created_at'=>now()]);
 return response()->json(['ok'=>true,'user'=>['id'=>$u->id,'name'=>$u->name,'email'=>$u->email,'is_admin'=>filled(env('ADMIN_EMAIL'))&&$e===strtolower(trim(env('ADMIN_EMAIL')))]])->cookie('zuri_session',$token,10080,'/',null,true,true,false,'lax');
});
Route::get('/auth/me',function(Request $r)use($getUser){$u=$getUser($r);return $u?response()->json(['ok'=>true,'user'=>['id'=>$u->id,'name'=>$u->name,'email'=>$u->email,'is_admin'=>filled(env('ADMIN_EMAIL'))&&strtolower($u->email)===strtolower(trim(env('ADMIN_EMAIL')))] ]):response()->json(['ok'=>false,'user'=>null],401);});
Route::post('/auth/logout',function(Request $r){if($t=$r->cookie('zuri_session'))DB::table('sessions')->where('token_hash',hash('sha256',$t))->delete();return response()->json(['ok'=>true])->withoutCookie('zuri_session');});
Route::post('/admin/setup',function(Request $r)use($clean){
 if(!filled(env('ADMIN_EMAIL'))||!filled(env('ADMIN_SETUP_TOKEN')))return response()->json(['ok'=>false,'error'=>'Administrator setup is not configured.'],503);
 if(!hash_equals((string)env('ADMIN_SETUP_TOKEN'),$clean($r->input('setup_token'),256)))return response()->json(['ok'=>false,'error'=>'Invalid setup key.'],403);
 $e=strtolower(trim(env('ADMIN_EMAIL')));if(DB::table('users')->whereRaw('LOWER(email)=?',[$e])->exists())return response()->json(['ok'=>false,'error'=>'Administrator account already exists. Sign in instead.'],409);
 $n=$clean($r->input('name'),120);$p=(string)$r->input('password','');if(mb_strlen($n)<2||strlen($p)<12||strlen($p)>200)return response()->json(['ok'=>false,'error'=>'Enter your name and a password of at least 12 characters.'],400);
 $id=(string)Str::uuid();$t=bin2hex(random_bytes(32));DB::table('users')->insert(['id'=>$id,'name'=>$n,'email'=>$e,'password_hash'=>Hash::make($p),'password_salt'=>'','created_at'=>now()]);DB::table('sessions')->insert(['token_hash'=>hash('sha256',$t),'user_id'=>$id,'expires_at'=>now()->addDays(7),'created_at'=>now()]);
 return response()->json(['ok'=>true,'user'=>['id'=>$id,'name'=>$n,'email'=>$e,'is_admin'=>true]],201)->cookie('zuri_session',$t,10080,'/',null,true,true,false,'lax');
});
Route::get('/admin/enquiries',function(Request $r)use($admin){if(!$admin($r))return response()->json(['ok'=>false,'error'=>'Administrator sign-in required.'],401);return response()->json(['ok'=>true,'enquiries'=>DB::table('enquiries')->select('id','form_type','name','email','phone','company','service','details','source_page','status','created_at')->orderByDesc('created_at')->limit(250)->get()]);});
Route::patch('/admin/enquiries',function(Request $r)use($admin){if(!$admin($r))return response()->json(['ok'=>false,'error'=>'Administrator sign-in required.'],401);$id=$r->input('id');$s=$r->input('status');if(!is_string($id)||!in_array($s,['new','in_progress','completed','archived'],true))return response()->json(['ok'=>false,'error'=>'Invalid enquiry update.'],400);$n=DB::table('enquiries')->where('id',$id)->update(['status'=>$s]);return $n?response()->json(['ok'=>true]):response()->json(['ok'=>false,'error'=>'Enquiry not found.'],404);});
