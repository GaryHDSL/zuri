@extends('layouts.app')
@section('title','Website content management')
@section('content')
<h1>Website content</h1>
@foreach($pages as $page)
<form method="post" action="{{ route('admin.pages.update',$page) }}">@csrf @method('PUT')
<h2>{{ $page->slug }}</h2><label>Title<input name="title" value="{{ $page->title }}" required></label>
<label>Meta title<input name="meta_title" value="{{ $page->meta_title }}"></label>
<label>Meta description<input name="meta_description" value="{{ $page->meta_description }}"></label>
<label><input type="checkbox" name="is_published" value="1" @checked($page->is_published)> Published</label>
<button class="button">Save page</button></form><hr>
@endforeach
@endsection
