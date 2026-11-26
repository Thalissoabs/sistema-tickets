#!/usr/bin/env python3
"""Adversarial HTTP smoke checks against a running SistemaTickets stack.

This is intentionally dependency-free (stdlib only) and uses throwaway accounts.
It complements, not replaces, the Vitest integration suite.

Usage: python scripts/security-probe.py [base-url]
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080").rstrip("/")
API = f"{BASE}/api/v1"
PASSWORD = "AuditPass123!"
failures: list[str] = []
checks = 0


def call(method: str, path: str, body: dict | None = None, token: str | None = None, origin: str | None = None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if origin:
        headers["Origin"] = origin
    request = urllib.request.Request(f"{API}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            raw = response.read()
            return response.status, dict(response.headers), json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            parsed = json.loads(raw) if raw else None
        except json.JSONDecodeError:
            parsed = raw.decode(errors="replace")
        return error.code, dict(error.headers), parsed


def check(name: str, condition: bool, detail: str = "") -> None:
    global checks
    checks += 1
    if condition:
        print(f"PASS {name}")
    else:
        failures.append(f"{name}: {detail}")
        print(f"FAIL {name} {detail}")


def login(email: str, password: str) -> tuple[str, str]:
    status, headers, body = call("POST", "/auth/login", {"email": email, "password": password})
    assert status == 200, f"login failed for {email}: {status} {body}"
    cookie = headers.get("Set-Cookie", "")
    return body["accessToken"], cookie


def main() -> int:
    # Public surface and security headers.
    status, headers, _ = call("GET", "/branding")
    check("public branding is reachable", status == 200, str(status))
    check("API sets nosniff", headers.get("X-Content-Type-Options") == "nosniff")
    check("API forbids framing", headers.get("X-Frame-Options") == "DENY")
    check("API has a CSP", "Content-Security-Policy" in headers)
    check("API does not expose X-Powered-By", "X-Powered-By" not in headers)

    # The static SPA should not advertise the nginx patch level.
    try:
        with urllib.request.urlopen(BASE + "/", timeout=15) as response:
            web_headers = dict(response.headers)
        check("web hides the nginx version", "nginx/" not in web_headers.get("Server", "nginx/"))
    except Exception as error:  # pragma: no cover - diagnostic path
        check("web is reachable", False, str(error))

    # Unauthenticated access.
    for path in ["/auth/me", "/users", "/tickets", "/tickets/stats"]:
        status, _, _ = call("GET", path)
        check(f"unauthenticated {path} is 401", status == 401, str(status))

    # Disallowed CORS origin must not be reflected or turned into a 500.
    status, headers, _ = call("GET", "/branding", origin="https://evil.example")
    check("evil Origin is not reflected", "Access-Control-Allow-Origin" not in headers)
    check("evil Origin does not cause 500", status != 500, str(status))

    # Demo admin and two throwaway requesters.
    admin_token, _ = login("admin@tickets.local", "admin12345")
    stamp = int(time.time() * 1000)
    users: dict[str, str] = {}
    for suffix in ("a", "b"):
        email = f"audit-{suffix}-{stamp}@tickets.local"
        status, _, body = call(
            "POST",
            "/users",
            {"name": f"Audit {suffix}", "email": email, "password": PASSWORD, "role": "REQUESTER"},
            admin_token,
        )
        check(f"admin creates requester {suffix}", status == 201, f"{status} {body}")
        token, _ = login(email, PASSWORD)
        users[suffix] = token

    # RBAC and requester isolation.
    status, _, _ = call("GET", "/users", token=users["a"])
    check("requester cannot list users", status == 403, str(status))
    status, _, _ = call("POST", "/users", {"name": "X", "email": f"x-{stamp}@tickets.local", "password": PASSWORD, "role": "AGENT"}, users["a"])
    check("requester cannot create users", status == 403, str(status))
    status, _, body = call(
        "POST",
        "/tickets",
        {"title": f"Audit ticket {stamp}", "description": "A sufficiently long audit description.", "priority": "LOW", "category": "OTHER"},
        users["a"],
    )
    check("requester creates own ticket", status == 201, f"{status} {body}")
    ticket_id = body["ticket"]["id"]
    status, _, _ = call("GET", f"/tickets/{ticket_id}", token=users["b"])
    check("requester cannot read another ticket", status == 404, str(status))
    status, _, _ = call("PATCH", f"/tickets/{ticket_id}", {"status": "IN_PROGRESS"}, users["a"])
    check("requester cannot change status", status == 403, str(status))

    # Session cookie flags.
    _, cookie = login(f"audit-a-{stamp}@tickets.local", PASSWORD)
    lowered = cookie.lower()
    check("refresh cookie is HttpOnly", "httponly" in lowered)
    check("refresh cookie is SameSite=Lax", "samesite=lax" in lowered)
    check("refresh cookie is scoped to auth", "path=/api/v1/auth" in lowered)

    # Account-takeover surfaces.
    status, _, _ = call("POST", "/auth/email-change/request", {"newEmail": f"new-{stamp}@tickets.local", "currentPassword": "wrong"})
    check("email change requires auth", status == 401, str(status))
    status, _, _ = call(
        "POST",
        "/auth/email-change/request",
        {"newEmail": f"new-{stamp}@tickets.local", "currentPassword": "wrong"},
        users["a"],
    )
    check("email change rejects wrong password", status == 401, str(status))
    status, _, _ = call("POST", "/auth/email-change/confirm", {"token": "a" * 43})
    check("unknown email-change token is rejected", status == 422, str(status))

    # Password-reset enumeration should not reveal whether an account exists.
    status_known, _, _ = call("POST", "/auth/password-reset/request", {"email": f"audit-a-{stamp}@tickets.local"})
    status_unknown, _, _ = call("POST", "/auth/password-reset/request", {"email": f"nobody-{stamp}@tickets.local"})
    check("known reset request is 202", status_known == 202, str(status_known))
    check("unknown reset request is 202", status_unknown == 202, str(status_unknown))

    print(f"\n{checks - len(failures)}/{checks} checks passed")
    if failures:
        print("Failures:")
        for failure in failures:
            print(f"- {failure}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
