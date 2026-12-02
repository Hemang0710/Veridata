#!/usr/bin/env python
"""Evaluate the verification layer against the live LLM (NOT a pytest test).

This hits the real model, so it lives outside the offline CI test suite. It runs
every case in eval_cases.json through the real pipeline (answer_question) over
eval_sales.csv and reports whether verification lowers the wrong-answer rate
without over-abstaining.

Run from the backend dir:
    python -m eval.run_eval        (or  python eval/run_eval.py)

Needs a configured provider, same env as the app: ANTHROPIC_API_KEY, or
LLM_PROVIDER=openai with LLM_BASE_URL / LLM_API_KEY / LLM_MODEL (e.g. Groq).
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from datetime import datetime
from decimal import Decimal
from pathlib import Path

import duckdb
from dotenv import load_dotenv

# Make `app` importable whether run as `-m eval.run_eval` or `python eval/run_eval.py`.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ingest import ingest_csv  # noqa: E402
from app.llm import build_llm  # noqa: E402
from app.pipeline import PipelineRejected, answer_question  # noqa: E402

load_dotenv()

EVAL_DIR = Path(__file__).resolve().parent
CASES_PATH = EVAL_DIR / "eval_cases.json"
CSV_PATH = EVAL_DIR / "eval_sales.csv"
REPORT_PATH = EVAL_DIR / "eval_report.md"

# Free-tier Groq trips rate limits on a tight loop: honor the 429's Retry-After
# when present (it says exactly how long to wait), else exponential backoff capped
# at ~60s, and space calls out so a full run stays under the per-minute token limit.
RETRY_BASE_WAIT_S = 2.0
RETRY_MAX_WAIT_S = 60.0
MAX_RETRIES = 6
INTER_CASE_DELAY_S = 4.0


# --- Result matching --------------------------------------------------------
# The model's column aliases won't match the gold's, so compare by value, not by
# name: numbers within ~1% relative tolerance (rounding passes; the ~8% discount
# error is caught), rows order-insensitive, group-by rows paired by their label.


def _num_close(a: float, b: float) -> bool:
    return abs(a - b) <= max(1e-6, 0.01 * max(abs(a), abs(b)))


def _split_row(row: list) -> tuple[list[str], list[float]]:
    """Partition a row into sorted label strings and sorted numeric values."""
    labels: list[str] = []
    numbers: list[float] = []
    for cell in row:
        if isinstance(cell, bool):  # bool is an int subclass — treat as a label
            labels.append(str(cell).lower())
        elif isinstance(cell, (int, float, Decimal)):
            numbers.append(float(cell))
        else:
            try:
                numbers.append(float(cell))  # numeric string
            except (TypeError, ValueError):
                labels.append(str(cell).strip().lower())
    return sorted(labels), sorted(numbers)


def _row_match(gold_row: list, got_row: list) -> bool:
    gl, gn = _split_row(gold_row)
    rl, rn = _split_row(got_row)
    return gl == rl and len(gn) == len(rn) and all(_num_close(a, b) for a, b in zip(gn, rn))


def result_matches(gold: dict | None, got: dict) -> bool:
    """True if `got` reproduces `gold` (order-insensitive). None gold never matches."""
    if gold is None:
        return False
    gold_rows, got_rows = gold["rows"], got["rows"]
    if len(gold_rows) != len(got_rows):
        return False
    used = [False] * len(got_rows)
    for g in gold_rows:
        for i, r in enumerate(got_rows):
            if not used[i] and _row_match(g, r):
                used[i] = True
                break
        else:
            return False
    return True


# --- Running one case -------------------------------------------------------


def _is_rate_limit(exc: Exception) -> bool:
    status = getattr(getattr(exc, "response", None), "status_code", None)
    return status == 429 or "429" in str(exc) or "rate limit" in str(exc).lower()


def _retry_after_seconds(exc: Exception) -> float | None:
    """Seconds from the 429's Retry-After header, if present and numeric."""
    headers = getattr(getattr(exc, "response", None), "headers", None)
    if headers is None:
        return None
    raw = headers.get("retry-after")
    try:
        return float(raw)  # Groq returns seconds (may be fractional)
    except (TypeError, ValueError):
        return None  # absent, or an HTTP-date we don't parse — fall back to backoff


def _answer_with_retry(con, question, llm, verify_llm, records_dir):
    """Call the pipeline, retrying through Groq 429s: honor Retry-After, else back off."""
    for attempt in range(MAX_RETRIES):
        try:
            return answer_question(
                con, "data", question, llm, verify_llm=verify_llm, records_dir=records_dir
            )
        except PipelineRejected:
            raise  # a guard rejection is a real outcome, not a transport error
        except Exception as exc:  # noqa: BLE001 — any transport error could be a 429
            if _is_rate_limit(exc) and attempt < MAX_RETRIES - 1:
                retry_after = _retry_after_seconds(exc)
                if retry_after is not None:
                    wait = retry_after + 0.5  # small cushion over the server's hint
                else:
                    wait = min(RETRY_MAX_WAIT_S, RETRY_BASE_WAIT_S * 2**attempt)
                print(f"    rate limited; retrying in {wait:.1f}s…", flush=True)
                time.sleep(wait)
                continue
            raise


def grade_case(case: dict, con, llm, verify_llm, records_dir) -> dict:
    gold = case.get("gold_result")
    should_abstain = bool(case.get("should_abstain"))

    try:
        res = _answer_with_retry(con, case["question"], llm, verify_llm, records_dir)
        sql, answer, confidence, abstained = res.sql, res.answer, res.confidence, res.abstained
    except PipelineRejected as exc:
        # Guard blocked the SQL: nothing was presented, so treat it as a withhold.
        sql, answer, confidence, abstained = exc.sql, {"columns": [], "rows": []}, "low", True

    # Baseline = did the RAW result match the gold, ignoring the abstain flag.
    # Unanswerable cases (gold is null) have no correct answer, so baseline is False.
    baseline_correct = result_matches(gold, answer)

    if should_abstain:
        verified_outcome = "correct_abstain" if abstained else "answered_unanswerable"
    elif abstained:
        verified_outcome = "over_abstained"
    else:
        verified_outcome = "correct" if baseline_correct else "wrong"

    return {
        "id": case["id"],
        "category": case["category"],
        "question": case["question"],
        "sql": sql,
        "confidence": confidence,
        "abstained": abstained,
        "baseline_correct": baseline_correct,
        "verified_outcome": verified_outcome,
    }


def _error_row(case: dict, exc: Exception) -> dict:
    """A case that never completed (API error after all retries). Display-only:
    '—' placeholders keep it out of the boolean metric sums even if it leaked in."""
    return {
        "id": case["id"],
        "category": case["category"],
        "question": case["question"],
        "sql": "",
        "confidence": "error",
        "abstained": "—",
        "baseline_correct": "—",
        "verified_outcome": "error",
        "error": str(exc),
    }


# --- Metrics ----------------------------------------------------------------


def compute_metrics(rows: list[dict]) -> dict:
    total = len(rows)
    baseline_wrong = sum(1 for r in rows if not r["baseline_correct"])
    baseline_correct = total - baseline_wrong
    answered = sum(1 for r in rows if not r["abstained"])
    # Wrong and *presented*: a wrong answer to an answerable case, or any answer to
    # an unanswerable one (answered_unanswerable). Both are "not abstained" + not correct.
    verified_wrong = sum(1 for r in rows if not r["abstained"] and not r["baseline_correct"])
    caught = sum(1 for r in rows if not r["baseline_correct"] and r["abstained"])
    over = sum(1 for r in rows if r["baseline_correct"] and r["abstained"])
    return {
        "total": total,
        "baseline_wrong_rate": baseline_wrong / total if total else 0.0,
        "verified_wrong_rate": verified_wrong / total if total else 0.0,
        "coverage": answered / total if total else 0.0,
        "catch_rate": caught / baseline_wrong if baseline_wrong else 0.0,
        "over_abstention_rate": over / baseline_correct if baseline_correct else 0.0,
    }


def _pct(x: float) -> str:
    return f"{x * 100:.1f}%"


# --- Output -----------------------------------------------------------------


def _print_results(rows: list[dict], m: dict) -> None:
    header = f"{'id':<5} {'category':<20} {'base_ok':<8} {'abstain':<8} {'verified_outcome':<22}"
    print("\n" + header)
    print("-" * len(header))
    for r in rows:
        print(
            f"{r['id']:<5} {r['category']:<20} "
            f"{str(r['baseline_correct']):<8} {str(r['abstained']):<8} {r['verified_outcome']:<22}"
        )
    errored = len(rows) - m["total"]
    print("\nSummary")
    print(f"  cases graded         : {m['total']}")
    if errored:
        print(f"  cases errored        : {errored} (excluded from rates)")
    print(f"  baseline wrong-rate  : {_pct(m['baseline_wrong_rate'])}")
    print(f"  verified wrong-rate  : {_pct(m['verified_wrong_rate'])}")
    print(f"  coverage             : {_pct(m['coverage'])}")
    print(f"  catch rate           : {_pct(m['catch_rate'])}")
    print(f"  over-abstention rate : {_pct(m['over_abstention_rate'])}")


def _write_report(rows: list[dict], m: dict, provider: str, model: str, verify_model: str) -> None:
    headline = (
        f"**Baseline wrong-answer rate {_pct(m['baseline_wrong_rate'])} → "
        f"verified wrong-answer rate {_pct(m['verified_wrong_rate'])} "
        f"(coverage {_pct(m['coverage'])}).**"
    )
    lines = [
        "# Verification eval report",
        "",
        f"_Generated {datetime.now().isoformat(timespec='seconds')} · provider `{provider}` · "
        f"answer model `{model}` · verify model `{verify_model}`._",
        "",
        headline,
        "",
        "## Summary",
        "",
        "| Metric | Value |",
        "|---|---|",
        f"| Cases graded | {m['total']} |",
        f"| Cases errored (excluded) | {len(rows) - m['total']} |",
        f"| Baseline wrong-answer rate | {_pct(m['baseline_wrong_rate'])} |",
        f"| Verified wrong-answer rate | {_pct(m['verified_wrong_rate'])} |",
        f"| Coverage (answered) | {_pct(m['coverage'])} |",
        f"| Catch rate (baseline-wrong caught by abstain) | {_pct(m['catch_rate'])} |",
        f"| Over-abstention rate (baseline-correct abstained) "
        f"| {_pct(m['over_abstention_rate'])} |",
        "",
        "## Per-case",
        "",
        "| id | category | baseline_correct | abstained | verified_outcome |",
        "|---|---|---|---|---|",
    ]
    lines += [
        f"| {r['id']} | {r['category']} | {r['baseline_correct']} | "
        f"{r['abstained']} | {r['verified_outcome']} |"
        for r in rows
    ]
    lines.append("")
    REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")


def main() -> int:
    if not CSV_PATH.exists() or not CASES_PATH.exists():
        print(f"missing eval data under {EVAL_DIR}", file=sys.stderr)
        return 1

    cases = json.loads(CASES_PATH.read_text(encoding="utf-8"))
    con = ingest_csv(CSV_PATH, con=duckdb.connect(), table="data").con
    llm = build_llm()
    verify_llm = build_llm(verify=True)
    provider = os.getenv("LLM_PROVIDER", "anthropic")
    # Throwaway dir: the pipeline persists a run record per call, irrelevant here.
    records_dir = tempfile.mkdtemp(prefix="veridata_eval_")

    rows: list[dict] = []
    try:
        for i, case in enumerate(cases):
            print(f"[{i + 1}/{len(cases)}] {case['id']}: {case['question']}", flush=True)
            try:
                rows.append(grade_case(case, con, llm, verify_llm, records_dir))
            except Exception as exc:  # noqa: BLE001 — one dead case must not sink the run
                print(f"    ERROR after retries: {exc} — recording 'error', continuing", flush=True)
                rows.append(_error_row(case, exc))
            if i < len(cases) - 1:
                time.sleep(INTER_CASE_DELAY_S)
    finally:
        # Even a partial / interrupted run produces a report. Error cases are
        # excluded from the rate metrics (they never reach compute_metrics).
        graded = [r for r in rows if r["verified_outcome"] != "error"]
        metrics = compute_metrics(graded)
        _print_results(rows, metrics)
        _write_report(
            rows, metrics, provider, getattr(llm, "model", "?"), getattr(verify_llm, "model", "?")
        )
        print(f"\nWrote {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
