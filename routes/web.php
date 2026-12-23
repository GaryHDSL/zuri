<?php
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\GoogleAuthController;

Route::get('/auth/google/redirect', [GoogleAuthController::class, 'redirect'])->middleware('throttle:10,1');
Route::get('/auth/google/callback', [GoogleAuthController::class, 'callback'])->middleware('throttle:20,1');

Route::get('/', fn () => response()->file(public_path('site-home.html')));
Route::get('/index.html', fn () => response()->file(public_path('site-home.html')));
Route::get('/account', fn () => response()->file(public_path('account.html')));
Route::get('/account/', fn () => response()->file(public_path('account.html')));
Route::get('/up', fn () => response()->json(['ok'=>true,'service'=>'zuri-laravel']));
