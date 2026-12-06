"""trendblog 로컬 서버.

  python server.py            → http://localhost:8770
  환경변수 TRENDBLOG_HOST=0.0.0.0  → 폰(Tailscale)에서도 접속 (글작성 버튼이 에이전트를 실행하므로 신뢰하는 망에서만)

API
  GET  /api/topics   Drive trendblog 주제 + 사용 여부
  GET  /api/posts    posts/index.json
  GET  /api/jobs     글작성 작업 목록 (+ Paseo 에이전트 상태)
  POST /api/write    {"topic": "폴더이름" | null, "force": false} → Paseo로 Claude 글작성 에이전트 실행
  POST /api/naver/fill  {"slug", "title", "segments"} → ego 브라우저로 네이버 글쓰기 채우기 (발행 전 멈춤)
  GET  /api/naver/status  자동 입력 진행 상황
"""
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "tools"))
from common import INDEX_FILE, JOBS_FILE, ROOT, list_topics, read_json, write_json  # noqa: E402

HOST = os.environ.get("TRENDBLOG_HOST", "127.0.0.1")
PORT = int(os.environ.get("TRENDBLOG_PORT", "8770"))
PROVIDER = os.environ.get("TRENDBLOG_PROVIDER", "claude")
# 비우면 Paseo 기본 모드(도구마다 허가 요청). "auto" 로 두면 허가 없이 진행 — 사용자가 직접 정한다.
MODE = os.environ.get("TRENDBLOG_MODE", "")
PROMPT_FILE = ROOT / "prompts" / "write_post.md"
ACTIVE = {"queued", "selecting", "researching", "images", "writing", "reviewing"}
lock = threading.Lock()


def paseo_cmd():
    """Windows에서는 paseo.cmd 대신 node로 직접 실행 (한글 인자 깨짐 방지)."""
    if os.name == "nt":
        appdata = os.environ.get("APPDATA", "")
        js = Path(appdata) / "npm" / "node_modules" / "@getpaseo" / "cli" / "bin" / "paseo"
        node = shutil.which("node")
        if js.is_file() and node:
            return [node, "--disable-warning=DEP0040", str(js)]
    exe = shutil.which("paseo")
    if not exe:
        raise RuntimeError("paseo CLI를 찾지 못했습니다 (npm install -g @getpaseo/cli)")
    return [exe]


def run_paseo(args, timeout=60):
    r = subprocess.run(paseo_cmd() + args, capture_output=True, timeout=timeout,
                       encoding="utf-8", errors="replace", cwd=str(ROOT))
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[:800])
    return r.stdout


_agent_cache = {"t": 0, "data": {}}


def agent_statuses():
    if time.time() - _agent_cache["t"] < 5:
        return _agent_cache["data"]
    data = {}
    try:
        out = run_paseo(["ls", "-a", "--json", "--label", "app=trendblog"], timeout=20)
        for a in json.loads(out or "[]"):
            data[a["id"]] = a.get("status")
            data[a.get("shortId", "")] = a.get("status")
    except Exception as e:  # paseo 데몬이 꺼져 있어도 사이트는 돈다
        data["_error"] = str(e)
    _agent_cache.update(t=time.time(), data=data)
    return data


def jobs_view():
    jobs = read_json(JOBS_FILE, [])
    st = agent_statuses()
    for j in jobs:
        if j.get("agent_id"):
            j["agent_status"] = st.get(j["agent_id"], "unknown")
            # 에이전트가 끝났는데 done 표시를 못 하고 끝난 경우
            if j.get("status") in ACTIVE and j["agent_status"] not in ("running", "initializing", "unknown"):
                j["stale"] = True
    return sorted(jobs, key=lambda j: j.get("created", ""), reverse=True)


def start_job(topic, force):
    with lock:
        jobs = read_json(JOBS_FILE, [])
        st = agent_statuses()
        running = [j for j in jobs if j.get("status") in ACTIVE
                   and st.get(j.get("agent_id", ""), "running") == "running"]
        if running and not force:
            return 409, {"error": "이미 진행 중인 글작성이 있습니다", "job": running[-1]}

        job_id = datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
        today = datetime.now().strftime("%Y-%m-%d")
        prompt = (PROMPT_FILE.read_text(encoding="utf-8")
                  .replace("{{JOB_ID}}", job_id)
                  .replace("{{DATE}}", today)
                  .replace("{{TOPIC_HINT}}", topic or "(없음)"))
        job = {"id": job_id, "status": "queued", "topic": topic or "",
               "created": datetime.now().isoformat(timespec="seconds")}
        try:
            out = run_paseo([
                "run", "--no-wait", "--json",
                "--provider", PROVIDER,
                *(["--mode", MODE] if MODE else []),
                "--title", f"trendblog 글작성 · {topic or '자동 선정'} · {job_id[:13]}",
                "--label", "app=trendblog", "--label", f"job={job_id}",
                "--cwd", str(ROOT),
                prompt,
            ], timeout=90)
            info = json.loads(out[out.find("{"):]) if "{" in out else {}
            job["agent_id"] = info.get("agentId") or info.get("id") or ""
            job["workspace_id"] = info.get("workspaceId", "")
            job["mode"] = MODE or "default"
        except Exception as e:
            job["status"] = "failed"
            job["log"] = [f"Paseo 실행 실패: {e}"]
        jobs.append(job)
        write_json(JOBS_FILE, jobs)
        _agent_cache["t"] = 0
        return (201 if job["status"] != "failed" else 502), job


NAVER_JOB = ROOT / "data" / "naver_fill.json"
NAVER_STATUS = ROOT / "data" / "naver_fill_status.json"
NAVER_SCRIPT = ROOT / "tools" / "naver_fill.mjs"
naver_lock = threading.Lock()


def start_naver_fill(body):
    """ego 브라우저로 네이버 글쓰기 화면을 채운다 (발행은 하지 않는다)."""
    slug = str(body.get("slug") or "")
    post_dir = (ROOT / "posts" / slug).resolve()
    if not slug or post_dir.parent != (ROOT / "posts").resolve() or not (post_dir / "post.json").is_file():
        return 400, {"error": f"없는 글입니다: {slug}"}
    segs = []
    for s in body.get("segments") or []:
        if "html" in s:
            segs.append({"html": str(s["html"])})
        elif "src" in s:
            img = (post_dir / str(s["src"])).resolve()
            if post_dir not in img.parents or not img.is_file():
                return 400, {"error": f"이미지를 찾지 못했습니다: {s['src']}"}
            segs.append({"img": img.as_posix(), "n": int(s.get("n") or 0)})
    if not segs:
        return 400, {"error": "보낼 본문이 없습니다"}
    exe = shutil.which("ego-browser")
    if not exe:
        return 502, {"error": "ego-browser CLI를 찾지 못했습니다"}
    with naver_lock:
        st = read_json(NAVER_STATUS, {})
        if st.get("state") == "running" and time.time() - NAVER_STATUS.stat().st_mtime < 180:
            return 409, {"error": "이미 네이버 자동 입력이 진행 중입니다"}
        job = {"id": datetime.now().strftime("%Y%m%d-%H%M%S"), "slug": slug,
               "title": str(body.get("title") or "")[:100], "segments": segs}
        write_json(NAVER_JOB, job)
        write_json(NAVER_STATUS, {"id": job["id"], "slug": slug, "state": "running",
                                  "step": "ego 브라우저 시작 중", "done": 0, "total": len(segs), "log": []})

    def run():
        r = subprocess.run([exe, "nodejs", "-e", f"await import('{NAVER_SCRIPT.as_uri()}')"],
                           capture_output=True, encoding="utf-8", errors="replace", timeout=900)
        st = read_json(NAVER_STATUS, {})
        if st.get("state") == "running":  # 스크립트가 상태를 못 남기고 죽은 경우
            st.update(state="failed", step=f"실패: {(r.stderr or r.stdout).strip()[-300:]}")
            write_json(NAVER_STATUS, st)

    threading.Thread(target=run, daemon=True).start()
    return 202, {"id": job["id"]}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, fmt, *args):
        if args and "/api/" in str(args[0]):
            return
        super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, code, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/topics":
            return self.send_json(200, list_topics())
        if path == "/api/posts":
            return self.send_json(200, read_json(INDEX_FILE, {"posts": []}))
        if path == "/api/health":
            return self.send_json(200, {"provider": PROVIDER, "mode": MODE or "default"})
        if path == "/api/jobs":
            return self.send_json(200, {"jobs": jobs_view()})
        if path == "/api/naver/status":
            return self.send_json(200, read_json(NAVER_STATUS, {}))
        # 비공개 폴더는 막는다
        if path.startswith(("/.git", "/data/", "/prompts/", "/tools/")) or path.endswith(".py"):
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        if path not in ("/api/write", "/api/naver/fill"):
            return self.send_error(404)
        n = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except json.JSONDecodeError:
            body = {}
        if path == "/api/naver/fill":
            code, data = start_naver_fill(body)
            return self.send_json(code, data)
        topic = body.get("topic") or None
        if topic and topic not in {t["folder"] for t in list_topics()["topics"]}:
            return self.send_json(400, {"error": f"없는 주제입니다: {topic}"})
        code, data = start_job(topic, bool(body.get("force")))
        return self.send_json(code, data)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"trendblog → http://{'localhost' if HOST == '127.0.0.1' else HOST}:{PORT}")
    srv.serve_forever()
