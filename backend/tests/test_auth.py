from conftest import HEADERS, PASSWORD

from app import auth


def login(client, ip, email, password, **extra_headers):
    return client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
        headers={**HEADERS, "X-Forwarded-For": ip, **extra_headers},
    )


def test_login_session_logout_flow(client, ip, user_email):
    res = login(client, ip, user_email, PASSWORD)
    assert res.status_code == 200
    assert res.json()["user"]["email"] == user_email
    cookie = res.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie
    assert res.headers["cache-control"] == "no-store"

    assert client.get("/api/auth/session").status_code == 200
    assert client.post("/api/auth/logout", headers=HEADERS).status_code == 204
    assert client.get("/api/auth/session").status_code == 401


def test_wrong_password_and_unknown_email_look_identical(client, ip, user_email):
    wrong = login(client, ip, user_email, "wrong-password-123")
    unknown = login(client, ip, "nobody@example.com", "wrong-password-123")
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    auth.unlock(user_email)


def test_csrf_header_and_origin_are_required(client, ip, user_email):
    no_header = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": PASSWORD},
        headers={"X-Forwarded-For": ip},
    )
    assert no_header.status_code == 403
    evil_origin = login(client, ip, user_email, PASSWORD, Origin="https://evil.example")
    assert evil_origin.status_code == 403


def test_account_locks_after_repeated_failures(client, ip):
    email = "lockout@example.com"
    auth.create_user(email, PASSWORD)
    for _ in range(5):
        assert login(client, ip, email, "wrong-password-123").status_code == 401
    locked = login(client, ip, email, PASSWORD)  # even the right password is refused now
    assert locked.status_code == 429
    assert int(locked.headers["retry-after"]) > 0
    auth.unlock(email)
    assert login(client, ip, email, PASSWORD).status_code == 200


def test_unknown_email_also_locks_so_accounts_cannot_be_probed(client, ip):
    for _ in range(5):
        login(client, ip, "ghost@example.com", "anything-at-all-1")
    assert login(client, ip, "ghost@example.com", "anything-at-all-1").status_code == 429


def test_per_ip_rate_limit(client, ip):
    codes = [
        login(client, ip, f"u{i}@example.com", "wrong-password-123").status_code for i in range(32)
    ]
    assert 429 in codes


def test_global_login_limit_holds_against_forged_ips(client):
    from app.main import limiter

    limiter.reset()
    codes = [
        login(client, f"198.51.100.{i}", f"g{i}@example.com", "wrong-password-123").status_code
        for i in range(130)
    ]
    assert 429 in codes  # every request claimed a different IP, the global cap still bites
    limiter.reset()


def test_disabled_user_cannot_sign_in(client, ip):
    email = "inactive@example.com"
    auth.create_user(email, PASSWORD)
    auth.set_disabled(email, True)
    assert login(client, ip, email, PASSWORD).status_code == 401


def test_password_change_ends_open_sessions(client, ip):
    email = "rotate@example.com"
    auth.create_user(email, PASSWORD)
    assert login(client, ip, email, PASSWORD).status_code == 200
    auth.set_password(email, "New-Strong-Pass-2026")
    assert client.get("/api/auth/session").status_code == 401


def test_password_policy_rejects_weak_passwords():
    for weak in ("short", "aaaaaaaaaaaaaaaa", " leading-space-123"):
        try:
            auth.create_user(f"x{len(weak)}@example.com", weak)
        except ValueError:
            continue
        raise AssertionError(f"accepted weak password {weak!r}")


def test_only_token_hash_is_stored(client, ip, user_email):
    login(client, ip, user_email, PASSWORD)
    token = client.cookies.get(auth.cookie_name())
    with auth.store().tx() as db:
        stored = [r["token_hash"] for r in db.execute("SELECT token_hash FROM sessions")]
    assert token not in stored and auth.hash_token(token) in stored


def test_login_rejects_unexpected_fields_and_huge_passwords(client, ip, user_email):
    extra = client.post(
        "/api/auth/login",
        json={"email": user_email, "password": PASSWORD, "admin": True},
        headers={**HEADERS, "X-Forwarded-For": ip},
    )
    assert extra.status_code == 422
    huge = login(client, ip, user_email, "x" * 10_000)
    assert huge.status_code == 422
