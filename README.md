# trendblog · 트렌드 블로그 작업실

**글작성** 버튼 한 번 → Paseo가 Claude 에이전트를 실행 → Drive `trendblog`에서 가장 흥미로운 주제를 골라 → 제미나이 웹검색·최신 블로그 유형 조사 → ChatGPT·제미나이 이미지 → Claude가 이미지와 본문을 분석해 다시 쓰고 → 사이트에 모션그래픽 글로 등록. 완성된 글은 네이버·구글 블로그로 복사해서 옮긴다.

## 실행
`start.bat` 더블클릭 (또는 `python server.py`) → http://localhost:8770

필요한 것: Python 3.10+, Node + Paseo CLI(`npm i -g @getpaseo/cli`, 데몬 실행 중), Google Drive for desktop(`G:\내 드라이브\trendblog`), ego 브라우저에 ChatGPT·제미나이 로그인, Claude Code에 Google Drive 커넥터.

| 환경변수 | 기본값 | 설명 |
|---|---|---|
| `TRENDBLOG_PORT` | 8770 | |
| `TRENDBLOG_HOST` | 127.0.0.1 | `0.0.0.0` 이면 폰(Tailscale)에서 접속 가능. 버튼이 에이전트를 실행하므로 신뢰하는 망에서만 |
| `TRENDBLOG_DRIVE` | `G:\내 드라이브\trendblog` | |
| `TRENDBLOG_PROVIDER` | claude | Paseo provider (예: `claude/claude-opus-5-5`) |
| `TRENDBLOG_MODE` | (비움) | 비우면 에이전트가 명령마다 Paseo 앱에서 허가를 묻는다. `auto` 면 묻지 않고 끝까지 진행 |

## 구조
```
index.html / post.html     메인(글작성 버튼·진행 상황·재료) / 글 화면(모션·내보내기)
assets/                    style.css, app.js, post.js
server.py                  정적 서버 + API (/api/write → paseo run)
prompts/write_post.md      에이전트 작업 지시서 ← 흐름을 바꾸려면 여기를 고친다
docs/WRITING_RULES.md      글작성 규칙 (skillallabout 레시피 + 옵시디언 대본규칙·AI제작 4원칙)
docs/POST_SCHEMA.md        post.json 형식
tools/                     list_topics.py · job.py · build_index.py
posts/<slug>/              post.json, images/, research/ (제미나이 원문 답)
data/jobs.json             작업 상태 (git 제외)
```

## 블로그로 옮기기 (글 화면 오른쪽 패널)
- **🚀 네이버에 자동 입력**: ego 브라우저(네이버 로그인 상태)가 글쓰기 화면을 열고 제목 · 본문 · 사진을 제자리에 넣은 뒤 **발행 직전에 멈춘다**. 진행 상황은 버튼 아래 막대. (`tools/naver_fill.mjs`, `/api/naver/fill`)
- **🧭 네이버 단계별 올리기**: 제목 복사 → 본문 복사 → `📷 [이미지 n]` 줄 클릭 후 '이미지 n 복사'를 Ctrl+V → 태그 → 발행 전 확인. 체크는 브라우저에 저장된다.
- 확인한 사실(2026-12-01): 스마트에디터 ONE은 붙여넣은 HTML 속 `<img>`를 업로드하지 않는다(base64는 사라지고 localhost 주소는 남아 발행 뒤 깨짐). **이미지 클립보드 Ctrl+V**와 **파일 업로드**만 네이버 서버(blogfiles.pstatic.net)에 올라간다. 소제목 · 굵게 · 글자색/크기 · 인용구 · 표 · 구분선은 붙여넣기로 유지된다.
- **구글 블로거 HTML 복사**: 글쓰기 → HTML 보기에 붙여넣기. FAQ 구조화 데이터 포함. 이미지는 업로드 후 주소 교체.
- **마크다운 / 해시태그** 복사.
