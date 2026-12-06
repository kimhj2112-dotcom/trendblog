"""Drive trendblog 주제 목록 출력. 사용: python tools/list_topics.py [--json]"""
import json
import sys

from common import list_topics

data = list_topics()
if "--json" in sys.argv:
    print(json.dumps(data, ensure_ascii=False, indent=2))
    sys.exit(0)

if not data["available"]:
    print(f"[!] Drive 폴더를 찾지 못했습니다: {data['drive']}")
    print("    Google Drive MCP(search_files: title contains 'trendblog')로 폴더를 찾으세요.")
    sys.exit(1)

print(f"Drive: {data['drive']}\n")
for t in data["topics"]:
    mark = "✔ 사용함" if t["used"] else "○ 미사용"
    print(f"{mark}  {t['folder']}")
    print(f"         문서: {', '.join(t['docs'])}")
    if t["posts"]:
        print(f"         글: {', '.join(t['posts'])}")
