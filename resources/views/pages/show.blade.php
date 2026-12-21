@extends('layouts.app')
@section('title',$page->meta_title ?: $page->title)
@section('description',$page->meta_description)
@section('content')
@if(!empty($page->content['html']))
{!! $page->content['html'] !!}
@else
<h1>{{ $page->title }}</h1>
@foreach(($page->content['sections'] ?? []) as $section)
<section><h2>{{ $section['heading'] ?? '' }}</h2><p>{{ $section['body'] ?? '' }}</p></section>
@endforeach
@endif
@endsection
