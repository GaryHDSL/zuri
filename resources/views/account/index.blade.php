@extends('layouts.app')
@section('title','Your Zuri account')
@section('content')
<h1>Your account</h1>
<p>Signed in as {{ auth()->user()->email }}</p>
<form method="post" action="/account">@csrf
<label>Your name<input name="name" value="{{ old('name',auth()->user()->name) }}" required maxlength="120"></label>
@error('name')<p class="error">{{ $message }}</p>@enderror
<button class="button">Update account</button></form>
<p><a href="/dashboard">View your enquiries</a></p>
<form method="post" action="{{ route('logout') }}">@csrf<button class="button">Sign out</button></form>
@endsection
