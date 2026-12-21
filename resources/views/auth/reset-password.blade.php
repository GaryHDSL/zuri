@extends('layouts.app')
@section('title','Choose a new password')
@section('content')
<h1>Choose a new password</h1>
<form method="post" action="{{ route('password.update') }}">@csrf
<input type="hidden" name="token" value="{{ $token }}">
<label>Email<input type="email" name="email" value="{{ old('email',$email) }}" required autocomplete="email"></label>
<label>New password<input type="password" name="password" required minlength="10" autocomplete="new-password"></label>
<label>Confirm password<input type="password" name="password_confirmation" required minlength="10" autocomplete="new-password"></label>
@error('email')<p class="error">{{ $message }}</p>@enderror
<button class="button">Update password</button></form>
@endsection
