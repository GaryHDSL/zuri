<?php

namespace Tests\Feature;

use App\Support\PostgresDatabaseUrl;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\TestCase;

class DatabaseConnectionTest extends TestCase
{
    public function test_database_url_requires_verified_tls_and_uses_system_ca_bundle(): void
    {
        $url = PostgresDatabaseUrl::normalize(
            'postgresql://user:encoded%40password@db.example:5432/postgres?sslmode=disable&sslrootcert=system&application_name=zuri'
        );
        $parts = parse_url($url);
        parse_str($parts['query'], $query);

        $this->assertSame('verify-full', $query['sslmode']);
        $this->assertSame('/etc/ssl/certs/ca-certificates.crt', $query['sslrootcert']);
        $this->assertSame('zuri', $query['application_name']);
        $this->assertSame('postgres', ltrim($parts['path'], '/'));
        $this->assertSame('encoded%40password', $parts['pass']);
    }

    public function test_database_url_must_be_postgresql(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        PostgresDatabaseUrl::normalize('sqlite:///database.sqlite');
    }

    public function test_database_check_command_reports_success_without_connection_details(): void
    {
        DB::shouldReceive('connection')->once()->andReturn(new class {
            public function getDriverName(): string { return 'pgsql'; }
        });
        DB::shouldReceive('selectOne')->once()->with('SELECT current_database() AS database_name')
            ->andReturn((object) ['database_name' => 'postgres']);

        $this->artisan('db:check')
            ->expectsOutput('PlanetScale PostgreSQL nova8i connection successful; TLS is active.')
            ->assertExitCode(0);
    }

    public function test_database_check_command_hides_driver_exception_details(): void
    {
        DB::shouldReceive('connection')->once()->andReturn(new class {
            public function getDriverName(): string { return 'pgsql'; }
        });
        DB::shouldReceive('selectOne')->once()->andThrow(new RuntimeException('private-password-and-url'));

        $this->assertSame(1, Artisan::call('db:check'));
        $output = Artisan::output();

        $this->assertStringContainsString('Database connection failed.', $output);
        $this->assertStringNotContainsString('private-password-and-url', $output);
    }

    public function test_production_docker_image_installs_and_checks_pdo_pgsql(): void
    {
        $dockerfile = file_get_contents(base_path('Dockerfile'));

        $this->assertStringContainsString('docker-php-ext-install pdo_pgsql', $dockerfile);
        $this->assertStringContainsString("php -m | grep -q '^pdo_pgsql$'", $dockerfile);
    }
}
