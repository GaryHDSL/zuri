<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\EnquiryController;
use App\Http\Controllers\GoogleAuthController;
use App\Models\SitePage;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => view('site.home'))->name('home');
Route::view('/about', 'site.about')->name('site.about');
Route::view('/service', 'site.service')->name('site.service');
Route::view('/contact', 'site.contact')->name('site.contact');

Route::get('/pages/{slug}', function (string $slug) {
    $page = SitePage::where('slug',$slug)->where('is_published',true)->firstOrFail();
    return view('pages.show', compact('page'));
})->name('pages.show');

Route::view('/login','auth.login')->middleware('guest')->name('login');
Route::view('/register','auth.register')->middleware('guest')->name('register');
Route::post('/login',[AuthController::class,'login'])->middleware('guest')->name('login.store');
Route::post('/register',[AuthController::class,'register'])->middleware('guest')->name('register.store');
Route::post('/logout',[AuthController::class,'logout'])->middleware('auth')->name('logout');

Route::get('/auth/google',[GoogleAuthController::class,'redirect'])->middleware('guest')->name('google.redirect');
Route::get('/auth/google/callback',[GoogleAuthController::class,'callback'])->middleware('guest')->name('google.callback');

Route::post('/enquiries',[EnquiryController::class,'store'])->middleware('throttle:5,1')->name('enquiries.store');

Route::middleware(['auth'])->prefix('admin')->name('admin.')->group(function () {
    Route::get('/pages', function () {
        abort_unless(auth()->user()->isAdmin(),403);
        return view('admin.pages.index',['pages'=>SitePage::orderBy('title')->get()]);
    })->name('pages.index');
    Route::put('/pages/{page}', function (\Illuminate\Http\Request $request, SitePage $page) {
        abort_unless(auth()->user()->isAdmin(),403);
        $data=$request->validate(['title'=>['required','string','max:180'],'content'=>['nullable','array'],'meta_title'=>['nullable','string','max:180'],'meta_description'=>['nullable','string','max:320'],'is_published'=>['sometimes','boolean']]);
        $page->update($data);
        return back()->with('success','Page updated.');
    })->name('pages.update');
});
