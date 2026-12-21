<?php

return [
    'zuri' => [\n        'admin_setup_token' => env('ZURI_ADMIN_SETUP_TOKEN'),\n    ],\n    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
    ],
];
