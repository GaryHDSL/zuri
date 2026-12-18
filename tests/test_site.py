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
