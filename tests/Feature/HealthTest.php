<?php
namespace Tests\\Feature;
use Tests\\TestCase;
class HealthTest extends TestCase
{
 public function test_application_health_endpoint_is_available(): void
 {
  $this->get('/up')->assertOk()->assertJson(['ok'=>true,'service'=>'zuri-laravel']);
 }
}
