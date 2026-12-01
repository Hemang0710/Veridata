"""Supabase service-role client for backend persistence and private storage.

The service key BYPASSES row-level security, so every query in the app must
filter by user_id itself — ownership is enforced here, not by the database.
Built once and cached; create_client is cheap but reused to avoid re-reading env.
"""

from __future__ import annotations

import functools
import os

from fastapi import HTTPException
from supabase import Client, create_client


@functools.lru_cache(maxsize=1)
def supa() -> Client:
    """The service-role Supabase client, built once and reused."""
    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_KEY")
    if not url or not key:
        raise HTTPException(status_code=500, detail="Supabase is not configured")
    return create_client(url, key)


def bucket_name() -> str:
    """Name of the private Storage bucket holding uploaded CSVs."""
    name = os.getenv("SUPABASE_STORAGE_BUCKET")
    if not name:
        raise HTTPException(status_code=500, detail="Storage bucket is not configured")
    return name
