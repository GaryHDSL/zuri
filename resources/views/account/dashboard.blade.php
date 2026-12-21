@extends('layouts.app')
@section('title','Your Zuri dashboard')
@section('content')
<h1>Your dashboard</h1>
<p>Welcome, {{ auth()->user()->name }}.</p>
<h2>Your enquiries</h2>
@if($enquiries->isEmpty())<p>You have not submitted any enquiries using this email address yet.</p>
@else
<table><thead><tr><th>Date</th><th>Service</th><th>Status</th></tr></thead><tbody>
@foreach($enquiries as $enquiry)<tr><td>{{ $enquiry->created_at->format('d M Y') }}</td><td>{{ $enquiry->subject }}</td><td>{{ ucfirst($enquiry->status) }}</td></tr>@endforeach
</tbody></table>
@endif
<p><a href="/account">Manage account</a></p>
@endsection
