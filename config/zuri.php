<?php

return [
    'admin_email' => env('ADMIN_EMAIL'),
    'admin_setup_token' => env('ADMIN_SETUP_TOKEN'),
    'resend_api_key' => env('RESEND_API_KEY'),
    'mail_from_address' => env('MAIL_FROM_ADDRESS', 'reset@zurilogisticsgroup.co.za'),
    'mail_from_name' => env('MAIL_FROM_NAME', 'Zuri Logistics Group'),
    'account_session_minutes' => (int) env('ACCOUNT_SESSION_MINUTES', 10080),
    'password_reset_minutes' => (int) env('PASSWORD_RESET_MINUTES', 30),
];
