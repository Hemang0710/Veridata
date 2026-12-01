from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.auth import get_current_user_id
from app.llm import MockLLM
from app.main import app, get_llm, get_verify_llm

SAMPLE = Path(__file__).parent / "data" / "sample.csv"


@pytest.fixture
def client(tmp_path, monkeypatch, fake_supa):
    monkeypatch.setenv("VERIDATA_RUN_RECORDS_DIR", str(tmp_path))
    # These tests exercise the pipeline, not auth — bypass the token gate.
    app.dependency_overrides[get_current_user_id] = lambda: "test-user"
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def _upload(client):
    with open(SAMPLE, "rb") as f:
        return client.post("/upload", files={"file": ("sample.csv", f, "text/csv")})


def _ask(client, dataset_id, question):
    return client.post("/ask", json={"dataset_id": dataset_id, "question": question})


def test_upload_stores_dataset_and_returns_id(client, fake_supa):
    resp = _upload(client)
    assert resp.status_code == 200
    body = resp.json()
    assert body["dataset_id"]
    assert body["name"] == "sample.csv"
    assert body["row_count"] == 6
    assert {c["name"] for c in body["columns"]} == {"id", "name", "department", "salary"}

    # The CSV bytes landed in storage and a datasets row was inserted for the user.
    assert fake_supa.files, "upload should write the CSV to storage"
    rows = fake_supa.tables["datasets"]
    assert len(rows) == 1
    assert rows[0]["id"] == body["dataset_id"]
    assert rows[0]["user_id"] == "test-user"
    assert rows[0]["storage_path"] == f"test-user/{body['dataset_id']}.csv"


def test_ask_loads_dataset_returns_answer_and_writes_query_run(client, fake_supa):
    app.dependency_overrides[get_llm] = lambda: MockLLM("SELECT count(*) AS n FROM data")
    app.dependency_overrides[get_verify_llm] = lambda: MockLLM(
        responses=["SELECT count(*) AS n FROM data", "VERDICT: yes"]
    )
    dataset_id = _upload(client).json()["dataset_id"]
    resp = _ask(client, dataset_id, "how many rows?")
    assert resp.status_code == 200
    body = resp.json()
    assert body["dataset_id"] == dataset_id
    assert body["sql"] == "SELECT count(*) AS n FROM data"
    assert body["answer"]["rows"] == [[6]]
    assert body["confidence"] == "high"
    assert len(body["trace_id"]) == 32

    runs = fake_supa.tables["query_runs"]
    assert len(runs) == 1
    assert runs[0]["dataset_id"] == dataset_id
    assert runs[0]["user_id"] == "test-user"
    assert runs[0]["question"] == "how many rows?"
    assert runs[0]["confidence"] == 1.0  # "high" -> numeric column


def test_ask_other_users_dataset_returns_404(client):
    dataset_id = _upload(client).json()["dataset_id"]  # owned by test-user
    app.dependency_overrides[get_current_user_id] = lambda: "intruder"
    resp = _ask(client, dataset_id, "how many rows?")
    assert resp.status_code == 404


def test_ask_unknown_dataset_returns_404(client):
    assert _ask(client, "no-such-id", "x").status_code == 404


def test_ask_chartable_result_returns_bar_chart_spec(client):
    sql = (
        "SELECT department, avg(salary) AS avg_salary "
        "FROM data GROUP BY department ORDER BY department"
    )
    app.dependency_overrides[get_llm] = lambda: MockLLM(sql)
    app.dependency_overrides[get_verify_llm] = lambda: MockLLM(responses=[sql, "VERDICT: yes"])
    dataset_id = _upload(client).json()["dataset_id"]
    resp = _ask(client, dataset_id, "average salary by department")
    assert resp.status_code == 200
    chart = resp.json()["chart"]
    assert chart is not None
    assert chart["type"] == "bar"
    assert (chart["x_title"], chart["y_title"]) == ("department", "avg_salary")


def test_ask_guard_rejection_returns_error_and_trace_id(client):
    app.dependency_overrides[get_llm] = lambda: MockLLM("DROP TABLE data")
    app.dependency_overrides[get_verify_llm] = lambda: MockLLM("unused")
    dataset_id = _upload(client).json()["dataset_id"]
    resp = _ask(client, dataset_id, "drop it")
    assert resp.status_code == 400
    detail = resp.json()["detail"]
    assert "rejected" in detail["error"]
    assert detail["sql"] == "DROP TABLE data"
    assert len(detail["trace_id"]) == 32


def test_datasets_lists_only_the_users_rows_newest_first(client, fake_supa):
    fake_supa.tables["datasets"] = [
        {
            "id": "a",
            "user_id": "test-user",
            "name": "old",
            "row_count": 1,
            "created_at": "2026-01-01",
        },
        {
            "id": "b",
            "user_id": "test-user",
            "name": "new",
            "row_count": 2,
            "created_at": "2026-03-01",
        },
        {
            "id": "c",
            "user_id": "other-user",
            "name": "theirs",
            "row_count": 9,
            "created_at": "2026-02-01",
        },
    ]
    rows = client.get("/datasets").json()
    assert [r["id"] for r in rows] == ["b", "a"]  # only test-user's, newest first
    assert all(r["name"] != "theirs" for r in rows)


def test_datasets_empty_returns_empty_list(client):
    assert client.get("/datasets").json() == []


def test_history_lists_only_users_rows_and_filters_by_dataset(client, fake_supa):
    fake_supa.tables["query_runs"] = [
        {
            "id": "1",
            "user_id": "test-user",
            "dataset_id": "a",
            "question": "q-a1",
            "created_at": "2026-01-01",
        },
        {
            "id": "2",
            "user_id": "test-user",
            "dataset_id": "b",
            "question": "q-b1",
            "created_at": "2026-02-01",
        },
        {
            "id": "3",
            "user_id": "test-user",
            "dataset_id": "a",
            "question": "q-a2",
            "created_at": "2026-03-01",
        },
        {
            "id": "4",
            "user_id": "other-user",
            "dataset_id": "a",
            "question": "not-mine",
            "created_at": "2026-04-01",
        },
    ]
    allrows = client.get("/history").json()
    assert [r["id"] for r in allrows] == ["3", "2", "1"]  # only test-user's, newest first
    assert all(r["question"] != "not-mine" for r in allrows)

    filtered = client.get("/history", params={"dataset_id": "a"}).json()
    assert [r["id"] for r in filtered] == ["3", "1"]  # dataset a only, newest first
