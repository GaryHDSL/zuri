<?php

namespace App\Support;

use InvalidArgumentException;

final class PostgresDatabaseUrl
{
    /** Use the system CA bundle shipped in the application image and verify the server hostname. */
    public static function normalize(?string $url): ?string
    {
        if ($url === null || trim($url) === '') {
            return null;
        }

        $parts = parse_url(trim($url));
        $schemes = ['postgres', 'postgresql', 'pgsql'];

        if (! is_array($parts) || ! in_array(strtolower($parts['scheme'] ?? ''), $schemes, true)) {
            throw new InvalidArgumentException('DATABASE_URL must be a valid PostgreSQL URL.');
        }

        $query = [];
        parse_str($parts['query'] ?? '', $query);

        // URL query parameters take precedence over Laravel's connection config.
        // Replace supplied values so DATABASE_URL cannot disable TLS or server verification.
        $query['sslmode'] = 'verify-full';
        $query['sslrootcert'] = '/etc/ssl/certs/ca-certificates.crt';

        $host = $parts['host'] ?? '';
        if (str_contains($host, ':') && ! str_starts_with($host, '[')) {
            $host = '['.$host.']';
        }

        $authority = '';
        if (isset($parts['user'])) {
            $authority = rawurlencode(rawurldecode($parts['user']));
            if (isset($parts['pass'])) {
                $authority .= ':'.rawurlencode(rawurldecode($parts['pass']));
            }
            $authority .= '@';
        }

        $normalized = strtolower($parts['scheme']).'://'.$authority.$host;
        if (isset($parts['port'])) {
            $normalized .= ':'.$parts['port'];
        }
        $normalized .= $parts['path'] ?? '';

        return $normalized.'?'.http_build_query($query, '', '&', PHP_QUERY_RFC3986);
    }
}
