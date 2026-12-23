<?php

namespace App\Http\Middleware;

use App\Services\AccountSessions;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = app(AccountSessions::class)->userFromRequest($request);
        if (! $user) {
            return response()->json(['ok' => false, 'error' => 'Sign in is required.'], 401);
        }

        $request->attributes->set('auth_user', $user);

        return $next($request);
    }
}
