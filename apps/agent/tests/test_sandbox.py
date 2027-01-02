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


def test_the_long_helpers_glob_and_grep_run_whole(tmp_path):
    # deepagents' glob and grep helpers are 12 KB of Python handed to `python3 -c "…"`. Git Bash takes about
    # 8 KB of a command line and cuts the rest, so on Windows every glob and grep ended in a quoting error
    # (2027-01-01): the agent then looked for its files with ls and shell commands alone.
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "look.png").write_text("a still to look at", encoding="utf-8")
    box = WorkspaceSandbox(str(tmp_path))
    found = box.glob("**/look.png")
    assert found.error is None, found.error
    # under the project's folder, not the drive's root (the library puts "/" before any search root)
    assert [m["path"] for m in found.matches] == ["/assets/look.png"]
    hit = box.grep("still to look")
    assert hit.error is None, hit.error
    assert len(hit.matches) == 1 and "look.png" in hit.matches[0]["path"]


def test_the_async_file_tools_the_service_calls_see_the_project(tmp_path):
    # The service runs the graph with astream, so aread/als/aglob/agrep/aedit/awrite are what it calls. The
    # library's own ones take `/x` as the drive's root x on Windows: read and edit found nothing, ls listed
    # the drive, glob walked it — through every night walk so far (2027-01-01).
    import asyncio
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "look.png").write_text("a still to look at", encoding="utf-8")
    (tmp_path / "note.txt").write_text("hello", encoding="utf-8")
    box = WorkspaceSandbox(str(tmp_path))

    async def run():
        said = await box.aread("/note.txt")
        assert said.error is None, said.error
        assert "hello" in said.file_data["content"]
        listing = await box.als("/")
        assert listing.error is None, listing.error
        assert "assets" in str(listing.entries) and "note.txt" in str(listing.entries)
        found = await box.aglob("**/look.png")
        assert found.error is None, found.error
        assert [m["path"] for m in found.matches] == ["/assets/look.png"]
        hit = await box.agrep("still to look")
        assert hit.error is None, hit.error
        assert len(hit.matches) == 1
        edited = await box.aedit("/note.txt", "hello", "hello again")
        assert edited.error is None, edited.error
        assert (tmp_path / "note.txt").read_text(encoding="utf-8") == "hello again"
        wrote = await box.awrite("/notes/a.txt", "new")
        assert wrote.error is None, wrote.error
        assert (tmp_path / "notes" / "a.txt").read_text(encoding="utf-8") == "new"

    asyncio.run(run())


def test_the_file_tools_refuse_a_path_outside_the_project(tmp_path):
    # `/x` is x inside the project and nothing else: a helper handed a path outside used to read it
    # (2027-01-01). The tools say no, in a thread or out of one, and leave the file as it was.
    import asyncio
    project = tmp_path / "project"
    project.mkdir()
    outside = tmp_path / "outside.txt"
    outside.write_text("a secret outside the project", encoding="utf-8")
    box = WorkspaceSandbox(str(project))
    for said in (box.read(str(outside)), box.ls(str(tmp_path)), box.grep("secret", str(tmp_path)),
                 box.glob("*.txt", str(tmp_path)), box.read("/../outside.txt")):
        assert said.error and "outside the project" in said.error, said
    edited = box.edit(str(outside), "secret", "public")
    assert edited.error and outside.read_text(encoding="utf-8") == "a secret outside the project"
    wrote = box.write("/../written-outside.txt", "no")
    assert wrote.error and not (tmp_path / "written-outside.txt").exists()

    async def run():
        said = await box.aread(str(outside))
        assert said.error and "outside the project" in said.error
        found = await box.aglob("*.txt", str(tmp_path))
        assert found.error and "outside the project" in found.error

    asyncio.run(run())


def test_a_command_longer_than_any_command_line_runs_whole(tmp_path):
    # the same limit, for a command of the agent's own: it is handed to bash as a script file instead
    filler = "# " + "x" * 12_000
    done = WorkspaceSandbox(str(tmp_path)).execute(f'printf "begin\\n"\n{filler}\nprintf "end\\n"')
    assert done.exit_code == 0, done.output
    assert done.output.strip().splitlines() == ["begin", "end"]


def test_an_image_comes_back_whole_and_a_shell_command_keeps_its_bound(tmp_path):
    # the read helper answers an image as base64, up to 500 KB by the library's own bound; the shell's
    # 60,000-character bound cut the head off that line, and the parser saw base64 where JSON should be
    # (2027-01-01: the smoke's look at a 65 KB frame failed this way)
    import base64
    picture = bytes(range(256)) * 260  # 66,560 bytes: past the old bound as base64 (88,000 characters)
    (tmp_path / "frame.png").write_bytes(picture)
    box = WorkspaceSandbox(str(tmp_path))
    said = box.read("/frame.png")
    assert said.error is None, said.error
    assert said.file_data["encoding"] == "base64" and base64.b64decode(said.file_data["content"]) == picture
    loud = box.execute("python3 -c \"print('x' * 100_000)\"")
    assert loud.exit_code == 0 and loud.truncated and len(loud.output) == box.max_output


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


def test_the_middleware_gate_takes_a_windows_absolute_path_inside_the_project(tmp_path):
    """The middleware validates every path before the backend: the library's validate_path refused
    every drive path, and the model gives the project's real path (2027-01-02 smoke: two failed
    write_file calls). Inside a served project it becomes its virtual form; outside it is refused."""
    from app.sandbox import _validate_path as validate_path

    box = WorkspaceSandbox(str(tmp_path))  # its root is what the gate translates against
    (tmp_path / "title.html").write_text("<!doctype html>", encoding="utf-8")
    assert validate_path(str(tmp_path / "title.html")) == "/title.html"
    assert validate_path(str(tmp_path)) == "/"
    # Windows compares without case: the model may spell the drive either way
    assert validate_path(str(tmp_path).upper() + "\\" + "title.html") == "/title.html"
    # the first spelling the tools already took, and the refusals, keep their old behavior
    assert validate_path("title.html") == "/title.html"
    assert validate_path("/title.html") == "/title.html"
    with pytest.raises(ValueError):
        validate_path("D:\\somewhere\\else\\title.html" if str(tmp_path)[:2].upper() == "D:" else "C:\\somewhere\\else\\title.html")
    with pytest.raises(ValueError):
        validate_path(str(tmp_path / "..\\outside.txt"))
    with pytest.raises(ValueError):
        validate_path("title.html\0x")


def test_the_file_tools_take_the_project_s_real_windows_path(tmp_path):
    box = WorkspaceSandbox(str(tmp_path))
    said = box.write(str(tmp_path / "title.html"), "<!doctype html>")
    assert said.error is None, said
    assert (tmp_path / "title.html").read_text(encoding="utf-8") == "<!doctype html>"
    read = box.read(str(tmp_path / "title.html"))
    assert read.error is None and read.file_data and "<!doctype html>" in read.file_data["content"]


def test_names_with_spaces_and_chinese_name_the_same_file(tmp_path):
    """The walkthrough and the evals build `demo 13` and `未命名 3`: a space or a CJK word in a name
    must not change what a path names — through the gate, the tools and a glob (handoff 4.5 #1)."""
    from app.sandbox import _validate_path as validate_path

    for name in ("demo 13", "未命名 3"):
        project = tmp_path / name
        project.mkdir()
        box = WorkspaceSandbox(str(project))
        (project / "a b.txt").write_text("space", encoding="utf-8")
        (project / "中文名.txt").write_text("chinese", encoding="utf-8")
        (project / "sub folder").mkdir()
        (project / "sub folder" / "inner.txt").write_text("inner", encoding="utf-8")
        assert validate_path(str(project / "a b.txt")) == "/a b.txt", name
        assert validate_path(str(project / "中文名.txt")) == "/中文名.txt", name
        for said in (box.read("/a b.txt"), box.read(str(project / "中文名.txt")), box.read("/中文名.txt")):
            assert said.error is None, (name, said.error)
            assert "space" in said.file_data["content"] or "chinese" in said.file_data["content"]
        found = box.glob("**/*.txt")
        assert found.error is None, (name, found.error)
        assert sorted(m["path"] for m in found.matches) == sorted(["/a b.txt", "/中文名.txt", "/sub folder/inner.txt"]), (name, found.matches)
        wrote = box.write("/笔记 2.txt", "kept")
        assert wrote.error is None, (name, wrote.error)
        assert (project / "笔记 2.txt").read_text(encoding="utf-8") == "kept"


def test_a_path_of_two_hundred_and_fifty_five_characters_names_the_same_file(tmp_path):
    """A project beside deep folders builds long paths: one under Windows' 260 limit must survive the
    gate and the tools. Over 260 is this machine's system-wide limit, not the sandbox's: long paths
    are off here (a 268-character file cannot even be made, probed 2027-01-02), so no tool of any
    program can name one — the test stops at what this disk can express."""
    from app.sandbox import _validate_path as validate_path

    project = tmp_path / "deep"
    project.mkdir()
    long_name = "长" * 60 + "x" * 60 + ".txt"
    file = project / long_name
    file.write_text("deep", encoding="utf-8")
    assert len(str(file)) > 200 and len(str(file)) <= 260, len(str(file))
    box = WorkspaceSandbox(str(project))
    assert validate_path(str(file)) == "/" + long_name
    for said in (box.read(str(file)), box.read("/" + long_name)):
        assert said.error is None, said.error
        assert "deep" in said.file_data["content"]


def test_an_8_dot_3_short_name_names_the_same_file(tmp_path):
    """A path spelled the DOS way (`AVERYL~1`): the upstream test that names one is red on this
    machine (02-facts 18) — the file tools must take it as the same file, the gate first."""
    import ctypes
    from app.sandbox import _validate_path as validate_path

    project = tmp_path / "a very long project folder name"
    project.mkdir()
    (project / "note.txt").write_text("short", encoding="utf-8")
    short = ctypes.create_unicode_buffer(300)
    if ctypes.windll.kernel32.GetShortPathNameW(str(project), short, 300) == 0:
        pytest.skip("8.3 names are off on this volume")
    assert "~" in short.value, short.value
    box = WorkspaceSandbox(str(project))  # the service knows the project by its long name
    assert validate_path(short.value + "\\note.txt") == "/note.txt"
    said = box.read(short.value + "\\note.txt")
    assert said.error is None, said.error
    assert "short" in said.file_data["content"]


def test_a_junction_inside_is_inside_and_one_that_leaves_is_refused(tmp_path):
    """A junction (`mklink /J`) whose target is inside the project reads through; one that points out
    of the project does not become a door out (the tools resolve before the containment test)."""
    import subprocess
    project = tmp_path / "project"
    project.mkdir()
    real = project / "real"
    real.mkdir()
    (real / "note.txt").write_text("through the door", encoding="utf-8")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    (elsewhere / "secret.txt").write_text("no", encoding="utf-8")
    for link, target in (("door-in", real), ("door-out", elsewhere)):
        made = subprocess.run(["cmd", "/c", "mklink", "/J", str(project / link), str(target)], capture_output=True)
        assert made.returncode == 0, made.stderr
    box = WorkspaceSandbox(str(project))
    said = box.read("/door-in/note.txt")
    assert said.error is None, said.error
    assert "through the door" in said.file_data["content"]
    for said in (box.read("/door-out/secret.txt"), box.grep("secret", "/door-out")):
        assert said.error and "outside the project" in said.error, said
    wrote = box.write("/door-out/written.txt", "no")
    assert wrote.error and not (elsewhere / "written.txt").exists()


def test_stopping_one_project_leaves_another_s_command_running(tmp_path):
    """Each turn has its own sandbox; a cancel kills only that one's command tree (handoff 4.8:
    two projects at once — W37 turned the model-driven probe into this deterministic test)."""
    import threading

    a = WorkspaceSandbox(str(tmp_path / "a"), timeout=120)
    b = WorkspaceSandbox(str(tmp_path / "b"), timeout=120)
    (tmp_path / "a").mkdir()
    (tmp_path / "b").mkdir()
    said = {}

    def run(name, box):
        said[name] = box.execute("sleep 30")

    ta = threading.Thread(target=run, args=("a", a))
    tb = threading.Thread(target=run, args=("b", b))
    ta.start()
    tb.start()
    threading.Event().wait(1.5)  # both mid-sleep now
    a.stop_running()
    ta.join(timeout=30)
    tb.join(timeout=60)
    assert not ta.is_alive() and not tb.is_alive()
    assert said["a"].exit_code == 124, said["a"]
    assert said["b"].exit_code == 0, said["b"]
    b.stop_running()
