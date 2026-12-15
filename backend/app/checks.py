"""Deterministic verification checks — pure, no model call (spec 002 task 1).

Each check is a small pure function returning a CheckResult(name, passed, detail).
They run before the LLM judge and gate it: if a cheap check already shows the
answer is untrustworthy, the verifier skips the expensive model call (spec key
decision). The alternate query for the consistency check is generated and run by
the verifier and passed in here — these functions never call a model themselves.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from .executor import QueryResult

# The consistency check passes but could not actually corroborate the number
# (the answer isn't numeric). The verifier maps this to medium confidence.
CONSISTENCY_NOT_COMPARABLE = "no numeric headline to cross-check"

# The alternate cross-check query itself could not be evaluated (bad SQL, guard
# rejection, execution error, or none produced). That is "could not corroborate",
# NOT a disagreement — the verifier maps it to medium, not an abstain.
CONSISTENCY_COULD_NOT_CORROBORATE = "could not corroborate"


@dataclass
class CheckResult:
    name: str
    passed: bool
    detail: str


def check_sql_executed(error: str | None) -> CheckResult:
    """Pass unless the primary query raised. `error` is the exception text, or None."""
    if error:
        return CheckResult("sql_executed", False, f"query failed: {error}")
    return CheckResult("sql_executed", True, "query executed without error")


def _all_null(result: QueryResult) -> bool:
    """A single-row result whose every cell is NULL — an empty aggregate as a row."""
    return len(result.rows) == 1 and all(cell is None for cell in result.rows[0])


def check_result_shape(result: QueryResult) -> CheckResult:
    """Fail on an unexpectedly empty result or an all-null single-row aggregate."""
    if result.row_count == 0:
        return CheckResult("result_shape", False, "result is empty (0 rows)")
    if _all_null(result):
        return CheckResult("result_shape", False, "aggregate is all-null (no rows matched)")
    return CheckResult("result_shape", True, f"{result.row_count} row(s)")


def _scalar_number(result: QueryResult) -> float | None:
    """The single headline number of a SCALAR result, or None.

    A scalar is one row carrying exactly one numeric value — e.g. `SELECT
    avg(salary)` or `COUNT(*)`. A multi-row result (a GROUP BY) or a row holding
    several numbers has no single headline to cross-check, so this returns None.
    Numeric covers int, float, and Decimal (DuckDB returns BIGINT as int, DOUBLE
    as float, DECIMAL as Decimal). Bools are ints in Python but are not a measure,
    so they don't count.
    """
    if result.row_count != 1:
        return None
    numbers = [
        float(cell)
        for cell in result.rows[0]
        if isinstance(cell, (int, float, Decimal)) and not isinstance(cell, bool)
    ]
    return numbers[0] if len(numbers) == 1 else None


def check_consistency(
    primary: QueryResult,
    alt: QueryResult | None,
    alt_error: str | None,
    tolerance: float = 0.01,
) -> CheckResult:
    """Compare the primary result's headline number against an alternate query's.

    The headline comparison only applies to a SINGLE SCALAR result (one row, one
    number). A mismatch beyond tolerance there is a strong low-confidence signal.
    Everything else passes through to (at most) medium confidence, never an
    abstain: a multi-row result (e.g. GROUP BY) has no single number to compare
    and is "could not corroborate"; a non-numeric scalar (e.g. a name) is "not
    comparable"; an alt query that couldn't be evaluated is "could not
    corroborate". Only a scalar whose alt number disagrees is a real failure.
    """
    if alt_error:
        return CheckResult("consistency", True, f"{CONSISTENCY_COULD_NOT_CORROBORATE}: {alt_error}")
    if alt is None:
        return CheckResult(
            "consistency",
            True,
            f"{CONSISTENCY_COULD_NOT_CORROBORATE}: no alternate query produced",
        )
    if primary.row_count != 1:
        # Multi-row (grouped) answer: comparing one row's number across two
        # queries is invalid — different rows, different numbers. Don't compare,
        # don't abstain; the judge remains the trust signal for this answer.
        return CheckResult(
            "consistency",
            True,
            f"{CONSISTENCY_COULD_NOT_CORROBORATE}: multi-row result "
            f"({primary.row_count} rows), no single headline number",
        )
    a = _scalar_number(primary)
    b = _scalar_number(alt)
    if a is None or b is None:
        return CheckResult("consistency", True, CONSISTENCY_NOT_COMPARABLE)
    if abs(a - b) <= tolerance:
        return CheckResult("consistency", True, f"headline numbers match ({a})")
    return CheckResult("consistency", False, f"headline numbers differ ({a} vs {b})")
