@extends('layouts.app')
@section('title','Website content management')
@section('content')
<h1>Website content</h1>
<p><a href="{{ route('admin.enquiries.index') }}">Open customer enquiries</a></p>
<p>Edit the title, search metadata and structured page content stored in Zuri's PostgreSQL database.</p>
@if($errors->any())<p class="error">{{ $errors->first() }}</p>@endif
@foreach($pages as $page)
<form method="post" action="{{ route('admin.pages.update',$page) }}">@csrf @method('PUT')
<h2>{{ $page->slug }}</h2>
<label>Page title<input name="title" value="{{ $page->title }}" required maxlength="180"></label>
<label>Meta title<input name="meta_title" value="{{ $page->meta_title }}" maxlength="180"></label>
<label>Meta description<textarea name="meta_description" rows="2" maxlength="320">{{ $page->meta_description }}</textarea></label>
<label>Page content (JSON)<textarea name="content_json" rows="14" spellcheck="false">{{ json_encode($page->content ?? [], JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES) }}</textarea></label>
<label><input type="checkbox" name="is_published" value="1" @checked($page->is_published)> Published</label>
<button class="button">Save page</button></form><hr>
@endforeach
@endsection
