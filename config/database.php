<?php

use Illuminate\Support\Str;

return [
    'default' => env('DB_CONNECTION', 'pgsql'),
    'connections' => [
        'sqlite' => ['driver'=>'sqlite','url'=>env('DB_URL', env('DATABASE_URL')),'database'=>env('DB_DATABASE',database_path('database.sqlite')),'prefix'=>'','foreign_key_constraints'=>env('DB_FOREIGN_KEYS',true),'busy_timeout'=>null,'journal_mode'=>null,'synchronous'=>null,'transaction_mode'=>'DEFERRED'],
        'pgsql' => [
            'driver'=>'pgsql',
            'url'=>env('DB_URL'),
            'host'=>env('DB_HOST','127.0.0.1'),
            'port'=>env('DB_PORT','5432'),
            'database'=>env('DB_DATABASE','nova8i'),
            'username'=>env('DB_USERNAME'),
            'password'=>env('DB_PASSWORD'),
            'charset'=>'utf8',
            'prefix'=>'',
            'prefix_indexes'=>true,
            'search_path'=>'public',
            'sslmode'=>env('DB_SSLMODE','require'),
        ],
    ],
    'migrations' => ['table'=>'zuri_migrations','update_date_on_publish'=>true],
    'redis' => ['client'=>env('REDIS_CLIENT','phpredis'),'options'=>['cluster'=>env('REDIS_CLUSTER','redis'),'prefix'=>env('REDIS_PREFIX',Str::slug(env('APP_NAME','laravel'),'_').'_database_')]],
];
