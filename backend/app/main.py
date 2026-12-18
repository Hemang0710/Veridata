"""Veridata FastAPI app: observability foundation (task 2)."""

from __future__ import annotations

from dotenv import load_dotenv

load_dotenv()  # before telemetry reads the environment

import json  # noqa: E402
import os  # noqa: E402
import tempfile  # noqa: E402
from datetime import datetime, timedelta, timezone  # noqa: E402
from uuid import uuid4  # noqa: E402

from fastapi import Depends, FastAPI, File, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from opentelemetry import trace  # noqa: E402
from postgrest import APIError  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from .auth import get_current_user_id, get_is_anonymous  # noqa: E402
from .ingest import IngestResult, ingest_csv  # noqa: E402
from .llm import LLM, build_llm  # noqa: E402
from .pipeline import PipelineRejected, answer_question  # noqa: E402
from .supa import bucket_name, supa  # noqa: E402
from .telemetry import init_telemetry  # noqa: E402

app = FastAPI(title="Veridata")

# Local dev: frontend (localhost:3000) calls this API cross-origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ALLOW_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

init_telemetry(app)

tracer = trace.get_tracer("veridata")

# The verifier reports confidence categorically; the query_runs column is numeric.
_CONFIDENCE_SCORE = {"high": 1.0, "medium": 0.5, "low": 0.0}

_llm: LLM | None = None
_verify_llm: LLM | None = None


def get_llm() -> LLM:
    """The model behind /ask. A FastAPI dependency so tests can override it."""
    global _llm
    if _llm is None:
        _llm = build_llm()
    return _llm


def get_verify_llm() -> LLM:
    """Cheaper model for verification (consistency + judge). Overridable in tests."""
    global _verify_llm
    if _verify_llm is None:
        _verify_llm = build_llm(verify=True)
    return _verify_llm


class AskBody(BaseModel):
    dataset_id: str
    question: str


def _daily_cap(is_anonymous: bool) -> int:
    """Per-user daily /ask cap that protects the public demo's model quota.
    Anonymous demo users get a lower cap than signed-in accounts. Env-configurable."""
    env, default = ("DEMO_DAILY_CAP", "15") if is_anonymous else ("USER_DAILY_CAP", "50")
    return int(os.getenv(env, default))


def _ingest_bytes(csv_bytes: bytes) -> IngestResult:
    """Load CSV bytes into a fresh DuckDB connection via the existing ingest code."""
    tmp = tempfile.NamedTemporaryFile(suffix=".csv", delete=False)
    try:
        tmp.write(csv_bytes)
        tmp.close()
        return ingest_csv(tmp.name)
    finally:
        os.unlink(tmp.name)


def _current_trace_id() -> str:
    ctx = trace.get_current_span().get_span_context()
    return format(ctx.trace_id, "032x") if ctx.trace_id else ""


@app.middleware("http")
async def trace_id_header(request: Request, call_next):
    """Surface the request's trace ID so a bug report maps to a single trace."""
    response = await call_next(request)
    trace_id = _current_trace_id()
    if trace_id:
        response.headers["X-Trace-Id"] = trace_id
    return response


@app.get("/health")
def health():
    """Emit a test span so a trace shows up in Langfuse."""
    with tracer.start_as_current_span("health.check") as span:
        span.set_attribute("veridata.check", "ok")
        return {"status": "ok", "trace_id": _current_trace_id()}


@app.post("/upload")
async def upload(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
):
    """Ingest a CSV, store it per-user in Supabase, and register the dataset."""
    csv_bytes = await file.read()
    ds = _ingest_bytes(csv_bytes)
    columns = [{"name": c.name, "type": c.type} for c in ds.columns]

    dataset_id = str(uuid4())
    name = file.filename or f"{dataset_id}.csv"
    storage_path = f"{user_id}/{dataset_id}.csv"

    client = supa()
    client.storage.from_(bucket_name()).upload(
        storage_path,
        csv_bytes,
        {"content-type": "text/csv", "upsert": "true"},
    )
    client.table("datasets").insert(
        {
            "id": dataset_id,
            "user_id": user_id,
            "name": name,
            "columns": columns,
            "row_count": ds.row_count,
            "storage_path": storage_path,
        }
    ).execute()

    return {"dataset_id": dataset_id, "name": name, "columns": columns, "row_count": ds.row_count}


@app.post("/ask")
def ask(
    body: AskBody,
    user_id: str = Depends(get_current_user_id),
    is_anonymous: bool = Depends(get_is_anonymous),
    llm: LLM = Depends(get_llm),
    verify_llm: LLM = Depends(get_verify_llm),
):
    """Run the pipe over a user's saved dataset; persist the run and return the answer.

    A low-confidence / abstained answer is still a 200 with the reason — only the
    guard rejects (400). The judge is advisory, never a gate.
    """
    client = supa()

    # Rate limit before any model call, so a capped user spends no LLM quota
    # (protects the demo's Groq budget). Count this user's runs in the last 24h.
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    recent = (
        client.table("query_runs")
        .select("id")
        .eq("user_id", user_id)
        .gte("created_at", cutoff)
        .execute()
        .data
        or []
    )
    if len(recent) >= _daily_cap(is_anonymous):
        raise HTTPException(
            status_code=429,
            detail="Daily question limit reached — try again tomorrow.",
        )

    # Always scope by user_id: the service key bypasses RLS, so ownership is
    # enforced here. .single() raises when no such row exists for this user.
    try:
        dataset = (
            client.table("datasets")
            .select("*")
            .eq("id", body.dataset_id)
            .eq("user_id", user_id)
            .single()
            .execute()
            .data
        )
    except APIError:
        dataset = None
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")

    csv_bytes = client.storage.from_(bucket_name()).download(dataset["storage_path"])
    ds = _ingest_bytes(csv_bytes)  # fresh connection per request

    try:
        result = answer_question(ds.con, ds.table, body.question, llm, verify_llm=verify_llm)
    except PipelineRejected as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "error": f"SQL rejected by guard: {exc.reason}",
                "sql": exc.sql,
                "trace_id": exc.trace_id,
            },
        ) from exc

    client.table("query_runs").insert(
        {
            "id": str(uuid4()),
            "user_id": user_id,
            "dataset_id": body.dataset_id,
            "question": body.question,
            "sql": result.sql,
            # jsonb column; sanitize DuckDB types (Decimal, date) to JSON-safe values.
            "answer": json.loads(json.dumps(result.answer, default=str)),
            "confidence": _CONFIDENCE_SCORE.get(result.confidence),
            "abstained": result.abstained,
        }
    ).execute()

    return {
        "dataset_id": body.dataset_id,
        "answer": result.answer,
        "sql": result.sql,
        "confidence": result.confidence,
        "abstained": result.abstained,
        "reason": result.reason,
        "checks": result.checks,
        "chart": result.chart,
        "trace_id": result.trace_id,
    }


@app.get("/datasets")
def list_datasets(user_id: str = Depends(get_current_user_id)):
    """The user's datasets, newest first. Scoped by user_id (service key bypasses RLS)."""
    resp = (
        supa()
        .table("datasets")
        .select("id,name,columns,row_count,created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    return resp.data or []


@app.delete("/datasets/{dataset_id}")
def delete_dataset(dataset_id: str, user_id: str = Depends(get_current_user_id)):
    """Delete a user's dataset: its storage file and the datasets row.

    The query_runs rows are removed by the `on delete cascade` foreign key in the
    same transaction as the row delete, so the database side is atomic — no
    explicit child delete, no half-deleted state. Scoped by user_id (the service
    key bypasses RLS); 404 if the dataset isn't owned by this user.
    """
    client = supa()
    try:
        dataset = (
            client.table("datasets")
            .select("storage_path")
            .eq("id", dataset_id)
            .eq("user_id", user_id)
            .single()
            .execute()
            .data
        )
    except APIError:
        dataset = None
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")

    # Storage first: if it fails nothing in the DB changed and the user can retry.
    # Then one row delete — query_runs cascade with it atomically (see the FK).
    if dataset.get("storage_path"):
        client.storage.from_(bucket_name()).remove([dataset["storage_path"]])
    client.table("datasets").delete().eq("id", dataset_id).eq("user_id", user_id).execute()

    return {"status": "deleted"}


@app.get("/history")
def list_history(
    user_id: str = Depends(get_current_user_id),
    dataset_id: str | None = None,
):
    """The user's recent query runs, newest first; optionally filtered to one dataset."""
    q = (
        supa()
        .table("query_runs")
        .select("id,dataset_id,question,confidence,abstained,created_at")
        .eq("user_id", user_id)
    )
    if dataset_id:
        q = q.eq("dataset_id", dataset_id)
    return q.order("created_at", desc=True).limit(50).execute().data or []
