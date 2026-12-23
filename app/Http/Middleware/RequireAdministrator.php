<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireAdministrator
{
    public function handle(Request $request, Closure $next, ?string $permission = null): Response
    {
        $user = $request->attributes->get('auth_user');
        $admin = $user?->admin;
        if (! $user?->isAdministrator() || ($permission && ! $admin?->hasPermission($permission))) {
            return response()->json(['ok' => false, 'error' => 'Administrator access is required.'], 403);
        }

        return $next($request);
    }
}
