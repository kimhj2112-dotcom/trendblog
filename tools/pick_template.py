"""templitselec 프로젝트의 글 구성 템플릿을 보여 준다.

    python tools/pick_template.py              # 블로그 템플릿 목록 (id · 이름 · 단계)
    python tools/pick_template.py blog-howto   # 한 템플릿만 자세히
    python tools/pick_template.py --json       # 에이전트용 JSON

templitselec 위치: 환경변수 TEMPLITSELEC_DIR → 없으면 trendblog 옆 폴더(../templitselec).
두 PC 모두 trendblog 와 templitselec 를 같은 상위 폴더에 둔다.
"""
import json
import os
import sys
from pathlib import Path

from common import ROOT

TPL_DIR = Path(os.environ.get("TEMPLITSELEC_DIR") or ROOT.parent / "templitselec")
STRUCTURES = TPL_DIR / "data" / "structures.json"


def load(fmt="blog"):
    with open(STRUCTURES, encoding="utf-8") as f:
        items = json.load(f)["structures"]
    return [s for s in items if not fmt or s.get("format") == fmt]


def show(s):
    print(f"## {s['id']} — {s['name']}")
    print(f"어울리는 글: {s.get('for', '')}")
    for n, st in enumerate(s["steps"], 1):
        print(f"  {n}. {st['label']}" + (f" — {st['detail']}" if st.get("detail") else ""))
    if s.get("tip"):
        print(f"팁: {s['tip']}")
    print()


def main(argv):
    if not STRUCTURES.is_file():
        print(f"templitselec 를 찾지 못했어요: {STRUCTURES}\n"
              f"TEMPLITSELEC_DIR 환경변수로 위치를 알려 주세요.", file=sys.stderr)
        return 1
    items = load()
    if "--json" in argv:
        print(json.dumps(items, ensure_ascii=False, indent=2))
        return 0
    ids = [a for a in argv if not a.startswith("-")]
    if ids:
        items = [s for s in items if s["id"] in ids]
        if not items:
            print(f"없는 템플릿 id: {', '.join(ids)}", file=sys.stderr)
            return 1
    print(f"# 블로그 템플릿 ({STRUCTURES})\n")
    for s in items:
        show(s)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
