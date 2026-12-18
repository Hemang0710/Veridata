"""Supabase JWT verification: a FastAPI dependency yielding the user id.

Supabase signs access tokens with asymmetric keys (RS256/ES256). We verify the
signature against the project's published JWKS (SUPABASE_JWKS_URL) using PyJWT's
PyJWKClient, which fetches the public keys over HTTPS. The user id is read from
the verified token's `sub` claim — never from client-supplied data.
"""

from __future__ import annotations

import functools
import logging
import os

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

logger = logging.getLogger(__name__)

# auto_error=False: a missing header should be our own 401, not HTTPBearer's 403.
_bearer = HTTPBearer(auto_error=False)

# Supabase asymmetric signing uses ES256 or RS256.
_ALGORITHMS = ["ES256", "RS256"]


@functools.lru_cache(maxsize=1)
def _jwk_client() -> PyJWKClient:
    """The JWKS client, built once and reused.

    PyJWKClient caches the fetched key set (default lifespan 300s) and the
    per-`kid` signing keys, so reusing a single instance avoids a network round
    trip on every request.
    """
    jwks_url = os.getenv("SUPABASE_JWKS_URL")
    if not jwks_url:
        raise HTTPException(status_code=500, detail="Auth is not configured")
    return PyJWKClient(jwks_url)


def _signing_key(token: str):
    """Resolve the public signing key for this token from the JWKS (cached)."""
    return _jwk_client().get_signing_key_from_jwt(token).key


def get_verified_payload(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> dict:
    """Verify the Supabase access token and return its decoded claims.

    Rejects an absent or invalid token with 401. Shared by the user-id and
    is-anonymous dependencies; FastAPI caches it per request, so a request that
    needs both still verifies the token only once.
    """
    if creds is None:
        raise HTTPException(status_code=401, detail="Missing bearer token")

    try:
        key = _signing_key(creds.credentials)
        return jwt.decode(
            creds.credentials,
            key,
            algorithms=_ALGORITHMS,
            audience="authenticated",
        )
    except HTTPException:
        raise  # e.g. missing JWKS config (500) — don't mask as a 401.
    except jwt.PyJWTError as e:
        # Bad signature, expired, wrong audience, or JWKS key resolution failure.
        # Log the real reason so the terminal shows why the token was rejected;
        # the client only ever sees the generic message.
        logger.warning("Token rejected: %s (%s)", str(e), type(e).__name__)
        raise HTTPException(status_code=401, detail="Invalid token") from None


def get_current_user_id(payload: dict = Depends(get_verified_payload)) -> str:
    """The verified user id (`sub`). Comes only from the token, never the body."""
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing sub")
    return user_id


def get_is_anonymous(payload: dict = Depends(get_verified_payload)) -> bool:
    """Whether this is an anonymous (demo) user. Supabase sets the `is_anonymous`
    claim on anonymous sessions; it is absent/false for a normal account."""
    return bool(payload.get("is_anonymous", False))
