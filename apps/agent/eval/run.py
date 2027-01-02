"""The 20-prompt evaluation (docs/phase0/06-eval.zh-CN.md). Each prompt gets a clean
copy of the demo project; the turn goes to the Python agent over the plugin route; the harness
answers ask_person like the person would (continue). Success: the stream ends in done, the prompt's
expected file is in the project, `openfilm film look` is green on it, and an openfilm command went
through the tool calls. Results: docs/phase0/06-eval.csv, events per prompt under .dev/eval/.

Usage: have the web host running (its address with key on the command line), then
    python eval/run.py "http://127.0.0.1:4848/open?key=…" [--only 1,2,3] [--round 终版]
"""
from __future__ import annotations

import codecs
import csv
import json
import os
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
CLI = REPO / "apps" / "web-host" / "node_modules" / "openfilm" / "bin" / "openfilm.mjs"
WAIT_S = 12 * 60


def log(*said: object) -> None:
    print(f"[eval] {said[0] if len(said) == 1 else ' '.join(str(s) for s in said)}", flush=True)


VOICE_TEXT = "欢迎观看 OpenFilm 演示。这是第一段旁白，画面是测试用的彩条。字幕会跟着这些话走。最后一句说完了，谢谢观看。"


def footages() -> dict[str, Path]:
    """The demo clips, made once under .dev/eval (20 s and 10 s of 1080p). The 20 s clip carries the
    voice the prompts assume (2027-01-02: #7 failed two batches running because the fixture had no
    audio for the transcription it asked for) — Windows' own speech, offline."""
    out = Path(REPO, ".dev", "eval")
    out.mkdir(parents=True, exist_ok=True)
    made = {}
    for name, seconds in (("demo.mp4", 20), ("demo2.mp4", 10)):
        file = out / name
        if not file.exists():
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
                            "-i", "testsrc2=size=1920x1080:rate=30", "-t", str(seconds),
                            "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "20", "-y", str(file)],
                           check=True)
        made[name] = file
    spoken = out / "demo.mp4"
    if not _has_audio(spoken):
        voice = out / "voice.wav"
        if not voice.exists():
            script = (f"Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;"
                      f" $s.SelectVoice('Microsoft Huihui Desktop'); $s.SetOutputToWaveFile('{voice}'); $s.Speak('{VOICE_TEXT}'); $s.Dispose()")
            subprocess.run(["powershell", "-NoProfile", "-Command", script], check=True)
        voiced = out / "demo-voiced.mp4"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(made["demo.mp4"]), "-i", str(voice),
                        "-c:v", "copy", "-c:a", "aac", "-shortest", "-y", str(voiced)], check=True)
        voiced.replace(spoken)
    return made


def _has_audio(file: Path) -> bool:
    said = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type",
                           "-of", "csv=p=0", str(file)], capture_output=True, text=True)
    return "audio" in said.stdout


FILM_PAGE = """<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1920, height=1080">
</head>
<body>
<section>
  <iframe id="title" src="title.html" at="0"></iframe>
</section>
<section>
  <video id="footage" src="assets/demo.mp4"></video>
</section>
<section>
  <track kind="captions" src="assets/demo.vtt" srclang="zh-CN" label="字幕">
</section>
</body>
</html>
"""

TITLE_PAGE = """<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; width: 100%; height: 100%; }
  body { display: flex; align-items: flex-end; justify-content: center; }
  h1 { margin: 0 0 90px; font: bold 96px sans-serif; color: #ffffff; text-shadow: 0 2px 12px rgba(0,0,0,.7); }
</style>
</head>
<body>
<h1>OpenFilm 演示</h1>
<script type="module">
window.film = { frame(t) {}, duration: 20 };
</script>
</body>
</html>
"""

# One cue every five seconds, each on its own quoted line: the public audit reads a test-ish file line by
# line and lets a string's contents through, so prose inside a triple-quoted block would count as code text.
CAPTION_CUES = [
    ("00:00.000 --> 00:05.000", "欢迎观看 OpenFilm 演示。"),
    ("00:05.000 --> 00:10.000", "画面是测试用的彩条，旁白跟着它走。"),
    ("00:10.000 --> 00:15.000", "字幕现在从头显示到尾。"),
    ("00:15.000 --> 00:20.000", "最后一段字幕到这里结束。"),
]
CAPTIONS = "WEBVTT\n\n" + "\n\n".join(f"{when}\n{line}" for when, line in CAPTION_CUES) + "\n"

# the captions section inside FILM_PAGE, whole — a captions-less starter (#7) drops it
CAPTIONS_TRACK = """<section>
  <track kind="captions" src="assets/demo.vtt" srclang="zh-CN" label="字幕">
</section>
"""

VERTICAL_FILM = """<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1080, height=1920">
</head>
<body>
<section>
  <video src="../../assets/demo.mp4"></video>
</section>
</body>
</html>
"""


def starter_assets(project_path: Path) -> None:
    """What the starter prompts assume beyond the film itself (2027-01-02, read off the W37 batch's
    ask-person loops: #13 spoke of a bgm.mp3 that was not there, #17 of a vertical timeline that was
    not there, #18/#20 of an export sitting in exports/ that was not there): a quiet bed, the vertical
    cut, and a ~20 MB export the compression prompt can halve."""
    root = Path(project_path)
    (root / "assets").mkdir(parents=True, exist_ok=True)
    (root / "exports").mkdir(parents=True, exist_ok=True)
    bgm = root / "assets" / "bgm.mp3"
    if not bgm.exists():
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
                        "-i", "sine=frequency=220:duration=20", "-af", "volume=0.15",
                        "-c:a", "libmp3lame", "-y", str(bgm)], check=True)
    vertical = root / "timelines" / "Vertical"
    vertical.mkdir(parents=True, exist_ok=True)
    (vertical / "film.html").write_text(VERTICAL_FILM, encoding="utf-8")
    made = root / "exports" / "demo.mp4"
    if not made.exists():
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(root / "assets" / "demo.mp4"),
                        "-c:v", "libx264", "-b:v", "8000k", "-c:a", "aac", "-y", str(made)], check=True)


def starter_pages(project_path: Path, captions: bool = True) -> None:
    """What the starter prompts assume the project already has (2027-01-02: the fixture made an
    empty project with a bare clip, and the three failures of two batches were prompts speaking of a
    title, captions and a film that were not there; the ask-person loops of the W37 batch named the
    rest): a film with the footage, a title page over it, a caption track from the first second to
    the last, and the assets and outputs the prompts speak of. A prompt whose task is to BRING the
    captions (#7) gets the project without the track: the fixture must not answer the prompt before
    the turn begins (2027-01-02 round one: the agent saw demo.vtt already there and ended without
    transcribing)."""
    page = FILM_PAGE if captions else FILM_PAGE.replace(CAPTIONS_TRACK, "")
    (Path(project_path) / "film.html").write_text(page, encoding="utf-8")
    (Path(project_path) / "title.html").write_text(TITLE_PAGE, encoding="utf-8")
    (Path(project_path) / "assets").mkdir(parents=True, exist_ok=True)
    if captions:
        (Path(project_path) / "assets" / "demo.vtt").write_text(CAPTIONS, encoding="utf-8")


def main() -> int:
    import urllib.request

    address = sys.argv[1] if len(sys.argv) > 1 else ""
    only = {int(x) for x in sys.argv[sys.argv.index("--only") + 1].split(",")} if "--only" in sys.argv else None
    round_label = sys.argv[sys.argv.index("--round") + 1] if "--round" in sys.argv else "终版"
    if not address:
        log("usage: python eval/run.py <address-with-key> [--only 1,2]")
        return 2
    origin = address.split("/open")[0]
    key = address.split("key=")[1]
    out_dir = Path(REPO, ".dev", "eval")
    out_dir.mkdir(parents=True, exist_ok=True)

    def call(path: str, body: dict | None = None, method: str = "GET", stream: bool = False):
        req = urllib.request.Request(f"{origin}{path}", method=method,
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"x-studio-key": key, "content-type": "application/json"})
        return urllib.request.urlopen(req, timeout=30)

    node = shutil.which("node") or str(Path(os.environ.get("OPENFILM_NODE22", "")) or "node")

    def film_look(project_path: str, page: str | None = None) -> int:
        target = [os.path.relpath(page, project_path).replace(os.sep, "/")] if page else []
        done = subprocess.run([node, str(CLI), "film", "look"] + target + ["3"],
                              cwd=project_path, capture_output=True, text=True, timeout=5 * 60)
        return done.returncode or 0

    def expect_file(project_path: str, pattern: str) -> str | None:
        base = Path(project_path)
        if any(ch in pattern for ch in "*?["):
            hits = sorted(base.glob(pattern))
            return str(hits[-1]) if hits else None
        hit = base / pattern
        return str(hit) if hit.exists() else None

    clips = footages()
    prompts = [json.loads(line) for line in (HERE / "prompts.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    rows = []
    for item in prompts:
        if only and item["id"] not in only:
            continue
        batch = out_dir.joinpath("batch.txt")
        tag = batch.read_text(encoding="utf-8").strip() if batch.exists() else ""
        if not tag:
            tag = uuid.uuid4().hex[:6]
            batch.write_text(tag, encoding="utf-8")
        made = call("/api/projects", {"name": f"eval-{tag}-{item['id']}"}, "POST").read()
        project = json.loads(made)["project"]
        Path(project["path"], "assets").mkdir(parents=True, exist_ok=True)
        shutil.copy(clips["demo.mp4"], Path(project["path"], "assets", "demo.mp4"))
        if "demo2.mp4" in item["prompt"]:
            shutil.copy(clips["demo2.mp4"], Path(project["path"], "assets", "demo2.mp4"))
        if item.get("starter"):
            starter_pages(project["path"], captions=item["id"] != 7)
            starter_assets(project["path"])
        log(f"#{item['id']} ({item['kind']}) → {project['path']}")

        started = time.time()
        tokens_in = tokens_out = 0
        tool_blob = []
        done_seen = False
        error = None
        turn_id = f"eval-{item['id']}-{tag}"
        route, payload = "/turns", {"project": project["path"], "thread": f"eval-{uuid.uuid4().hex[:8]}", "text": item["prompt"], "turn": turn_id}
        deadline = started + WAIT_S
        try:
            while time.time() < deadline:
                req = urllib.request.Request(f"{origin}/api/plugins/web-host{route}", method="POST",
                                             data=json.dumps(payload).encode(),
                                             headers={"x-studio-key": key, "content-type": "application/json"})
                with urllib.request.urlopen(req, timeout=WAIT_S) as res:
                    ask_id = None
                    # decode as it comes: a chunk may cut a character in half (2026-12-26, run #8)
                    decoder = codecs.getincrementaldecoder("utf-8")("replace")
                    stream = (out_dir / f"{item['id']}.ndjson").open("a", encoding="utf-8")
                    for raw in res:
                        text = decoder.decode(raw)
                        stream.write(text)
                        for line in text.splitlines():
                            line = line.strip()
                            if not line:
                                continue
                            try:
                                event = json.loads(line)
                            except json.JSONDecodeError:
                                continue
                            if event.get("kind") == "done":
                                done_seen = True
                            elif event.get("kind") == "error":
                                error = str(event.get("error"))[:200]
                            elif event.get("kind") == "tool_call":
                                tool_blob.append(json.dumps(event.get("input") or {}, ensure_ascii=False))
                            elif event.get("kind") in ("question", "permission") and event.get("requestId"):
                                # the id to answer lives on the question or permission event, not the
                                # tool call; a command's confirmation is answered with its option id
                                ask_id = str(event["requestId"])
                                ask_is_permission = event.get("kind") == "permission"
                            usage = event.get("usage")
                            if isinstance(usage, dict):
                                tokens_in += int(usage.get("input", 0) or 0)
                                tokens_out += int(usage.get("output", 0) or 0)
                stream.close()
                if ask_id is not None:
                    log(f"  #{item['id']}: the agent asked — answering and reading on")
                    body = {"thread": payload["thread"], "requestId": ask_id, "turn": turn_id}
                    if ask_is_permission:
                        body["permission"] = "allow"
                    else:
                        body["answers"] = {"q1": {"text": "好，继续吧。"}}
                    route, payload = "/answer", body
                    continue
                break
        except Exception as failure:  # a dropped stream is a failed run, not a crash of the batch
            error = f"{type(failure).__name__}: {failure}"
            try:
                stream.close()
            except UnboundLocalError:
                pass

        seconds = round(time.time() - started)
        # the turn's model calls, aggregated from the .model.jsonl the service wrote for this turn
        # (a `call` line per model response: {"kind":"call","in":…,"out":…}); no file → 0 (未采集)
        model_log_file = Path(project["path"], ".openfilm", "logs", f"{turn_id}.model.jsonl")
        if model_log_file.exists():
            for line in model_log_file.read_text(encoding="utf-8").splitlines():
                try:
                    said = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if said.get("kind") == "call":
                    tokens_in += int(said.get("in", 0) or 0)
                    tokens_out += int(said.get("out", 0) or 0)
        file_at = expect_file(project["path"], item["expect"])
        through_openfilm = bool(re.search(r"openfilm|film\.html", " ".join(tool_blob)))
        # `openfilm film look` reads a film page; a prompt that wants an export, a subtitle file or a
        # voice line has none, and its check is the file being there (2026-12-26: runs #18/#19)
        wants_film = "film.html" in item["expect"]
        look = (film_look(project["path"], file_at) if file_at.endswith(".html") else film_look(project["path"])) if (wants_film and file_at) else (0 if not wants_film else 1)
        ok = done_seen and not error and bool(file_at) and (not wants_film or look == 0) and through_openfilm
        rows.append({"id": item["id"], "round": round_label, "kind": item["kind"], "ok": int(ok), "seconds": seconds,
                     "tokens_in": tokens_in, "tokens_out": tokens_out, "file": file_at or "",
                     "look": look, "error": error or ""})
        log(f"#{item['id']}: {'OK' if ok else 'FAIL'} in {seconds}s (file {bool(file_at)}, look {look}, done {done_seen}, tokens {tokens_in}/{tokens_out}, error {error or 'none'})")

    out = Path(REPO, "docs", "phase0", "06-eval.csv")
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["id", "round", "kind", "ok", "seconds", "tokens_in", "tokens_out", "file", "look", "error"])
        writer.writeheader()
        writer.writerows(rows)
    passed = sum(r["ok"] for r in rows)
    log(f"{passed}/{len(rows)} passed → {out}")
    return 0 if passed >= max(16, int(0.9 * len(rows))) else 1


if __name__ == "__main__":
    raise SystemExit(main())
