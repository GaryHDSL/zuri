<?php
declare(strict_types=1);
/**
 * PHP page controller: serves the existing Zuri page templates through PHP
 * without changing their design, URLs, SEO metadata, or static assets.
 */
$requested = (string)($_GET['file'] ?? 'index.html');
if (!preg_match('~^[a-zA-Z0-9_/-]+\.html$~', $requested) || str_contains($requested, '..')) {
    http_response_code(404);
    exit('Page not found.');
}
$root = realpath(dirname(__DIR__));
$file = realpath($root . DIRECTORY_SEPARATOR . $requested);
if ($file === false || !str_starts_with($file, $root . DIRECTORY_SEPARATOR) || !is_file($file)) {
    http_response_code(404);
    exit('Page not found.');
}
header('Content-Type: text/html; charset=utf-8');
require $file;
