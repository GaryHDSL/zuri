<?php

use Illuminate\Support\Facades\Artisan;

Artisan::command('zuri:status', function () {
    $this->info('Zuri Laravel application is ready.');
})->purpose('Display Zuri application status');
