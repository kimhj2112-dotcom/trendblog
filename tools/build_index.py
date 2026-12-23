"""posts/*/post.json 검사 후 posts/index.json 생성. 사용: python tools/build_index.py"""
import sys

from common import INDEX_FILE, POSTS, read_json, write_json

REQUIRED = ["slug", "title", "date", "summary", "sections"]
BLOCK_TYPES = {"p", "h3", "image", "stat", "steps", "timeline", "compare",
               "list", "table", "quote", "callout"}

errors, warnings, posts = [], [], []
TOTAL_MIN, TOTAL_MAX = 1500, 2500  # docs/WRITING_RULES.md 0-2절 (요약+본문+이미지 설명+FAQ, 공백 제외)


def text_len(v):
    """블록 안 글자 수 (공백 제외, 이미지 경로·타입 이름 제외)."""
    if isinstance(v, str):
        return len("".join(v.split()))
    if isinstance(v, list):
        return sum(text_len(x) for x in v)
    if isinstance(v, dict):
        return sum(text_len(x) for k, x in v.items() if k not in ("type", "src", "alt", "tone", "ordered", "value", "suffix"))
    return 0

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
    secs = post.get("sections") or []
    body = text_len([s.get("heading", "") for s in secs]) + text_len([b for s in secs for b in s.get("blocks") or [] if b.get("type") != "image"])
    total = body + text_len([b for s in secs for b in s.get("blocks") or [] if b.get("type") == "image"]) \
        + text_len(post.get("summary")) + text_len(post.get("faq"))
    if total > TOTAL_MAX:
        warnings.append(f"{folder.name}: 글 전체 {total:,}자(본문 {body:,}자) — {TOTAL_MAX:,}자를 넘어요 (WRITING_RULES 0-2절)")
    elif total < TOTAL_MIN:
        warnings.append(f"{folder.name}: 글 전체 {total:,}자(본문 {body:,}자) — {TOTAL_MIN:,}자보다 짧아요 (WRITING_RULES 0-2절)")
    if not post.get("template"):
        warnings.append(f"{folder.name}: template 없음 (templitselec 템플릿을 먼저 고르세요)")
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
        "template": (post.get("template") or {}).get("id", ""),
    })

posts.sort(key=lambda p: (p.get("date") or "", p["slug"]), reverse=True)
write_json(INDEX_FILE, {"posts": posts})
print(f"글 {len(posts)}개 → {INDEX_FILE}")
if warnings:
    print("\n경고:")
    for w in warnings:
        print(" -", w)
if errors:
    print("\n오류:")
    for e in errors:
        print(" -", e)
    sys.exit(1)
