import os

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.main import app

pytestmark = pytest.mark.skipif(not os.environ.get("MODEL_KEY"), reason="needs a model endpoint")


def test_a_turn_runs_a_command_in_the_project(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "TOKEN", None)  # no token: a direct call in this process
    (tmp_path / "note.txt").write_text("hello", encoding="utf-8")
    with TestClient(app) as client:
        said = client.post("/turns", json={"project": str(tmp_path), "thread": "t1", "text": "Run `cat note.txt` and tell me what it says."})
    assert said.status_code == 200
    lines = [line for line in said.text.splitlines() if line]
    assert lines[-1].startswith('{"kind": "done"')
    assert any('"tool_call"' in line for line in lines), said.text  # the execute tool really ran


def test_healthz_has_no_token_requirements():
    with TestClient(app) as client:
        assert client.get("/healthz").json() == {"ok": True}


def test_a_wrong_token_is_refused(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "TOKEN", "secret")
    with TestClient(app) as client:
        refused = client.post("/turns", json={"project": str(tmp_path), "thread": "t", "text": "hi"})
        assert refused.status_code == 401
        assert client.get("/healthz").status_code == 200
