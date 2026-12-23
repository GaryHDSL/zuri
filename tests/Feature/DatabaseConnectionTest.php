<?php

namespace Tests\Feature;

use App\Support\PostgresDatabaseUrl;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\TestCase;

class DatabaseConnectionTest extends TestCase
{
    public function test_database_url_keeps_required_tls_and_removes_unsupported_system_root_cert(): void
    {
        $url = PostgresDatabaseUrl::normalize(
            'postgresql://user:encoded%40password@db.example:5432/nova8i?sslmode=disable&sslrootcert=system&application_name=zuri'
        );
        $parts = parse_url($url);
        parse_str($parts['query'], $query);

        $this->assertSame('require', $query['sslmode']);
        $this->assertArrayNotHasKey('sslrootcert', $query);
        $this->assertSame('zuri', $query['application_name']);
        $this->assertSame('nova8i', ltrim($parts['path'], '/'));
        $this->assertSame('encoded%40password', $parts['pass']);
    }

    public function test_database_url_must_be_postgresql(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        PostgresDatabaseUrl::normalize('sqlite:///database.sqlite');
    }

    public function test_database_check_command_reports_success_without_connection_details(): void
    {
        DB::shouldReceive('selectOne')->once()->with('select 1 as connection_ok')->andReturn((object) ['connection_ok' => 1]);

        $this->artisan('db:check')
            ->expectsOutput('Database connection successful.')
            ->assertExitCode(0);
    }

    public function test_database_check_command_hides_driver_exception_details(): void
    {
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
