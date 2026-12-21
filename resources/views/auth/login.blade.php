@extends('layouts.app')
@section('title','Sign in | Zuri Logistics Group')
@section('content')
<h1>Sign in</h1>
<form method="post" action="{{ route('login.store') }}">@csrf
<label>Email<input type="email" name="email" value="{{ old('email') }}" required autocomplete="email"></label>@error('email')<p class="error">{{ $message }}</p>@enderror
<label>Password<input type="password" name="password" required autocomplete="current-password"></label>
<label><input type="checkbox" name="remember" value="1"> Remember me</label>
<button class="button">Sign in</button></form>
<p><a href="{{ route('password.request') }}">Forgot your password?</a></p><p><a href="{{ route('google.redirect') }}">Continue with Google</a></p><p>New here? <a href="{{ route('register') }}">Create an account</a></p>
@endsection
