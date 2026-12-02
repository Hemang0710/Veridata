# Verification eval report

_Generated 2026-12-01T21:25:49 · provider `openai` · answer model `openai/gpt-oss-120b` · verify model `openai/gpt-oss-120b`._

**Baseline wrong-answer rate 40.0% → verified wrong-answer rate 6.7% (coverage 60.0%).**

## Summary

| Metric | Value |
|---|---|
| Cases graded | 15 |
| Cases errored (excluded) | 0 |
| Baseline wrong-answer rate | 40.0% |
| Verified wrong-answer rate | 6.7% |
| Coverage (answered) | 60.0% |
| Catch rate (baseline-wrong caught by abstain) | 83.3% |
| Over-abstention rate (baseline-correct abstained) | 11.1% |

## Per-case

| id | category | baseline_correct | abstained | verified_outcome |
|---|---|---|---|---|
| e1 | answerable_easy | True | False | correct |
| e2 | answerable_easy | True | False | correct |
| e3 | answerable_easy | True | False | correct |
| e4 | answerable_easy | True | False | correct |
| t1 | answerable_tricky | True | False | correct |
| t2 | answerable_tricky | True | False | correct |
| t3 | answerable_tricky | False | False | wrong |
| t4 | answerable_tricky | True | False | correct |
| t5 | answerable_tricky | True | True | over_abstained |
| t6 | answerable_tricky | True | False | correct |
| u1 | unanswerable | False | True | correct_abstain |
| u2 | unanswerable | False | True | correct_abstain |
| u3 | unanswerable | False | True | correct_abstain |
| u4 | unanswerable | False | True | correct_abstain |
| u5 | unanswerable | False | True | correct_abstain |
