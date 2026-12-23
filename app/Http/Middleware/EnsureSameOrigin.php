<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureSameOrigin
{
    public function handle(Request $request, Closure $next): Response
    {
        $origin = $request->header('Origin');
        if ($origin !== null && ! hash_equals($request->getSchemeAndHttpHost(), rtrim($origin, '/'))) {
            return response()->json(['ok' => false, 'error' => 'Invalid request origin.'], 403);
        }

        if ($request->header('Sec-Fetch-Site') === 'cross-site') {
            return response()->json(['ok' => false, 'error' => 'Cross-site requests are not allowed.'], 403);
        }

        return $next($request);
    }
}
