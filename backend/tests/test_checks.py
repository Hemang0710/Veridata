from decimal import Decimal

from app.checks import (
    CONSISTENCY_COULD_NOT_CORROBORATE,
    CONSISTENCY_NOT_COMPARABLE,
    check_consistency,
    check_result_shape,
    check_sql_executed,
)
from app.executor import QueryResult


def _qr(rows, columns=("n",)):
    return QueryResult(columns=list(columns), rows=rows, row_count=len(rows))


def test_sql_executed():
    assert check_sql_executed(None).passed
    failed = check_sql_executed("Binder Error: column foo does not exist")
    assert not failed.passed
    assert "foo" in failed.detail


def test_result_shape_fails_on_empty():
    assert not check_result_shape(_qr([])).passed


def test_result_shape_fails_on_all_null_aggregate():
    assert not check_result_shape(_qr([(None,)])).passed
    assert not check_result_shape(_qr([(None, None)], columns=("a", "b"))).passed


def test_result_shape_passes_on_normal_results():
    assert check_result_shape(_qr([(6,)])).passed
    assert check_result_shape(_qr([(1,), (2,)])).passed  # multi-row
    assert check_result_shape(_qr([(0,)])).passed  # zero is a real answer, not empty


def test_consistency_matches_within_tolerance():
    assert check_consistency(_qr([(6,)]), _qr([(6.004,)]), None).passed


def test_consistency_cross_checks_integer_scalar():
    # A plain COUNT(*) returns an int, not a float. It must be treated as a
    # headline number and cross-checked (→ can earn "high"), not fall through to
    # "not comparable" / medium.
    r = check_consistency(_qr([(12,)]), _qr([(12,)]), None)
    assert r.passed
    assert r.detail != CONSISTENCY_NOT_COMPARABLE and "match" in r.detail


def test_consistency_cross_checks_decimal_scalar():
    # DuckDB returns DECIMAL columns as Decimal; it must count as numeric too.
    r = check_consistency(_qr([(Decimal("12"),)]), _qr([(12,)]), None)
    assert r.passed
    assert r.detail != CONSISTENCY_NOT_COMPARABLE and "match" in r.detail


def test_consistency_fails_on_mismatch():
    r = check_consistency(_qr([(6,)]), _qr([(8,)]), None)
    assert not r.passed
    assert "6" in r.detail and "8" in r.detail


def test_consistency_could_not_corroborate_on_alt_error_or_missing():
    # An alt query that can't be evaluated is NOT a disagreement — it passes as
    # "could not corroborate" so the verifier maps it to medium, not an abstain.
    errored = check_consistency(_qr([(6,)]), None, "Binder Error")
    assert errored.passed
    assert errored.detail.startswith(CONSISTENCY_COULD_NOT_CORROBORATE)
    missing = check_consistency(_qr([(6,)]), None, None)
    assert missing.passed
    assert missing.detail.startswith(CONSISTENCY_COULD_NOT_CORROBORATE)


def test_consistency_not_comparable_for_non_numeric_answer():
    r = check_consistency(_qr([("Carol",)]), _qr([("Carol",)]), None)
    assert r.passed
    assert r.detail == CONSISTENCY_NOT_COMPARABLE


def test_consistency_multirow_is_could_not_corroborate_not_a_mismatch():
    # The reported bug: a GROUP BY returns several rows, each a different number.
    # Comparing one "headline" across two queries is invalid, so it must pass as
    # "could not corroborate" (medium), NOT fail as a disagreement (abstain) —
    # even when the two queries order their rows differently.
    primary = _qr([("Eng", 73666.66), ("Sales", 96833.58)], columns=("dept", "avg_salary"))
    alt = _qr([("Sales", 96833.58), ("Eng", 73666.66)], columns=("dept", "avg_salary"))
    r = check_consistency(primary, alt, None)
    assert r.passed
    assert r.detail.startswith(CONSISTENCY_COULD_NOT_CORROBORATE)


def test_consistency_ignores_bools_as_headline():
    # a leading bool must not count as the headline number
    r = check_consistency(
        _qr([(True, 6)], columns=("flag", "n")), _qr([(False, 6)], columns=("flag", "n")), None
    )
    assert r.passed and "match" in r.detail
