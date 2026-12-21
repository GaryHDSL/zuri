@extends('layouts.app')
@section('title','Create account | Zuri Logistics Group')
@section('content')
<h1>Create an account</h1>
<form method="post" action="{{ route('register.store') }}">@csrf
<label>Name<input name="name" value="{{ old('name') }}" required maxlength="120"></label>@error('name')<p class="error">{{ $message }}</p>@enderror
<label>Email<input type="email" name="email" value="{{ old('email') }}" required></label>@error('email')<p class="error">{{ $message }}</p>@enderror
<label>Password<input type="password" name="password" required minlength="10" autocomplete="new-password"></label>@error('password')<p class="error">{{ $message }}</p>@enderror
<label>Confirm password<input type="password" name="password_confirmation" required></label>
<button class="button">Create account</button></form><p><a href="{{ route('google.redirect') }}">Register with Google</a></p>
@endsection
