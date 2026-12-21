@extends('layouts.app')
@section('title', $page?->meta_title ?? 'Zuri Logistics Group | Container & Mining Logistics')
@section('description', $page?->meta_description ?? 'Container logistics, mining logistics and logistics control tower services.')
@section('content')
<h1>{{ $page?->title ?? 'Logistics that keeps your business moving' }}</h1>
@if($page && is_array($page->content))
    @foreach(($page->content['sections'] ?? []) as $section)
        <section><h2>{{ $section['heading'] ?? '' }}</h2><p>{{ $section['body'] ?? '' }}</p></section>
    @endforeach
@else
    <p>Container logistics, mining logistics, fleet coordination and truck repair support.</p>
@endif
<a class="button" href="#enquiry">Request a quote</a>
<section id="enquiry"><h2>Send an enquiry</h2>
<form method="post" action="{{ route('enquiries.store') }}">@csrf
<label>Name<input name="name" value="{{ old('name') }}" required maxlength="120"></label>@error('name')<p class="error">{{ $message }}</p>@enderror
<label>Email<input type="email" name="email" value="{{ old('email') }}" required></label>@error('email')<p class="error">{{ $message }}</p>@enderror
<label>Phone<input name="phone" value="{{ old('phone') }}"></label>
<label>Subject<input name="subject" required maxlength="160"></label>
<label>Message<textarea name="message" required minlength="10" maxlength="10000">{{ old('message') }}</textarea></label>
<button class="button">Submit enquiry</button></form></section>
@endsection
