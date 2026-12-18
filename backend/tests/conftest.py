import os
from types import SimpleNamespace

import pytest
from dotenv import load_dotenv
from postgrest import APIError

# Never send telemetry to a live Sentry DSN during tests. Set before app.main is
# imported (it calls init_telemetry at import time) and before load_dotenv below;
# load_dotenv(override=False) won't overwrite it, so init_telemetry sees an empty
# DSN and skips sentry_sdk.init entirely even if .env defines a real one.
os.environ["SENTRY_DSN"] = ""

# Load .env so ANTHROPIC_API_KEY (and friends) are present without manual shell
# setup — e.g. the eval-seed tests attempt to run instead of auto-skipping.
load_dotenv()


# --- Offline Supabase double ------------------------------------------------
# Enough of the real surface for /upload and /ask: storage.from_().upload/download
# and table().insert()/select().eq().single().execute(). Data lives in dicts.


class _FakeQuery:
    def __init__(self, store, table):
        self._store = store
        self._table = table
        self._filters = {}
        self._gte = None  # (column, value) for >= comparisons
        self._insert = None
        self._delete = False
        self._single = False
        self._order = None  # (column, desc)
        self._limit = None

    def insert(self, row):
        self._insert = row
        return self

    def delete(self):
        self._delete = True
        return self

    def select(self, *_cols):
        return self

    def eq(self, col, val):
        self._filters[col] = val
        return self

    def gte(self, col, val):
        self._gte = (col, val)
        return self

    def single(self):
        self._single = True
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def execute(self):
        if self._insert is not None:
            self._store.setdefault(self._table, []).append(self._insert)
            return SimpleNamespace(data=self._insert)
        if self._delete:
            matches = lambda r: all(r.get(k) == v for k, v in self._filters.items())  # noqa: E731
            all_rows = self._store.get(self._table, [])
            removed = [r for r in all_rows if matches(r)]
            self._store[self._table] = [r for r in all_rows if not matches(r)]
            # Model the ON DELETE CASCADE from query_runs.dataset_id -> datasets.id,
            # so deleting a datasets row also drops its query_runs (as Postgres does).
            if self._table == "datasets":
                gone = {r.get("id") for r in removed}
                self._store["query_runs"] = [
                    r for r in self._store.get("query_runs", []) if r.get("dataset_id") not in gone
                ]
            return SimpleNamespace(data=removed)
        rows = [
            r
            for r in self._store.get(self._table, [])
            if all(r.get(k) == v for k, v in self._filters.items())
        ]
        if self._gte:
            col, val = self._gte
            rows = [r for r in rows if r.get(col) is not None and r.get(col) >= val]
        if self._single:
            if not rows:  # mirrors PostgREST: .single() with no row is an APIError
                raise APIError({"message": "no rows", "code": "PGRST116"})
            return SimpleNamespace(data=rows[0])
        if self._order:
            col, desc = self._order
            rows = sorted(rows, key=lambda r: r.get(col) or "", reverse=desc)
        if self._limit is not None:
            rows = rows[: self._limit]
        return SimpleNamespace(data=rows)


class _FakeBucket:
    def __init__(self, files):
        self._files = files

    def upload(self, path, file, file_options=None):
        self._files[path] = file
        return SimpleNamespace(path=path)

    def download(self, path):
        return self._files[path]

    def remove(self, paths):
        for p in paths:
            self._files.pop(p, None)
        return SimpleNamespace(data=[])


class FakeSupabase:
    def __init__(self):
        self.tables = {}  # table name -> list[row dict]
        self.files = {}  # storage path -> bytes
        self.storage = SimpleNamespace(from_=lambda _bucket: _FakeBucket(self.files))

    def table(self, name):
        return _FakeQuery(self.tables, name)


@pytest.fixture
def fake_supa(monkeypatch):
    """Patch app.main's supabase client + bucket name with the in-memory double."""
    import app.main as main

    fake = FakeSupabase()
    monkeypatch.setattr(main, "supa", lambda: fake)
    monkeypatch.setattr(main, "bucket_name", lambda: "datasets")
    return fake
