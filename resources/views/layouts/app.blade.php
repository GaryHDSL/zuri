<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>@yield('title', config('app.name'))</title>
<meta name="description" content="@yield('description','Container logistics, mining logistics and logistics control tower services.')">
<meta name="csrf-token" content="{{ csrf_token() }}">
<style>body{margin:0;font-family:Inter,Arial,sans-serif;color:#102b45;background:#f6f8fb}header,footer{background:#061d34;color:white;padding:18px 5%}header a,footer a{color:inherit;margin-right:18px;text-decoration:none}main{max-width:1100px;margin:40px auto;padding:0 20px}.button{display:inline-block;background:#ffbd19;color:#061d34;padding:12px 18px;border:0;border-radius:6px;font-weight:700;cursor:pointer}input,textarea{display:block;width:100%;box-sizing:border-box;padding:12px;margin:8px 0 16px;border:1px solid #ccd5df;border-radius:5px} .error{color:#b42318}</style>
@stack('head')
</head>
<body>
<header><strong>ZURI LOGISTICS GROUP</strong><nav><a href="/">Home</a><a href="/pages/container-logistics">Container Logistics</a><a href="/pages/mining-logistics">Mining Logistics</a><a href="/pages/truck-repairs">Truck Repairs</a><a href="/login">Login</a></nav></header>
<main>@if(session('success'))<p role="status">{{ session('success') }}</p>@endif @yield('content')</main>
<footer>Container Logistics | Mining Logistics | Logistics Control Tower · <a href="mailto:sales@zurilogisticsgroup.co.za">sales@zurilogisticsgroup.co.za</a></footer>
</body></html>
