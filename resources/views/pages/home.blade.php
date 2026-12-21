@extends('layouts.app')
@section('title', $page?->meta_title ?? 'Zuri Logistics Group | Container & Mining Logistics')
@section('description', $page?->meta_description ?? 'Container logistics, mining logistics and logistics control tower services.')
@section('content')
@if(!empty($page?->content['html']))
{!! $page->content['html'] !!}
@elseif($page)
<h1>{{ $page->title }}</h1>
@foreach(($page->content['sections'] ?? []) as $section)
<section><h2>{{ $section['heading'] ?? '' }}</h2><p>{{ $section['body'] ?? '' }}</p></section>
@endforeach
@else
<h1>Logistics that keeps your business moving</h1><p>Container logistics, mining logistics, fleet coordination and truck repair support.</p>
@endif
@endsection
