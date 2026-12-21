<?php
use Illuminate\\Support\\Facades\\Route;
Route::get('/', fn () => response()->file(public_path('site-home.html')));
Route::get('/index.html', fn () => response()->file(public_path('site-home.html')));
Route::get('/up', fn () => response()->json(['ok'=>true,'service'=>'zuri-laravel']));
