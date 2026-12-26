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


def test_a_pipe_keeps_the_failing_exit_code(tmp_path):
    # A2 #4: `false | true` used to come out as exit 0 (the pipe swallowed the failure).
    done = WorkspaceSandbox(str(tmp_path)).execute("false | true")
    assert done.exit_code != 0, done.output


def test_stop_running_kills_the_command(tmp_path):
    # A2 #3: a cancelled turn's command dies (the whole tree), it does not run to its end.
    import threading
    box = WorkspaceSandbox(str(tmp_path), timeout=120)
    said = {}

    def run():
        said["done"] = box.execute("sleep 60")

    worker = threading.Thread(target=run)
    worker.start()
    threading.Event().wait(1.0)
    box.stop_running()
    worker.join(timeout=15)
    assert not worker.is_alive()
    assert said["done"].exit_code == 124, said["done"].output


def test_the_file_tools_read_through_python3(tmp_path):
    # deepagents' read/write/edit run python3 in the command environment; the sandbox must provide it.
    (tmp_path / "note.txt").write_text("hello", encoding="utf-8")
    box = WorkspaceSandbox(str(tmp_path))
    said = box.read("/note.txt")
    assert said.error is None, said.error
    assert said.file_data and "hello" in said.file_data["content"]


def test_a_git_bash_absolute_path_names_the_same_file_inside_the_project(tmp_path):
    # the shell takes /d/… (Git Bash converts it); the file tools must take it too, inside the project
    box = WorkspaceSandbox(str(tmp_path))
    (tmp_path / "film.html").write_text("<!doctype html>", encoding="utf-8")
    drive = str(tmp_path)[:2].lower()  # e.g. 'd:'
    msys = f"/{drive[0]}{tmp_path.as_posix()[2:]}/film.html"
    assert box.real(msys) == (tmp_path / "film.html").resolve()
    said = box.read(msys)
    assert said.error is None and said.file_data and "<!doctype html>" in said.file_data["content"]
    with pytest.raises(PermissionError):
        box.real("/d/somewhere/else/film.html")
