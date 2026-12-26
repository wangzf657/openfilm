import pytest

from app.sandbox import WorkspaceSandbox


def test_execute_runs_in_the_project(tmp_path):
    (tmp_path / "film.html").write_text("<!doctype html>", encoding="utf-8")
    done = WorkspaceSandbox(str(tmp_path)).execute('node -e "console.log(process.cwd())" && ls')
    assert done.exit_code == 0
    assert str(tmp_path) in done.output and "film.html" in done.output


def test_paths_cannot_leave_the_project(tmp_path):
    box = WorkspaceSandbox(str(tmp_path))
    assert box.real("/film.html") == (tmp_path / "film.html").resolve()
    assert box.real(str(tmp_path / "film.html")) == (tmp_path / "film.html").resolve()
    with pytest.raises(PermissionError):
        box.real("../../outside.txt")
    assert box.download_files(["/../outside.txt"])[0].error


def test_the_model_key_is_not_in_the_command_environment(tmp_path, monkeypatch):
    monkeypatch.setenv("MODEL_KEY", "sk-test")
    monkeypatch.setenv("OPENFILM_AGENT", "app:t1")
    out = WorkspaceSandbox(str(tmp_path)).execute("env")
    assert out.exit_code == 0
    assert "sk-test" not in out.output
    assert "OPENFILM_AGENT=app:t1" in out.output


def test_a_stuck_command_is_stopped(tmp_path):
    done = WorkspaceSandbox(str(tmp_path), timeout=1).execute("sleep 30")
    assert done.exit_code == 124


def test_upload_and_download_stay_inside(tmp_path):
    box = WorkspaceSandbox(str(tmp_path))
    said = box.upload_files([("/notes/a.txt", b"hello")])
    assert said[0].error is None
    assert (tmp_path / "notes" / "a.txt").read_bytes() == b"hello"
    back = box.download_files(["/notes/a.txt"])
    assert back[0].content == b"hello"


def test_the_openfilm_command_is_on_the_command_path(tmp_path):
    # A1: the skills' commands read as written (`openfilm …`), so `openfilm --version` must run.
    done = WorkspaceSandbox(str(tmp_path)).execute("openfilm --version")
    assert done.exit_code == 0, done.output
    assert done.output.strip() != ""
