import os
import tempfile
from pathlib import Path

# Settings are read at import time, so configure the test environment before importing the app.
_tmp = Path(tempfile.mkdtemp(prefix="gi-tests-"))
os.environ.update(
    {
        "AUTH_DB_PATH": str(_tmp / "test.db"),
        "WARM_INTERVAL_SECONDS": "0",  # no background calls to real sources
        "PAINEL_WARM_SECONDS": "0",
        "COOKIE_SECURE": "false",  # the test client talks plain http
        "ALLOWED_ORIGINS": "http://testserver,http://localhost:3000",
        "LOGIN_RATE_LIMIT": "30/minute",
        "RATE_LIMIT": "1000/minute",
    }
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import auth  # noqa: E402
from app.main import app  # noqa: E402

PASSWORD = "Correct-Horse-2026!"
HEADERS = {"X-Requested-With": "gi-terminal"}


@pytest.fixture(scope="session")
def user_email() -> str:
    email = "analyst@example.com"
    auth.create_user(email, PASSWORD)
    return email


@pytest.fixture
def client() -> TestClient:
    with TestClient(app) as c:
        yield c


_ip_counter = iter(range(1, 250))


@pytest.fixture
def ip() -> str:
    """A fresh client IP per test, so per-IP rate limits never leak between tests."""
    return f"10.0.0.{next(_ip_counter)}"
