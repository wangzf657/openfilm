import json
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


def test_a_thread_survives_a_restart(tmp_path, monkeypatch):
    # W3-6: the conversation lives past a restart of this service — the registry (thread → project,
    # turn session) comes off the disk, the messages off the SQLite checkpoint.
    import json
    import app.main as main
    monkeypatch.setattr(main, "TOKEN", None)
    monkeypatch.setenv("OPENFILM_AGENT_HOME", str(tmp_path))
    (tmp_path / "note.txt").write_text("hello", encoding="utf-8")
    with TestClient(app) as client:
        said = client.post("/turns", json={"project": str(tmp_path), "thread": "rs1", "text": "Run `cat note.txt` and tell me what it says."})
        assert said.status_code == 200
        kept = json.loads((tmp_path / "threads.json").read_text(encoding="utf-8"))
        assert kept["rs1"]["project"] == str(tmp_path)
        assert kept["rs1"]["session"]
    main.THREADS.clear()  # the process "restarted"
    with TestClient(app) as client:
        # the thread is known again (its project and session from the disk), so an answer resumes it
        known = main._known("rs1")
        assert known and known["project"] == str(tmp_path) and known["session"]
        client.post("/cancel", json={"thread": "rs1"})


def test_the_model_log_lands_beside_the_turns_journal(tmp_path, monkeypatch):
    import app.main as main
    good = main._model_log(str(tmp_path), "t-1")
    assert good is not None and good.name == "t-1.model.jsonl" and good.parent == tmp_path / ".openfilm" / "logs"
    assert main._model_log(str(tmp_path), "../escape") is None
    assert main._model_log(str(tmp_path), None) is None


def test_ask_answers_once_without_tools(tmp_path, monkeypatch):
    # W2-8: Studio's own work (a translation) is one question, one text answer, no project files.
    monkeypatch.setattr(main, "TOKEN", None)
    with TestClient(app) as client:
        said = client.post("/ask", json={"text": "Answer in one short sentence: what is 1+1?"})
        assert said.status_code == 200
        events = [json.loads(line) for line in said.text.splitlines() if line.strip()]
        assert events[-1]["kind"] == "done"
        text = "".join(e.get("text", "") for e in events if e["kind"] == "text")
        assert text.strip()
