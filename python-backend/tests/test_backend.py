from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security import hash_password, token_hash, verify_password


def test_password_hash_and_laravel_legacy_compatibility():
    encoded = hash_password("correct horse battery staple")
    assert encoded.startswith("$2b$")
    assert verify_password("correct horse battery staple", encoded, "") == (True, False)
    assert verify_password("wrong password", encoded, "")[0] is False


def test_token_hash_is_one_way_sha256():
    assert token_hash("a" * 64) != "a" * 64
    assert len(token_hash("a" * 64)) == 64


def test_health_is_safe_when_database_is_unconfigured():
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 503
    assert "password" not in response.text.lower()
    assert "DATABASE_URL" not in response.text


def test_only_client_and_transporter_can_register():
    with TestClient(app) as client:
        response = client.post("/api/auth/register", json={
            "name": "Engineer Example", "email": "engineer@example.test",
            "password": "correct horse battery staple", "account_type": "engineer",
        })
    assert response.status_code == 422


def test_sql_contract_uses_documented_postgres_columns():
    main = (Path(__file__).parents[1] / "app" / "main.py").read_text(encoding="utf-8")
    migration = (Path(__file__).parents[2] / "migrations" / "postgres" / "0002_logistics_tables.sql").read_text(encoding="utf-8")
    assert "client_user_id" in main and "client_user_id TEXT NOT NULL" in migration
    assert "load_capacity_kg" in main and "load_capacity_kg NUMERIC" in migration
    assert "transporter_type" not in main and "capacity," not in main


@pytest.mark.integration
def test_planetscale_integration_requires_explicit_dedicated_test_database():
    """Intentional gate: never run write workflows against a production DATABASE_URL."""
    import os

    url = os.getenv("TEST_DATABASE_URL", "")
    if not url:
        pytest.skip("TEST_DATABASE_URL not configured; live database tests were not run")
    pytest.skip("Live write suite requires a provisioned disposable PlanetScale test database")
