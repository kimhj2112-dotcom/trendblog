"""posts/*/post.json 검사 후 posts/index.json 생성. 사용: python tools/build_index.py"""
import sys

from common import INDEX_FILE, POSTS, read_json, write_json

REQUIRED = ["slug", "title", "date", "summary", "sections"]
BLOCK_TYPES = {"p", "h3", "image", "stat", "steps", "timeline", "compare",
               "list", "table", "quote", "callout"}

errors, posts = [], []
for pj in sorted(POSTS.glob("*/post.json")):
    folder = pj.parent
    post = read_json(pj, None)
    if post is None:
        errors.append(f"{pj}: JSON 읽기 실패")
        continue
    for k in REQUIRED:
        if not post.get(k):
            errors.append(f"{folder.name}: 필수 '{k}' 없음")
    if post.get("slug") and post["slug"] != folder.name:
        errors.append(f"{folder.name}: slug('{post['slug']}')가 폴더 이름과 다름")

    def check_img(src, where):
        if src and not src.startswith("http") and not (folder / src).is_file():
            errors.append(f"{folder.name}: {where} 이미지 파일 없음 → {src}")

    check_img((post.get("hero") or {}).get("src"), "hero")
    n_img = 1 if (post.get("hero") or {}).get("src") else 0
    for si, sec in enumerate(post.get("sections") or []):
        for bi, b in enumerate(sec.get("blocks") or []):
            t = b.get("type")
            if t not in BLOCK_TYPES:
                errors.append(f"{folder.name}: sections[{si}].blocks[{bi}] 알 수 없는 type '{t}'")
            if t == "image":
                n_img += 1
                check_img(b.get("src"), f"sections[{si}].blocks[{bi}]")
                if not b.get("alt"):
                    errors.append(f"{folder.name}: sections[{si}].blocks[{bi}] 이미지 alt 없음")
    posts.append({
        "slug": folder.name,
        "title": post.get("title"),
        "subtitle": post.get("subtitle", ""),
        "date": post.get("date"),
        "category": post.get("category", ""),
        "accent": post.get("accent", ""),
        "hero": (post.get("hero") or {}).get("src"),
        "summary": post.get("summary", []),
        "hashtags": post.get("hashtags", []),
        "source": post.get("source", {}),
        "images": n_img,
    })

posts.sort(key=lambda p: (p.get("date") or "", p["slug"]), reverse=True)
write_json(INDEX_FILE, {"posts": posts})
print(f"글 {len(posts)}개 → {INDEX_FILE}")
if errors:
    print("\n오류:")
    for e in errors:
        print(" -", e)
    sys.exit(1)
