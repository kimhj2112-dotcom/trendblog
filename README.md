# trendblog · 트렌드 블로그 작업실

**글작성** 버튼 한 번 → Paseo가 Claude 에이전트를 실행 → Drive `trendblog`에서 가장 흥미로운 주제를 골라 → 제미나이 웹검색·최신 블로그 유형 조사 → ChatGPT·제미나이 이미지 → Claude가 이미지와 본문을 분석해 다시 쓰고 → 사이트에 모션그래픽 글로 등록. 완성된 글은 네이버·구글 블로그로 복사해서 옮긴다.

## 주제만 넣고 글쓰기 (메인 화면 맨 위)
주제 한 줄(4~300자)을 넣고 **✨ 이 주제로 글작성** → Claude가 웹검색으로 재료를 모으고 → 제미나이 · SNS 확인 → 사진 → 글 → 평가 → 등록까지 혼자 한다. Drive 재료는 쓰지 않는다. "5곳", "순위", "선정 이유"처럼 주제에 적은 조건을 지킨다. 지시서는 `prompts/write_from_topic.md` (`/api/topic`).

## 대본으로 글쓰기 (메인 화면 폼)
대본(유튜브·쇼츠 대본, 블로그 초안)을 붙여 넣고 **📝 대본으로 글작성** → Claude가 대본을 뼈대로 삼고, 장면마다 ChatGPT·제미나이에서 이미지를 받아(각 0~4장) 블로그 글로 다시 쓴다. 이미지는 글마다 최소 4장이고, ChatGPT 사용량이 끝나면 메타 AI(생성) 또는 Pexels(실사 사진)로 대신 받는다 (`docs/WRITING_RULES.md` 4-1절). 제미나이 웹검색 사실 확인은 체크로 켜고 끈다. 대본은 `data/scripts/<작업ID>.md`에 저장되고 지시서는 `prompts/write_from_script.md` (`/api/script`). 입력 중인 대본은 브라우저에 임시 저장된다.

## 실행
`start.bat` 더블클릭 (또는 `python server.py`) → http://localhost:8770

필요한 것: Python 3.10+, Node + Paseo CLI(`npm i -g @getpaseo/cli`, 데몬 실행 중), Google Drive for desktop(`G:\내 드라이브\trendblog`), 브라우저(윈도우: ego 브라우저 · 리눅스: 구글 크롬 + Claude 확장)에 ChatGPT·제미나이·메타 AI 로그인 — 메타 AI는 이미지 대체와 인스타그램·페이스북·쓰레드 검색에 쓴다 (meta.ai 첫 사용 시 생년월일 입력을 한 번 해 둔다) (Pexels는 로그인 없이 다운로드 가능), Claude Code에 Google Drive 커넥터.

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
prompts/write_from_topic.md   주제만 넣고 글쓰기 지시서
prompts/write_from_script.md  대본으로 글쓰기 지시서
docs/WRITING_RULES.md      글작성 규칙 (skillallabout 레시피 + 옵시디언 대본규칙·AI제작 4원칙)
docs/POST_SCHEMA.md        post.json 형식
tools/                     list_topics.py · job.py · build_index.py
posts/<slug>/              post.json, images/, research/ (제미나이 원문 답)
data/jobs.json             작업 상태 (git 제외)
```

## 글 고치기 (글 화면 ‘✏️ 제목 · 내용 수정’ 탭)
글 화면 위의 탭에서 제목 · 부제 · 3줄 요약 · 소제목 · 문단 · 목록 · 단계 · 표 · 이미지 설명 · FAQ · 마무리 · 해시태그를 칸마다 고치고 **💾 저장** → `post.json`과 `posts/index.json`에 반영 (`/api/post/save`). 저장 전 글은 `data/backups/<slug>/`에 남는다. 문단 추가 · 삭제 · 순서는 탭 아래 ‘고급 — post.json 직접 고치기’. 다른 곳(에이전트 등)에서 그 사이 글이 바뀌었으면 저장을 막는다. 주소 끝에 `#edit`을 붙이면 수정 탭으로 바로 열린다.

## 블로그로 옮기기 (글 화면 오른쪽 패널)
- **🚀 네이버에 자동 입력**: ego 브라우저(네이버 로그인 상태)가 글쓰기 화면을 열고 제목 · 본문 · 사진을 제자리에 넣은 뒤 **발행 직전에 멈춘다**. 진행 상황은 버튼 아래 막대. (`tools/naver_fill.mjs`, `/api/naver/fill`)
- **🧭 네이버 단계별 올리기**: 제목 복사 → 본문 복사 → `📷 [이미지 n]` 줄 클릭 후 '이미지 n 복사'를 Ctrl+V → 태그 → 발행 전 확인. 체크는 브라우저에 저장된다.
- 확인한 사실(2026-12-01): 스마트에디터 ONE은 붙여넣은 HTML 속 `<img>`를 업로드하지 않는다(base64는 사라지고 localhost 주소는 남아 발행 뒤 깨짐). **이미지 클립보드 Ctrl+V**와 **파일 업로드**만 네이버 서버(blogfiles.pstatic.net)에 올라간다. 소제목 · 굵게 · 글자색/크기 · 인용구 · 표 · 구분선은 붙여넣기로 유지된다.
- 바뀐 점(2026-12-08): PC가 잠겨 있거나 원격(Paseo)으로 누르면 Windows 클립보드가 '권한 거부'로 막혀 이미지 1에서 멈췄다. 이제 자동 입력은 클립보드를 쓰지 않는다 — 본문은 에디터의 숨은 `input_buffer`에 paste 이벤트로, 이미지는 [사진] 버튼 파일 선택창으로 올린다. 실패하면 클립보드 방식으로 한 번 더 시도하고, 한 조각이 실패해도 나머지는 계속 넣는다.
- **구글 블로거 HTML 복사**: 글쓰기 → HTML 보기에 붙여넣기. FAQ 구조화 데이터 포함. 이미지는 업로드 후 주소 교체.
- **마크다운 / 해시태그** 복사.
