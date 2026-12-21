<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Support\Facades\Auth;
use Laravel\Socialite\Facades\Socialite;

class GoogleAuthController extends Controller
{
    public function redirect() { return Socialite::driver('google')->redirect(); }

    public function callback()
    {
        $google = Socialite::driver('google')->user();
        $user = User::updateOrCreate(
            ['email'=>$google->getEmail()],
            ['name'=>$google->getName() ?: $google->getNickname() ?: 'Zuri customer',
             'google_id'=>$google->getId(), 'avatar'=>$google->getAvatar(), 'email_verified_at'=>now()]
        );
        Auth::login($user, true);
        request()->session()->regenerate();
        return redirect()->intended('/');
    }
}
