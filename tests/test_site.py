from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import app


def test_home_page_is_served():
    response = app.test_client().get("/")
    assert response.status_code == 200
    assert b"Zuri" in response.data


def test_account_and_dashboard_pages_are_served():
    client = app.test_client()
    assert client.get("/account.html").status_code == 200
    assert client.get("/dashboard.html").status_code == 200


def test_unknown_route_is_not_found():
    response = app.test_client().get("/not-a-real-page")
    assert response.status_code == 404


def test_database_url_is_supported(monkeypatch):
    from app import database_connection_kwargs

    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql://user:pass@example.test:6432/zuri?sslmode=verify-full&sslrootcert=system",
    )
    monkeypatch.delenv("DB_HOST", raising=False)
    options = database_connection_kwargs()
    assert options["host"] == "example.test"
    assert options["port"] == "6432"
    assert options["dbname"] == "zuri"
    assert options["sslmode"] == "verify-full"
    assert options["sslrootcert"] == "system"
    assert options["connect_timeout"] == "10"


def test_database_url_defaults_to_tls(monkeypatch):
    from app import database_connection_kwargs

    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@example.test:5432/zuri")
    options = database_connection_kwargs()
    assert options["sslmode"] == "require"


def test_database_settings_fallback(monkeypatch):
    from app import database_connection_kwargs

    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("DB_HOST", "db.example.test")
    monkeypatch.setenv("DB_USER", "zuri")
    monkeypatch.setenv("DB_PASSWORD", "test-only")
    monkeypatch.setenv("DB_PORT", "6432")
    monkeypatch.setenv("DB_NAME", "zuri")
    options = database_connection_kwargs()
    assert options["host"] == "db.example.test"
    assert options["port"] == 6432
    assert options["dbname"] == "zuri"
