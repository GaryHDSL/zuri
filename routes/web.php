<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\EnquiryController;
use App\Http\Controllers\GoogleAuthController;
use App\Http\Controllers\PasswordResetController;
use App\Models\SitePage;
use App\Models\User;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    $page = SitePage::where('slug', 'home')->where('is_published', true)->first();
    return $page ? view('pages.home', compact('page')) : view('site.home');
})->name('home');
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

Route::get('/forgot-password',[PasswordResetController::class,'requestForm'])->middleware('guest')->name('password.request');
Route::post('/forgot-password',[PasswordResetController::class,'sendLink'])->middleware(['guest','throttle:5,1'])->name('password.email');
Route::get('/reset-password/{token}',[PasswordResetController::class,'resetForm'])->middleware('guest')->name('password.reset');
Route::post('/reset-password',[PasswordResetController::class,'reset'])->middleware('guest')->name('password.update');



Route::get('/auth/google',[GoogleAuthController::class,'redirect'])->middleware('guest')->name('google.redirect');
Route::get('/auth/google/callback',[GoogleAuthController::class,'callback'])->middleware('guest')->name('google.callback');

Route::post('/enquiries',[EnquiryController::class,'store'])->middleware('throttle:5,1')->name('enquiries.store');
Route::post('/api/enquiries',[EnquiryController::class,'store'])->middleware('throttle:5,1')->name('api.enquiries.store');


Route::get('/admin/setup', function (\Illuminate\Http\Request $request) {
    $token = (string) $request->query('token', '');
    $secret = (string) env('ZURI_ADMIN_SETUP_TOKEN', '');
    abort_if($secret === '' || !hash_equals($secret, $token), 404);
    abort_if(User::whereIn('role', ['owner','admin'])->exists(), 404);
    return view('admin.setup', ['token' => $token]);
})->middleware('throttle:10,1')->name('admin.setup');

Route::post('/admin/setup', function (\Illuminate\Http\Request $request) {
    $secret = (string) env('ZURI_ADMIN_SETUP_TOKEN', '');
    $data = $request->validate([
        'token' => ['required','string'],
        'name' => ['required','string','max:120'],
        'email' => ['required','email','max:190','unique:zuri_users,email'],
        'password' => ['required','confirmed','string','min:12'],
    ]);
    abort_if($secret === '' || !hash_equals($secret, $data['token']), 404);
    abort_if(User::whereIn('role', ['owner','admin'])->exists(), 404);
    $user = User::create(['name'=>$data['name'],'email'=>$data['email'],'password'=>$data['password'],'role'=>'owner']);
    \Illuminate\Support\Facades\Auth::login($user);
    $request->session()->regenerate();
    return redirect('/admin/pages');
})->middleware('throttle:5,1')->name('admin.setup.store');

Route::redirect('/admin', '/admin/pages')->middleware('auth');

Route::middleware(['auth'])->prefix('admin')->name('admin.')->group(function () {
    Route::get('/pages', function () {
        abort_unless(auth()->user()->isAdmin(),403);
        return view('admin.pages.index',['pages'=>SitePage::orderBy('title')->get()]);
    })->name('pages.index');
    Route::put('/pages/{page}', function (\Illuminate\Http\Request $request, SitePage $page) {
        abort_unless(auth()->user()->isAdmin(),403);
        $data=$request->validate(['title'=>['required','string','max:180'],'content_json'=>['nullable','string','max:500000'],'meta_title'=>['nullable','string','max:180'],'meta_description'=>['nullable','string','max:320'],'is_published'=>['sometimes','boolean']]);
        if (array_key_exists('content_json', $data)) {
            try { $data['content'] = $data['content_json'] === null || $data['content_json'] === '' ? [] : json_decode($data['content_json'], true, 512, JSON_THROW_ON_ERROR); }
            catch (\JsonException $e) { return back()->withErrors(['content_json' => 'Page content must be valid JSON.'])->withInput(); }
            unset($data['content_json']);
        }
        $data['is_published'] = $request->boolean('is_published');
        $page->update($data);
        return back()->with('success','Page updated.');
    })->name('pages.update');
});


// Legacy public URLs now resolve to Laravel Blade views; published CMS pages remain database-backed.
Route::get('/{slug}.html', function (string $slug) {
    return $slug === 'index' ? redirect('/', 301) : redirect()->route('site.legacy', ['slug' => $slug], 301);
})->where('slug', '[a-z0-9-]+');

Route::get('/{slug}', function (string $slug) {
    abort_unless(preg_match('/^[a-z0-9-]+$/', $slug), 404);
    if (view()->exists('site.'.$slug)) {
        return view('site.'.$slug);
    }
    $page = SitePage::where('slug', $slug)->where('is_published', true)->firstOrFail();
    return view('pages.show', compact('page'));
})->where('slug', '[a-z0-9-]+')->name('site.legacy');
