"""Auth gate on /upload and /ask: valid, invalid, and absent tokens.

No network: Supabase signs asymmetrically, so we mint RS256 tokens with a
locally generated keypair and stub the JWKS key lookup (`app.auth._signing_key`)
to hand back the matching public key. The real `jwt.decode` still runs, so the
signature and audience are genuinely verified.
"""

import time
from pathlib import Path

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

import app.auth as auth
from app.main import app

SAMPLE = Path(__file__).parent / "data" / "sample.csv"

# One keypair signs valid tokens; a second, unrelated key stands in for a forged
# token the server should reject.
_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_WRONG_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture
def client(monkeypatch, fake_supa):
    # Stub the JWKS lookup so verification stays offline, returning our public key.
    # fake_supa keeps /upload's storage + insert off the network.
    monkeypatch.setattr(auth, "_signing_key", lambda _token: _KEY.public_key())
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _token(key=_KEY, sub="user-123"):
    return jwt.encode(
        {"sub": sub, "aud": "authenticated", "exp": int(time.time()) + 3600},
        key,
        algorithm="RS256",
    )


def _upload(client, headers=None):
    with open(SAMPLE, "rb") as f:
        return client.post(
            "/upload",
            files={"file": ("sample.csv", f, "text/csv")},
            headers=headers or {},
        )


def test_valid_token_is_accepted(client):
    resp = _upload(client, {"Authorization": f"Bearer {_token()}"})
    assert resp.status_code == 200


def test_invalid_token_is_rejected(client):
    # Signed with a key the published JWKS doesn't match -> signature fails.
    bad = _token(key=_WRONG_KEY)
    assert _upload(client, {"Authorization": f"Bearer {bad}"}).status_code == 401
    assert (
        client.post(
            "/ask", json={"question": "x"}, headers={"Authorization": f"Bearer {bad}"}
        ).status_code
        == 401
    )


def test_absent_token_is_rejected(client):
    # Both protected endpoints reject a request with no token.
    assert _upload(client).status_code == 401
    assert client.post("/ask", json={"question": "x"}).status_code == 401
