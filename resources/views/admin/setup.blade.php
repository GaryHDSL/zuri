<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zuri owner setup</title><style>body{font:16px Arial;background:#f4f7fa;margin:0;padding:40px 16px;color:#123}main{max-width:520px;margin:auto;background:white;padding:28px;border-radius:12px;box-shadow:0 8px 32px #1232}label{display:block;margin:14px 0}input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #ccd5df;border-radius:6px}button{padding:12px 20px;background:#ffbd19;border:0;border-radius:6px;font-weight:bold} .error{color:#b42318}</style></head><body><main><h1>Set up Zuri owner account</h1><p>This one-time setup creates the first Zuri administrator.</p>
@if($errors->any())<p class="error">{{ $errors->first() }}</p>@endif
<form method="post" action="/admin/setup">@csrf
<input type="hidden" name="token" value="{{ $token }}">
<label>Owner name<input name="name" required maxlength="120" autocomplete="name"></label>
<label>Owner email<input type="email" name="email" required maxlength="190" autocomplete="email"></label>
<label>Password<input type="password" name="password" required minlength="12" autocomplete="new-password"></label>
<label>Confirm password<input type="password" name="password_confirmation" required minlength="12" autocomplete="new-password"></label>
<button type="submit">Create owner account</button></form></main></body></html>