"""trendblog 로컬 서버.

  python server.py            → http://localhost:8770
  환경변수 TRENDBLOG_HOST=0.0.0.0  → 폰(Tailscale)에서도 접속 (글작성 버튼이 에이전트를 실행하므로 신뢰하는 망에서만)

API
  GET  /api/topics   Drive trendblog 주제 + 사용 여부
  GET  /api/posts    posts/index.json
  GET  /api/jobs     글작성 작업 목록 (+ Paseo 에이전트 상태)
  POST /api/write    {"topic": "폴더이름" | null, "force": false} → Paseo로 Claude 글작성 에이전트 실행
  POST /api/topic    {"subject": "주제 한 줄", "force": false} → 주제만으로 조사부터 글까지 쓰는 에이전트 실행
  POST /api/script   {"script", "title", "category", "memo", "chatgpt": n, "gemini": n, "research": bool, "force"}
                     → 대본을 data/scripts/ 에 저장하고, 대본 기반 글작성 에이전트 실행 (이미지: ChatGPT·제미나이)
  GET  /api/templates         참고 템플릿 목록 (data/templates.json)
  POST /api/templates         {"url", "name", "platform", "focus": [...], "memo"} → 템플릿 링크 등록
  POST /api/templates/delete  {"id"} → 삭제
                     /api/script 에 "templates": [id, ...] (최대 3개)를 넣으면 에이전트가 그 템플릿을 참고해 글을 꾸민다
  POST /api/naver/fill  {"slug", "title", "segments"} → ego 브라우저로 네이버 글쓰기 채우기 (발행 전 멈춤)
  GET  /api/naver/status  자동 입력 진행 상황
  GET  /api/post?slug=…   글 하나 + version (수정 탭이 읽는다)
  POST /api/post/save     {"slug", "version", "post"} → 글 화면 '수정' 탭에서 고친 제목 · 내용 저장
                          (이전 post.json 은 data/backups/<slug>/ 에 남기고, posts/index.json 을 다시 만든다)
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).parent / "tools"))
from common import INDEX_FILE, JOBS_FILE, ROOT, list_topics, read_json, write_json  # noqa: E402

HOST = os.environ.get("TRENDBLOG_HOST", "127.0.0.1")
PORT = int(os.environ.get("TRENDBLOG_PORT", "8770"))
PROVIDER = os.environ.get("TRENDBLOG_PROVIDER", "claude")
# 비우면 Paseo 기본 모드(도구마다 허가 요청). "auto" 로 두면 허가 없이 진행 — 사용자가 직접 정한다.
MODE = os.environ.get("TRENDBLOG_MODE", "")
PROMPT_FILE = ROOT / "prompts" / "write_post.md"
SCRIPT_PROMPT_FILE = ROOT / "prompts" / "write_from_script.md"
SUBJECT_PROMPT_FILE = ROOT / "prompts" / "write_from_topic.md"
SUBJECT_MIN, SUBJECT_MAX = 4, 300  # 주제 한 줄 글자수


# 에이전트가 쓸 브라우저 — 윈도우 노트북은 ego 브라우저, 리눅스 PC는 Claude in Chrome.
# 환경변수 AGENT_BROWSER=ego|chrome 으로 바꿀 수 있다.
AGENT_BROWSER = os.environ.get("AGENT_BROWSER") or ("ego" if os.name == "nt" else "chrome")


def pick_browser(text):
    """프롬프트의 <!--ego-->…<!--/ego--> · <!--chrome-->…<!--/chrome--> 중 이 PC 쪽만 남긴다."""
    drop = "chrome" if AGENT_BROWSER == "ego" else "ego"
    text = re.sub(rf"<!--{drop}-->\n.*?<!--/{drop}-->\n", "", text, flags=re.S)
    return re.sub(rf"<!--/?{AGENT_BROWSER}-->\n", "", text)
SCRIPTS_DIR = ROOT / "data" / "scripts"
SCRIPT_MAX = 60000  # 대본 최대 글자수
TEMPLATES_FILE = ROOT / "data" / "templates.json"
TEMPLATE_MAX_PICK = 3
PLATFORMS = {"miricanvas": "미리캔버스", "figma": "Figma", "wix": "Wix", "canva": "Canva", "other": "기타"}
FOCUS = {"layout": "레이아웃", "color": "색감", "thumbnail": "썸네일", "structure": "글 구조", "font": "글꼴·소제목"}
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


def new_job_id():
    return datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]


def launch_job(job_id, prompt, title, force, extra=None):
    """Paseo로 글작성 에이전트를 띄우고 jobs.json 에 기록한다."""
    with lock:
        jobs = read_json(JOBS_FILE, [])
        st = agent_statuses()
        running = [j for j in jobs if j.get("status") in ACTIVE
                   and st.get(j.get("agent_id", ""), "running") == "running"]
        if running and not force:
            return 409, {"error": "이미 진행 중인 글작성이 있습니다", "job": running[-1]}

        job = {"id": job_id, "status": "queued",
               "created": datetime.now().isoformat(timespec="seconds"), **(extra or {})}
        try:
            out = run_paseo([
                "run", "--no-wait", "--json",
                "--provider", PROVIDER,
                *(["--mode", MODE] if MODE else []),
                "--title", f"trendblog 글작성 · {title} · {job_id[:13]}",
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


def start_job(topic, force):
    job_id = new_job_id()
    prompt = (pick_browser(PROMPT_FILE.read_text(encoding="utf-8"))
              .replace("{{JOB_ID}}", job_id)
              .replace("{{DATE}}", datetime.now().strftime("%Y-%m-%d"))
              .replace("{{TOPIC_HINT}}", topic or "(없음)"))
    return launch_job(job_id, prompt, topic or "자동 선정", force, {"topic": topic or ""})


def one_line(v, limit):
    return " ".join(str(v or "").split())[:limit]


def detect_platform(url):
    host = urlparse(url).hostname or ""
    for key in ("miricanvas", "figma", "wix", "canva"):
        if host == f"{key}.com" or host.endswith(f".{key}.com"):
            return key
    return "other"


def add_template(body):
    url = str(body.get("url") or "").strip()
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname or len(url) > 1000:
        return 400, {"error": "http(s)로 시작하는 템플릿 주소를 넣어 주세요"}
    platform = str(body.get("platform") or "")
    if platform not in PLATFORMS:
        platform = detect_platform(url)
    focus = [f for f in (body.get("focus") or []) if f in FOCUS]
    tpl = {"id": uuid.uuid4().hex[:8], "url": url, "platform": platform,
           "name": one_line(body.get("name"), 60) or f"{PLATFORMS[platform]} 템플릿",
           "focus": focus, "memo": one_line(body.get("memo"), 300),
           "created": datetime.now().isoformat(timespec="seconds")}
    with lock:
        items = read_json(TEMPLATES_FILE, [])
        if any(t.get("url") == url for t in items):
            return 409, {"error": "이미 등록된 템플릿 주소예요"}
        items.append(tpl)
        write_json(TEMPLATES_FILE, items)
    return 201, tpl


def delete_template(body):
    tid = str(body.get("id") or "")
    with lock:
        items = read_json(TEMPLATES_FILE, [])
        left = [t for t in items if t.get("id") != tid]
        if len(left) == len(items):
            return 404, {"error": "없는 템플릿입니다"}
        write_json(TEMPLATES_FILE, left)
    return 200, {"ok": True}


def templates_prompt(ids):
    """고른 템플릿을 지시서에 넣을 마크다운 목록으로."""
    by_id = {t["id"]: t for t in read_json(TEMPLATES_FILE, [])}
    picked = [by_id[i] for i in dict.fromkeys(str(x) for x in ids or []) if i in by_id][:TEMPLATE_MAX_PICK]
    lines = []
    for n, t in enumerate(picked, 1):
        focus = ", ".join(FOCUS[f] for f in t.get("focus", [])) or "전체 분위기"
        lines.append(f"{n}. [{PLATFORMS.get(t['platform'], '기타')}] {t['name']} — {t['url']}\n"
                     f"   - 참고할 부분: {focus}" + (f"\n   - 메모: {t['memo']}" if t.get("memo") else ""))
    return picked, "\n".join(lines)


def start_script_job(body):
    """사용자가 입력한 대본으로 글작성 (이미지는 ChatGPT·제미나이)."""
    script = str(body.get("script") or "").replace("\r\n", "\n").strip()
    if len(script) < 200:
        return 400, {"error": "대본이 너무 짧아요 (200자 이상)"}
    if len(script) > SCRIPT_MAX:
        return 400, {"error": f"대본이 너무 길어요 ({SCRIPT_MAX:,}자까지)"}

    def count(key, default):
        try:
            return max(0, min(4, int(body.get(key, default))))
        except (TypeError, ValueError):
            return default

    gpt_n, gem_n = count("chatgpt", 2), count("gemini", 2)
    if gpt_n + gem_n == 0:
        return 400, {"error": "이미지를 1장 이상 골라 주세요"}
    title = one_line(body.get("title"), 100)
    category = one_line(body.get("category"), 30)
    memo = one_line(body.get("memo"), 500)
    research = body.get("research", True) is not False
    picked, tpl_md = templates_prompt(body.get("templates"))

    job_id = new_job_id()
    SCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    script_file = SCRIPTS_DIR / f"{job_id}.md"
    script_file.write_text(script + "\n", encoding="utf-8")

    prompt = pick_browser(SCRIPT_PROMPT_FILE.read_text(encoding="utf-8"))
    for k, v in {
        "JOB_ID": job_id,
        "DATE": datetime.now().strftime("%Y-%m-%d"),
        "SCRIPT_FILE": str(script_file),
        "TITLE": title or "(없음)",
        "CATEGORY": category or "(알아서)",
        "CHATGPT_N": str(gpt_n),
        "GEMINI_N": str(gem_n),
        "RESEARCH": "켬" if research else "꺼짐",
        "MEMO": memo or "(없음)",
        "TEMPLATES": tpl_md or "(없음)",
    }.items():
        prompt = prompt.replace("{{" + k + "}}", v)

    label = title or one_line(script, 24) + "…"
    return launch_job(job_id, prompt, f"대본 · {label}", bool(body.get("force")),
                      {"kind": "script", "topic": f"대본: {label}",
                       "script_file": str(script_file.relative_to(ROOT).as_posix()),
                       "templates": [t["id"] for t in picked]})


def start_subject_job(body):
    """사용자가 넣은 주제 한 줄로 글작성 (Drive 재료 없이 웹검색부터)."""
    raw = body.get("subject")
    subject = " ".join(raw.split()) if isinstance(raw, str) else ""
    if len(subject) < SUBJECT_MIN:
        return 400, {"error": f"주제를 {SUBJECT_MIN}자 이상 적어 주세요"}
    if len(subject) > SUBJECT_MAX:
        return 400, {"error": f"주제가 너무 길어요 ({SUBJECT_MAX}자까지) — 긴 글은 '대본으로 글쓰기'에 넣어 주세요"}
    job_id = new_job_id()
    prompt = (pick_browser(SUBJECT_PROMPT_FILE.read_text(encoding="utf-8"))
              .replace("{{JOB_ID}}", job_id)
              .replace("{{DATE}}", datetime.now().strftime("%Y-%m-%d"))
              .replace("{{SUBJECT}}", subject))
    return launch_job(job_id, prompt, f"주제 · {one_line(subject, 40)}", bool(body.get("force")),
                      {"kind": "topic", "topic": subject})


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


BACKUP_DIR = ROOT / "data" / "backups"
BLOCK_TYPES = {"p", "h3", "image", "stat", "steps", "timeline", "compare", "list", "table", "quote", "callout"}
POST_MAX_BYTES = 2_000_000
post_lock = threading.Lock()


def post_dir_of(slug):
    slug = str(slug or "")
    d = (ROOT / "posts" / slug).resolve()
    if not slug or d.parent != (ROOT / "posts").resolve() or not (d / "post.json").is_file():
        return None
    return d


def file_version(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:16]


def get_post(slug):
    d = post_dir_of(slug)
    if not d:
        return 404, {"error": f"없는 글입니다: {slug}"}
    post = read_json(d / "post.json", None)
    if post is None:
        return 500, {"error": "post.json 을 읽지 못했습니다"}
    return 200, {"post": post, "version": file_version(d / "post.json")}


def check_post(post, d):
    """수정 탭에서 온 글을 검사한다. 문제가 있으면 오류 문장, 없으면 None."""
    if not isinstance(post, dict):
        return "글 형식이 아닙니다"
    if not str(post.get("title") or "").strip():
        return "제목이 비어 있어요"
    if not isinstance(post.get("sections"), list) or not post["sections"]:
        return "본문 소제목(섹션)이 하나 이상 있어야 해요"
    if not isinstance(post.get("summary", []), list):
        return "3줄 요약 형식이 이상해요"

    def img_ok(src):
        if not src or str(src).startswith(("http://", "https://")):
            return True
        f = (d / str(src)).resolve()
        return d in f.parents and f.is_file()

    if isinstance(post.get("hero"), dict) and not img_ok(post["hero"].get("src")):
        return f"대표 이미지 파일이 없어요: {post['hero'].get('src')}"
    for si, sec in enumerate(post["sections"], 1):
        if not isinstance(sec, dict) or not isinstance(sec.get("blocks", []), list):
            return f"{si}번째 소제목 형식이 이상해요"
        for bi, b in enumerate(sec.get("blocks") or [], 1):
            if not isinstance(b, dict) or b.get("type") not in BLOCK_TYPES:
                return f"{si}번째 소제목의 {bi}번째 블록: 모르는 종류예요 ({b.get('type') if isinstance(b, dict) else b})"
            if b["type"] == "image" and not img_ok(b.get("src")):
                return f"{si}번째 소제목의 {bi}번째 이미지 파일이 없어요: {b.get('src')}"
    return None


def save_post(body):
    d = post_dir_of(body.get("slug"))
    if not d:
        return 404, {"error": f"없는 글입니다: {body.get('slug')}"}
    post = body.get("post")
    err = check_post(post, d)
    if err:
        return 400, {"error": err}
    post["slug"] = d.name  # 폴더 이름과 같아야 한다 — 바꾸지 않는다
    if len(json.dumps(post, ensure_ascii=False).encode("utf-8")) > POST_MAX_BYTES:
        return 400, {"error": "글이 너무 커요"}
    pj = d / "post.json"
    with post_lock:
        if body.get("version") and body["version"] != file_version(pj):
            return 409, {"error": "그 사이에 이 글이 다른 곳에서 바뀌었어요. 새로고침한 뒤 다시 고쳐 주세요"}
        bdir = BACKUP_DIR / d.name
        bdir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(pj, bdir / (datetime.now().strftime("%Y%m%d-%H%M%S") + ".json"))
        write_json(pj, post)
        r = subprocess.run([sys.executable, str(ROOT / "tools" / "build_index.py")], capture_output=True,
                           encoding="utf-8", errors="replace", cwd=str(ROOT / "tools"), timeout=60)
    notes = [ln.strip()[2:] for ln in (r.stdout or "").splitlines() if ln.strip().startswith("- ") and d.name in ln]
    return 200, {"ok": True, "version": file_version(pj), "notes": notes}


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
        if path == "/api/templates":
            return self.send_json(200, {"templates": read_json(TEMPLATES_FILE, []),
                                        "platforms": PLATFORMS, "focus": FOCUS, "max_pick": TEMPLATE_MAX_PICK})
        if path == "/api/naver/status":
            return self.send_json(200, read_json(NAVER_STATUS, {}))
        if path == "/api/post":
            qs = parse_qs(urlparse(self.path).query)
            return self.send_json(*get_post((qs.get("slug") or [""])[0]))
        # 비공개 폴더는 막는다
        if path.startswith(("/.git", "/data/", "/prompts/", "/tools/")) or path.endswith(".py"):
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        if path not in ("/api/write", "/api/topic", "/api/script", "/api/naver/fill", "/api/templates", "/api/templates/delete",
                        "/api/post/save"):
            return self.send_error(404)
        n = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except json.JSONDecodeError:
            body = {}
        if path == "/api/naver/fill":
            code, data = start_naver_fill(body)
            return self.send_json(code, data)
        if path == "/api/post/save":
            return self.send_json(*save_post(body))
        if path == "/api/templates":
            return self.send_json(*add_template(body))
        if path == "/api/templates/delete":
            return self.send_json(*delete_template(body))
        if path == "/api/topic":
            return self.send_json(*start_subject_job(body))
        if path == "/api/script":
            code, data = start_script_job(body)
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
