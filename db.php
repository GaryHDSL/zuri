<?php
/**
 * Legacy PHP database connector.
 * Never commit database credentials. Configure these values in the hosting
 * environment if the legacy PHP pages still need this MySQL connection.
 */
$host = getenv("ZURI_MYSQL_HOST") ?: "";
$user = getenv("ZURI_MYSQL_USER") ?: "";
$pass = getenv("ZURI_MYSQL_PASSWORD") ?: "";
$db   = getenv("ZURI_MYSQL_DATABASE") ?: "";

if ($host === "" || $user === "" || $db === "") {
    http_response_code(503);
    exit("Legacy database is not configured.");
}

mysqli_report(MYSQLI_REPORT_OFF);
$conn = @new mysqli($host, $user, $pass, $db);
if ($conn->connect_error) {
    http_response_code(503);
    exit("Database connection unavailable.");
}
$conn->set_charset("utf8mb4");
