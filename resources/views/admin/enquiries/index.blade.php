@extends('layouts.app')
@section('title','Customer enquiries')
@section('content')
<h1>Customer enquiries</h1>
<p><a href="{{ route('admin.pages.index') }}">Manage website pages</a></p>
@if($enquiries->isEmpty())<p>No enquiries have been received yet.</p>@endif
@foreach($enquiries as $enquiry)
<article style="background:#fff;padding:18px;margin:16px 0;border-radius:8px">
<h2>{{ $enquiry->subject }}</h2>
<p><strong>{{ $enquiry->name }}</strong> · <a href="mailto:{{ $enquiry->email }}">{{ $enquiry->email }}</a> · {{ $enquiry->phone }}</p>
<p>{{ $enquiry->message }}</p>
<form method="post" action="{{ route('admin.enquiries.update',$enquiry) }}">@csrf @method('PATCH')
<label>Status<select name="status">
@foreach(['new'=>'New','processing'=>'Processing','closed'=>'Closed'] as $value=>$label)
<option value="{{ $value }}" @selected($enquiry->status===$value)>{{ $label }}</option>
@endforeach
</select></label><button class="button">Update status</button></form>
<small>Received {{ $enquiry->created_at->format('d M Y H:i') }}</small>
</article>
@endforeach
{{ $enquiries->links() }}
@endsection
