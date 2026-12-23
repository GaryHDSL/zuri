<?php

namespace App\Support;

use InvalidArgumentException;

final class PostgresDatabaseUrl
{
    /**
     * Normalize a PostgreSQL URL for the libpq version shipped in the app image.
     * PostgreSQL/libpq releases that do not support sslrootcert=system interpret
     * "system" as a literal CA file path. TLS remains required for every URL.
     */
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

        if (strtolower((string) ($query['sslrootcert'] ?? '')) === 'system') {
            unset($query['sslrootcert']);
        }

        // URL query parameters take precedence over Laravel's connection config.
        // Replace any supplied value so DATABASE_URL cannot turn TLS off.
        $query['sslmode'] = 'require';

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
