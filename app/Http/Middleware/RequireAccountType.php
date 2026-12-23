<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireAccountType
{
    public function handle(Request $request, Closure $next, string ...$types): Response
    {
        $user = $request->attributes->get('auth_user');
        if (! $user) {
            return response()->json(['ok' => false, 'error' => 'Sign in is required.'], 401);
        }
        if (! in_array($user->account_type, $types, true)) {
            return response()->json(['ok' => false, 'error' => 'This account cannot access that resource.'], 403);
        }

        return $next($request);
    }
}
