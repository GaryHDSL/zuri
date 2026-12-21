@extends('layouts.app')
@section('title','Reset your password')
@section('content')
<h1>Forgot your password?</h1><p>Enter your account email and we will send a secure reset link.</p>
@if(session('success'))<p>{{ session('success') }}</p>@endif
<form method="post" action="{{ route('password.email') }}">@csrf
<label>Email<input type="email" name="email" value="{{ old('email') }}" required autocomplete="email"></label>
@error('email')<p class="error">{{ $message }}</p>@enderror
<button class="button">Send reset link</button></form>
@endsection
