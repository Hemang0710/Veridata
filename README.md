# Veridata

An AI data analyst that checks its own answers before it shows them to you.

**Live demo: https://veridata-tawny.vercel.app** (no signup, just click "Try the demo").

The hosted backend runs on a free tier that sleeps when idle, so the first request can take about a minute while it wakes up. After that it's quick.

![Veridata abstaining on a question the data can't answer](docs/screenshot-abstain.png)

## Why it exists

Turning a plain-English question into SQL is mostly a solved problem now. The hard part is knowing whether the answer that comes back is actually right. Most text-to-SQL tools run a query and hand you a number with a chart and nothing to say how much you should trust it, and on messy real data they get it wrong often enough that "looks plausible" isn't worth much.

Veridata does the part that usually gets skipped. After it writes and runs a query, it looks at the result and either attaches a confidence level or abstains and tells you why, instead of passing off a shaky number as fact.

Here is the case from the screenshot above. The dataset has a `hire_date` but no birth date, so there is no way to compute age.

> **Q: "What is the average age?"**
> Veridata writes a reasonable-looking query, gets `4.75`, and then abstains. The judge spots that the query measured tenure from `hire_date`, not age, so it doesn't answer the question that was asked.

The number was computable. It just wasn't the answer, and closing that gap is the point of the project.

## Features

- Every answer is verified before you see it. Cheap deterministic checks run first (did the SQL execute, is the result the right shape, does a re-phrased version of the question land on the same headline number), and then an LLM acts as a judge on whether the query really answers what was asked.
- Answers carry a confidence level (`high` / `medium` / `low`) and a one-line reason. When the checks don't hold up, the answer abstains instead of asserting something it can't back.
- Everything is auditable. Each answer comes with its SQL, the exact checks that ran, and a trace ID. A full run record per question (the question, the schema shown to the model, the prompt, the model and version, the generated SQL, the guard decision, row counts, and the verification result) is written to disk and keyed by that trace ID.
- Model-generated SQL goes through a guard that allows a single read-only `SELECT` or `WITH` and nothing else. It fails closed.
- A trusted two-column result becomes a bar chart (category plus number) or a line chart (date plus number). Scalars and untrusted answers get no chart.
- The business logic talks to an `LLM` interface rather than a vendor SDK, so it runs on Anthropic or on any OpenAI-compatible endpoint (Groq, Gemini, OpenRouter, and so on).
- Every pipeline step emits an OpenTelemetry span (GenAI semantic conventions) exported to Langfuse, with Sentry for errors.

## How it works

A question runs through a fixed pipeline. Ingest the CSV into DuckDB, build a compact schema summary (columns plus a few sample rows), ask the model for one SQL statement, send it through the read-only guard, execute it, then verify the result.

```
  CSV upload
      │
      ▼
 ┌─────────┐   ┌──────────┐   ┌───────────┐   ┌──────────────────┐   ┌──────────┐
 │ ingest  │──▶│  schema  │──▶│ SQL agent │──▶│ read-only guard  │──▶│ executor │
 │ (DuckDB)│   │ cols +   │   │  (LLM)    │   │ SELECT/WITH only │   │ (DuckDB, │
 │         │   │ ≤5 rows  │   │           │   │ fails closed     │   │ read-only)│
 └─────────┘   └──────────┘   └───────────┘   └──────────────────┘   └────┬─────┘
                                                                           │ result
                                                                           ▼
                            ┌───────────────────────────────────────────────────┐
                            │                  verification                      │
                            │  deterministic checks (no model call):             │
                            │    sql_executed → result_shape → consistency       │
                            │      (re-ask differently, compare headline number) │
                            │                     │ gate                          │
                            │                     ▼                               │
                            │  LLM-as-judge: does this answer the question?       │
                            │                     │                               │
                            │                     ▼                               │
                            │        confidence (high/med/low) + abstain         │
                            └───────────────────────────┬───────────────────────┘
                                                         ▼
                                          answer + SQL + checks + chart
                                        (+ persisted run record, keyed by trace id)
```

The cheap deterministic checks run first and gate the model calls. If a free check already shows the answer can't be trusted, Veridata doesn't spend the cross-check query or the judge on it. The judge only advises. The guard is the one thing that decides whether a query is allowed to run.

Here is what a trusted answer looks like, with the SQL it ran and the checks that passed:

![A high-confidence answer showing the SQL, the result, and the checks that passed](docs/screenshot-high_confident.png)

## Evaluation

I wrote a small eval (`backend/eval/`) to find out whether the verification layer actually helps, rather than assume it does.

It runs 15 questions against a messy 80-row sales dataset. Ten are answerable, and their correct answers are computed straight from DuckDB so the grading is exact. The other five ask for data that isn't in the table, like profit or customer age, where the right move is to abstain. Every question goes through the full pipeline and is graded against the known result.

Results on `openai/gpt-oss-120b`, stable across repeated runs:

| | Without verification | With verification |
|---|---|---|
| Confident wrong answers | 40% (6/15) | 13% (2/15) |
| Questions answered | 100% | 60-67% |

Verification cuts confident wrong answers by about two thirds. It gets there by abstaining on roughly four of the five unanswerable questions while still answering most of the ones it can.

### Where it still fails

The wrong-answer rate isn't zero, and the misses are worth being honest about.

The consistency check reuses the same model that wrote the first query. That works well for random slips and for questions the data can't answer, but it's weak when the model makes the same mistake twice. If it forgets the discount while computing revenue, the cross-check forgets it too, they agree, and nothing gets flagged. One case (`t3`) fails this way on every run.

It also over-abstains now and then, refusing an answer that was actually correct, usually on averages over columns that contain nulls.

Next up is a larger labelled set for a tighter number, plus a cross-check for grouped results that matches each group by its key instead of re-running the same query.

## Tech stack

Taken from the code, not from aspirations.

| Layer | What's used |
|-------|-------------|
| Backend API | Python 3.12, FastAPI, Uvicorn |
| Data engine | DuckDB (`read_csv_auto`, read-only query execution) |
| LLM access | Provider-agnostic `LLM` wrapper: `AnthropicLLM` and `OpenAICompatibleLLM` (any OpenAI-compatible chat API via `httpx`), plus `MockLLM` for tests |
| Verification | Deterministic checks (pure Python) and an LLM-as-judge |
| Observability | OpenTelemetry (GenAI semantic conventions) to Langfuse over OTLP/HTTP, Sentry for errors, a JSON run record per trace ID |
| Frontend | Next.js 14 (App Router) with React 18, TypeScript, Recharts |
| Tests | pytest (backend), `node --test` (frontend) |
| Dev tooling | ruff and black, GitHub Actions CI |
| Process | spec-driven development (`specs/NNN-feature-name/`) |

## Running it locally

Prerequisites: Python 3.12+ and Node 20+.

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env             # then fill in the values below
uvicorn app.main:app --reload    # serves on http://localhost:8000
```

Environment variables (see `backend/.env.example`, placeholders only, never commit real keys):

| Variable | Purpose |
|----------|---------|
| `LLM_PROVIDER` | `anthropic` (default) or `openai` for any OpenAI-compatible API |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | Anthropic key; model defaults to `claude-opus-4-8` |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | Used when `LLM_PROVIDER=openai` |
| `VERIDATA_VERIFY_MODEL` | Cheaper model for verification (defaults to Haiku on Anthropic) |
| `LANGFUSE_BASE_URL` / `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` | OTLP trace export (optional, the app boots without it) |
| `SENTRY_DSN` | Error tracking (optional) |
| `CORS_ALLOW_ORIGINS` | Allowed frontend origin(s); defaults to `http://localhost:3000` |
| `VERIDATA_RUN_RECORDS_DIR` | Where run records are written (defaults to `backend/run_records`) |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Supabase anon (public) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (server only, never expose it to the browser) |
| `SUPABASE_JWKS_URL` | JWKS endpoint whose public keys verify Supabase access tokens (server only) |

### Frontend

```bash
cd frontend
npm install
cp .env.local.example .env.local   # set NEXT_PUBLIC_API_BASE_URL if not localhost:8000
npm run dev                         # serves on http://localhost:3000
```

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_API_BASE_URL` | Backend base URL (defaults to `http://localhost:8000`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (client-side auth) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key (client-side auth) |

### Tests

```bash
# Backend, runs offline against MockLLM, no API key needed
cd backend && pytest -q

# Frontend
cd frontend && npm test
```

The backend unit tests run fully offline on a mock LLM. The eval-seed cases hit the real model and skip themselves when no key (`LLM_API_KEY` or `ANTHROPIC_API_KEY`) is set, so CI stays offline and free. CI (`.github/workflows/ci.yml`) runs ruff, black and pytest on the backend, and lint plus build on the frontend.

## Limitations and roadmap

- Clarifying questions aren't built yet. Ambiguity detection (ask instead of guess) is specified but not implemented.
- Run records are written to local disk and don't survive a restart, which matters on the free-tier host.
- Charts are bar or line only. Any other result shape renders as a table.

## License

MIT. See [LICENSE](LICENSE).

## Author

Built by Hemang Patel. Find me on [LinkedIn](https://www.linkedin.com/in/your-profile).
