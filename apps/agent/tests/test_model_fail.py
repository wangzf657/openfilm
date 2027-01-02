"""The model dies mid-turn (handoff 4.5 #2): the turn must end as one error event the page can
show — not a dropped stream, not a busy thread — and the thread must be free for the next message.
A local stub speaks the OpenAI streaming shape: it cuts the connection after a few chunks, until the
test turns it off; no model key and no network take part."""
from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient


class Stub:
    """One OpenAI-shaped endpoint. `cut`: every chat completion is a few chunks, then the socket is
    gone (worse than a clean 500 mid-stream: the client sees a truncated body). `script`: one entry
    per chat completion, each a dict — `delay` seconds before it answers, `kind` of answer:
    'tool' (`name`, `args`), 'text' (`words`), 'cut' (dies mid-stream); missing entries answer
    'Hello there' and finish."""

    def __init__(self) -> None:
        self.cut = False
        self.script: list[dict] = []
        self.hits = 0

    def serve(self) -> None:
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:  # noqa: N802 - the base class's name
                outer.hits += 1
                import time

                length = int(self.headers.get("content-length", "0"))
                self.rfile.read(length)
                self.send_response(200)
                self.send_header("content-type", "text/event-stream")
                self.send_header("cache-control", "no-store")
                self.send_header("transfer-encoding", "chunked")
                self.end_headers()

                def chunk(delta: dict, finish: str | None = None) -> None:
                    said = {"id": "stub", "object": "chat.completion.chunk", "created": 0, "model": "stub",
                            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
                    payload = b"data: " + json.dumps(said).encode() + b"\r\n\r\n"
                    self.wfile.write(f"{len(payload):x}\r\n".encode() + payload + b"\r\n\r\n")
                    self.wfile.flush()

                step = outer.script[outer.hits - 1] if outer.hits <= len(outer.script) else {}
                cut = outer.cut or step.get("kind") == "cut"
                if step.get("delay"):
                    time.sleep(step["delay"])
                if cut:
                    chunk("Hel")
                    chunk("lo")
                    self.wfile.flush()
                    try:
                        self.connection.close()  # mid-stream, no [DONE]: the client's stream dies
                    except OSError:
                        pass
                    return
                if step.get("kind") == "tool":
                    chunk({"tool_calls": [{"index": 0, "id": f"c{outer.hits}", "type": "function",
                                           "function": {"name": step["name"], "arguments": step["args"]}}]})
                    chunk({}, "tool_calls")
                else:
                    words = step.get("words", "Hello there")
                    chunk({"content": words[: len(words) // 2] or "Hel"})
                    chunk({"content": words[len(words) // 2:] or "lo"})
                    chunk({}, "stop")
                self.wfile.write(b"0\r\n\r\n")
                self.wfile.flush()

            def log_message(self, *args: object) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture()
def stub(monkeypatch):
    one = Stub()
    one.serve()
    monkeypatch.setenv("MODEL", "stub")
    monkeypatch.setenv("MODEL_BASE_URL", f"http://127.0.0.1:{one.port}/v1")
    monkeypatch.setenv("MODEL_KEY", "stub-key")
    yield one
    one.close()


def test_a_model_that_dies_mid_turn_ends_the_turn_cleanly(tmp_path, monkeypatch, stub):
    import app.main as main
    from app.main import app

    monkeypatch.setattr(main, "TOKEN", None)
    monkeypatch.setenv("OPENFILM_AGENT_HOME", str(tmp_path / "agent-home"))
    (tmp_path / "note.txt").write_text("hello", encoding="utf-8")
    events: list[dict] = []
    with TestClient(app) as client:
        stub.cut = True
        said = client.post("/turns", json={"project": str(tmp_path), "thread": "stub-1", "text": "Say hello."})
        assert said.status_code == 200
        events = [json.loads(line) for line in said.text.splitlines() if line.strip()]
        kinds = [event["kind"] for event in events]
        assert "error" in kinds, kinds  # one error event, said clearly — not a dropped stream
        assert "done" not in kinds, kinds  # and no fake completion (W34's rule)
        error = next(event for event in events if event["kind"] == "error")
        assert error["error"].strip(), error
        assert "stub-1" not in main.THREADS, "the thread is released for the next message"

        # the next message on the same thread runs when the model is back
        stub.cut = False
        again = client.post("/turns", json={"project": str(tmp_path), "thread": "stub-1", "text": "And again."})
        assert again.status_code == 200
        more = [json.loads(line) for line in again.text.splitlines() if line.strip()]
        assert more[-1]["kind"] == "done" and more[-1]["ok"], more
        text = "".join(event.get("text", "") for event in more if event["kind"] == "text")
        assert "Hello there" in text, text


async def _race_two_turns(app, project: str) -> tuple[list[dict], list[dict]]:
    """Two turns posted to one thread while the first is mid-flight (its model call stalls two
    seconds, then asks for a three-second command): both streams read as they come."""
    import asyncio

    import httpx

    async def read_stream(resp) -> list[dict]:
        return [json.loads(line) for line in (await resp.aread()).decode().splitlines() if line.strip()]

    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as client:
            first = asyncio.create_task(client.post("/turns", json={"project": project, "thread": "race", "text": "run sleep"}, timeout=60))
            await asyncio.sleep(1.0)  # the first turn is mid-flight now (its model call is stalled)
            second = asyncio.create_task(client.post("/turns", json={"project": project, "thread": "race", "text": "second message"}, timeout=60))
            r1, r2 = await asyncio.gather(first, second)
            assert r1.status_code == 200 and r2.status_code == 200
            return await asyncio.gather(read_stream(r1), read_stream(r2))


def test_two_messages_racing_one_thread_neither_is_lost(tmp_path, monkeypatch, stub):
    """Handoff 4.5 #4: a second message on the same thread while one runs (two tabs, or a send that
    slips past the page's queue) — neither is lost, neither is duplicated, each turn has its own
    sandbox, and both threads are released at the end. The stub's first call stalls two seconds and
    asks for a three-second sleep, so the two turns really overlap."""
    import asyncio

    import app.main as main
    from app.main import app

    monkeypatch.setattr(main, "TOKEN", None)
    monkeypatch.setenv("OPENFILM_AGENT_HOME", str(tmp_path / "agent-home"))
    # call 1: turn 1's first model call stalls, then asks for the three-second sleep; call 2 (taken
    # while turn 1 is mid-command) is turn 2's answer; call 3 wraps turn 1 up after its tool result
    stub.script = [{"delay": 2.0, "kind": "tool", "name": "execute", "args": '{"command": "sleep 3"}'},
                   {"kind": "text", "words": "second answer"},
                   {"kind": "text", "words": "first wraps up"}]

    async def run():
        return await _race_two_turns(app, str(tmp_path))

    (first, second) = asyncio.run(run())
    assert any(event["kind"] == "tool_call" for event in first), [e["kind"] for e in first]
    assert first[-1]["kind"] == "done" and first[-1]["ok"], first
    assert second[-1]["kind"] == "done" and second[-1]["ok"], second
    text = "".join(event.get("text", "") for event in second if event["kind"] == "text")
    assert "second answer" in text, second  # the second message's own answer, not the first's
    assert "race" not in main.THREADS, "both threads are released"
