# post.json 형식

`posts/<slug>/post.json`. 이미지 경로는 `images/hero.png` 처럼 글 폴더 기준 상대 경로.
본문 문자열 안에서는 `**굵게**` 만 쓴다 (네이버·구글 복사 시 그대로 변환됨).

```json
{
  "slug": "2026-11-29-ai-shortform-drama",
  "title": "촬영 없이 2,400만 뷰? AI 숏폼 드라마, 15초 공식부터",
  "subtitle": "한 줄 부제",
  "date": "2026-11-29",
  "category": "AI·영상",
  "accent": "#7c5cff",
  "source": { "folder": "2026-11-29_01_AI숏폼드라마", "docs": ["블로그글", "썸네일_설명"] },
  "why_selected": "왜 이 주제를 골랐는지 2문장",
  "template": { "id": "blog-howto", "name": "하우투(방법) 글", "why": "templitselec 에서 고른 이유 한 줄" },
  "summary": ["3줄 요약 1", "2", "3"],
  "hero": { "src": "images/hero.png", "alt": "...", "caption": "... (AI 생성 이미지)" },
  "sections": [
    {
      "heading": "소제목 (H2)",
      "blocks": [
        { "type": "p", "text": "문단" },
        { "type": "h3", "text": "작은 제목" },
        { "type": "image", "src": "images/img1.png", "alt": "...", "caption": "...", "analysis": ["읽을 포인트1", "포인트2"] },
        { "type": "stat", "items": [{ "value": 2400, "suffix": "만 뷰", "label": "AI 크리스마스 드라마" }] },
        { "type": "steps", "items": [{ "title": "0~3초 기대", "text": "..." }] },
        { "type": "timeline", "items": [{ "time": "0s", "title": "...", "text": "..." }] },
        { "type": "compare", "left": { "title": "이전", "items": ["..."] }, "right": { "title": "지금", "items": ["..."] } },
        { "type": "list", "ordered": false, "items": ["..."] },
        { "type": "table", "headers": ["도구", "용도"], "rows": [["Kling", "영상 변환"]] },
        { "type": "quote", "text": "...", "cite": "출처" },
        { "type": "callout", "tone": "tip | warn | info", "text": "..." }
      ]
    }
  ],
  "faq": [{ "q": "질문", "a": "답" }],
  "cta": "마무리 행동 유도 문장 (질문형 권장)",
  "hashtags": ["AI드라마", "숏폼"],
  "seo": {
    "naver_keywords": ["AI 숏폼 드라마"],
    "google_title": "60자 이내",
    "meta_description": "150자 이내"
  },
  "blog_format_notes": "제미나이 B 조사에서 반영한 최신 유형 요약",
  "sources": [{ "title": "출처 이름", "url": "https://..." }],
  "review": [{ "item": "훅", "score": 4, "why": "..." }],
  "notes": ["못 한 것 / 사용자 확인 필요"],
  "agent": { "job_id": "...", "images_from": ["chatgpt", "gemini"] }   // 실제 쓴 출처: chatgpt | gemini | meta | pexels
}
```

필수: `slug, title, date, summary, sections`. 나머지는 있으면 화면에 나온다.
