"""공용 경로·입출력."""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POSTS = ROOT / "posts"
DATA = ROOT / "data"
JOBS_FILE = DATA / "jobs.json"
INDEX_FILE = POSTS / "index.json"

# Google Drive for desktop 경로 (환경변수 TRENDBLOG_DRIVE 로 바꿀 수 있음)
DRIVE_DIR = Path(os.environ.get("TRENDBLOG_DRIVE", r"G:\내 드라이브\trendblog" if os.name == "nt" else Path.home() / "GoogleDrive" / "trendblog"))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def write_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def list_topics():
    """Drive trendblog 폴더의 주제 목록 + 이미 쓴 글과의 연결."""
    index = read_json(INDEX_FILE, {"posts": []})
    used = {}
    for p in index.get("posts", []):
        folder = (p.get("source") or {}).get("folder")
        if folder:
            used.setdefault(folder, []).append(p["slug"])
    topics = []
    if DRIVE_DIR.is_dir():
        for d in sorted(DRIVE_DIR.iterdir(), reverse=True):
            if not d.is_dir():
                continue
            docs = sorted(f.stem for f in d.iterdir() if f.is_file())
            topics.append({
                "folder": d.name,
                "docs": docs,
                "used": d.name in used,
                "posts": used.get(d.name, []),
            })
    return {"drive": str(DRIVE_DIR), "available": DRIVE_DIR.is_dir(), "topics": topics}
