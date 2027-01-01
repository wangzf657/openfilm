"""C7: the command confirm table (app/confirm.py) and its gate in the sandbox's execute.

The gate's resume is /answer's Command(resume=...): `allow` runs the command, anything else skips
it with a word to the model. Outside a turn's graph (a direct call, a test) nobody can be asked,
so the command runs free — the same rules as the person's browser session, decided in
docs/phase1/c7-rules.zh-CN.md.
"""
import os

import pytest

from app.confirm import needs_confirm
from app.main import _question_event
from app.sandbox import WorkspaceSandbox


def test_the_film_s_tools_run_free():
    for free in ["openfilm film make 1", "ffmpeg -i a.mp4 b.mp4", "ffprobe a.mp4",
                 "python3 -c \"print('x')\"", "node script.js", "git status", "git add -A",
                 "ls assets", "cat note.txt", "npm run build"]:
        assert needs_confirm(free) is None, free


def test_the_table_holds_the_network_installs_and_the_machine():
    assert needs_confirm("curl https://example.com") == "curl"
    assert needs_confirm('bash -c "curl -s example.com"') == "curl"  # inside a bash -c too
    assert needs_confirm("ffmpeg -i a.mp4 out.mp4 && ping 127.0.0.1") == "ping"  # the second half too
    assert needs_confirm("pip install requests") == "pip install"
    assert needs_confirm("uv pip install rich") == "pip install"  # caught at `pip install`
    assert needs_confirm("npm i left-pad") == "npm i"
    assert needs_confirm("pnpm dlx some-tool") == "pnpm dlx"
    assert needs_confirm("npx some-tool") == "npx"
    assert needs_confirm("git push origin main") == "git push"
    assert needs_confirm("reg query HKLM\\Software") == "reg"
    assert needs_confirm("taskkill /F /IM ffmpeg.exe") == "taskkill"


def test_a_permission_interrupt_is_the_chat_s_card():
    class Asked:  # the shape of langgraph's Interrupt
        id = "perm-1"
        value = {"permission": {"title": "curl https://example.com", "reason": "curl"}}

    event = _question_event(Asked())
    assert event["kind"] == "permission"
    assert event["requestId"] == "perm-1"
    assert event["params"]["title"].startswith("[curl]")
    assert [o["optionId"] for o in event["params"]["options"]] == ["allow", "deny"]
    assert event["params"]["options"][0]["kind"] == "allow_once"


def test_ask_person_s_envelope_gives_the_question_not_the_json():
    """The HITL middleware's envelope ({'action_requests': [...]}) is not what a person reads:
    the card takes ask_person's question out of args (W37's b8 probe — the card showed str(dict))."""
    class Asked:
        id = "ask-1"
        value = {"action_requests": [{"name": "ask_person", "args": {"question": "成片要横屏还是竖屏？"}}]}

    event = _question_event(Asked())
    assert event["kind"] == "question"
    assert event["requestId"] == "ask-1"
    assert event["message"] == "成片要横屏还是竖屏？"
    assert event["questions"][0]["question"] == "成片要横屏还是竖屏？"


def test_a_question_left_whole_stays_whole():
    """An interrupt whose value is already a plain string (or carries nothing readable) goes as it is."""

    class Asked:
        id = "ask-2"
        value = "一句人话"

    event = _question_event(Asked())
    assert event["message"] == "一句人话"


def test_outside_a_turn_the_gate_lets_the_command_run(tmp_path):
    box = WorkspaceSandbox(str(tmp_path))
    said = box.execute("ping -n 1 127.0.0.1" if os.name == "nt" else "ping -c 1 127.0.0.1")
    assert said.exit_code == 0, said.output


def _confirm_graph(box):
    from langgraph.checkpoint.memory import InMemorySaver
    from langgraph.graph import END, START, MessagesState, StateGraph

    def run(state):
        said = box.execute("ping -n 1 127.0.0.1" if os.name == "nt" else "ping -c 1 127.0.0.1")
        return {"messages": [f"{said.exit_code}: {said.output}"]}

    graph = StateGraph(MessagesState)
    graph.add_node("run", run)
    graph.add_edge(START, "run")
    graph.add_edge("run", END)
    return graph.compile(checkpointer=InMemorySaver())


@pytest.mark.parametrize("answer,code", [("allow", 0), ("deny", 126)])
def test_in_a_graph_the_command_stops_and_the_answer_runs_or_skips_it(tmp_path, answer, code):
    from langgraph.types import Command

    graph = _confirm_graph(WorkspaceSandbox(str(tmp_path)))
    config = {"configurable": {"thread_id": f"c7-{answer}"}}
    events = list(graph.stream({"messages": ["go"]}, config, stream_mode="updates"))
    asked = [chunk["__interrupt__"] for chunk in events if isinstance(chunk, dict) and "__interrupt__" in chunk]
    assert asked, f"the turn should stop at the table's rule: {events}"
    assert asked[0][0].value["permission"]["reason"] == "ping"
    after = [chunk for chunk in graph.stream(Command(resume=answer), config, stream_mode="updates")]
    text = str(after)
    assert f"{code}:" in text, text
    if answer == "deny":
        assert "did not allow" in text
