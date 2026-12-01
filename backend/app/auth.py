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


def get_current_user_id(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> str:
    """Verify the Supabase access token and return its `sub` (the user id).

    Rejects an absent or invalid token with 401. The user id comes only from the
    verified token — never from the request body.
    """
    if creds is None:
        raise HTTPException(status_code=401, detail="Missing bearer token")

    try:
        key = _signing_key(creds.credentials)
        payload = jwt.decode(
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

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing sub")
    return user_id
