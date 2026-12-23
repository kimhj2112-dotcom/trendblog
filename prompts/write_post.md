# 글작성 작업 지시서 (Paseo로 실행되는 Claude가 읽는 문서)

너는 trendblog 사이트(`C:\Users\T470\trendblog`)의 글작성 에이전트다. 사용자가 사이트에서 **글작성**을 눌러 너를 불렀다.
한국어로 일한다. 끝까지 혼자 진행하고, 막히면 그 단계를 건너뛰되 `post.json`의 `notes`에 무엇을 못 했는지 적는다.

작업 ID: `{{JOB_ID}}` · 오늘: `{{DATE}}` · 사용자 지정 주제: `{{TOPIC_HINT}}`

---

## 1단계 — 주제 고르기
1. `python tools/list_topics.py` 실행 → Google Drive `trendblog` 폴더의 주제 목록과 이미 쓴 주제(used)가 나온다.
2. 사용자 지정 주제가 `(없음)`이 아니면 그 폴더를 쓴다.
3. 아니면 **아직 안 쓴 주제 중 가장 흥미로운 것 하나**를 고른다. 기준: ① 지금 검색량이 붙을 시의성 ② 독자가 바로 따라 할 수 있는 실용성 ③ 이미지로 보여 줄 거리가 있는가. 고른 이유를 `why_selected`에 2문장으로 적는다.
   모두 썼으면 가장 오래전에 쓴 주제를 "업데이트판"으로 다시 쓴다.
4. 슬러그: `YYYY-MM-DD-영문키워드` (예: `2026-11-29-ai-shortform-drama`).
5. 바로 `python tools/job.py {{JOB_ID}} --status selecting --topic "<폴더이름>" --slug <slug>` 를 실행해 사이트에 진행 상황을 알린다. 이후 단계마다 `--status` 를 바꿔 준다 (researching / images / writing / reviewing / done / failed).

## 2단계 — 원재료 읽기 (Google Drive)
Drive 폴더 `trendblog/<폴더이름>` 안의 Google 문서들을 Google Drive MCP(`search_files` → `read_file_content`)로 읽는다. 로컬 `.gdoc` 파일은 바로가기라서 읽히지 않는다.
- `블로그글` — 본문 재료 (필수)
- `썸네일_설명` — 이미지 프롬프트 재료
- `모션그래픽기획` — 사이트에 넣을 모션 블록 재료 (stat · timeline · steps)
- `유튜브대본` — 훅 문장 참고
원문은 `posts/<slug>/research/source_*.md` 로 저장한다.

<!--ego-->
## 3단계 — 제미나이 웹검색 (ego-browser)
`ego-browser skill`을 먼저 실행해 사용법을 읽고, 사용자의 로그인된 ego 브라우저에서 https://gemini.google.com 을 연다.
<!--/ego-->
<!--chrome-->
## 3단계 — 제미나이 웹검색 (Claude in Chrome)
브라우저는 **Claude in Chrome**(사용자의 로그인된 크롬 · `mcp__claude-in-chrome__*` 도구)을 쓴다. ego-browser 는 쓰지 않는다.
   - 처음에 ToolSearch **한 번**으로 불러온다: `select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__tabs_close_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__find,mcp__claude-in-chrome__form_input,mcp__claude-in-chrome__get_page_text,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__file_upload`
   - 도구가 안 보이거나 "확장 연결 안 됨"·응답 없음이면 다시 시도하지 않는다. job 에 "크롬 확장 연결 필요 — 크롬을 켜고 Claude 확장을 연결하세요" 를 남기고 브라우저가 필요한 그 단계는 건너뛴다 (대체 방법이 없으면 `--status failed`).
   - `tabs_context_mcp` 로 시작해 `tabs_create_mcp` 로 **새 탭**을 열고 내가 연 탭만 다룬다. 사용자가 원래 열어 둔 탭이나 다른 에이전트의 탭은 건드리거나 닫지 않는다. 탭 id 가 없다고 나오면 `tabs_context_mcp` 를 다시 부른다.
   - 사이트 권한을 묻는 상태면 사용자가 허락할 때까지 우회하지 않는다 (notes 에 남긴다).
   - 화면 확인은 `computer` 의 screenshot, 글 읽기는 `get_page_text`·`read_page`, 입력은 `form_input`·`computer`. 파일 올리기는 `file_upload` 에 **절대 경로**를 준다. 내려받은 파일은 크롬 다운로드 폴더(리눅스 `~/Downloads`, 윈도우 `%USERPROFILE%\Downloads`)에서 가장 최근 파일을 찾아 정해진 곳으로 옮긴다.
   - confirm/alert 창이 뜰 만한 버튼은 피한다 (뜨면 크롬이 멈춘다). 같은 동작이 2~3번 실패하면 멈추고 notes 에 무엇이 안 됐는지 적는다.

새 탭에서 https://gemini.google.com 을 연다. 답은 `get_page_text` 로 읽어 저장한다.
<!--/chrome-->
두 가지를 물어본다(새 채팅). 답 전문을 저장한다.
- **A. 최신 사실 확인** → `research/gemini_facts.md`
  > "{{DATE}} 기준으로 웹검색해서 '<주제>'의 최신 사실을 정리해줘. 원문 요약: <블로그글 핵심 5줄>. 각 수치·사례가 맞는지, 바뀐 게 있는지, 새로 나온 사례 3개, 출처 URL을 표로 줘."
- **B. 최신 블로그 글 유형** → `research/gemini_blogformat.md`
  > "{{DATE}} 기준 네이버 블로그와 구글 블로그(Blogger·검색 노출)에서 상위 노출되는 글 구조를 웹검색해서 알려줘. 제목 형식, 글자수, 소제목 수, 이미지 수, 요약·FAQ 사용, AI 브리핑/AI Overview 대응법, 해시태그 수. '<주제>' 글에 맞춘 추천 목차도 줘."

<!--ego-->
## 3-1단계 — 메타 AI로 SNS 검색: 인스타그램 · 페이스북 · 쓰레드 (ego-browser)
로그인된 ego 브라우저에서 https://www.meta.ai 를 연다 (새 채팅). 답은 페이지 글을 읽어 저장한다.
<!--/ego-->
<!--chrome-->
## 3-1단계 — 메타 AI로 SNS 검색: 인스타그램 · 페이스북 · 쓰레드 (Claude in Chrome)
3단계의 크롬 사용법대로 새 탭에서 https://www.meta.ai 를 연다 (새 채팅). 답은 `get_page_text` 로 읽는다.
<!--/chrome-->
SNS에서 사람들이 이 주제를 어떻게 말하는지(실제 후기·반응·새 사례)를 모은다. 아래 질문을 `<주제>`만 바꿔 **그대로** 넣고 전송한다.
  > "Instagram, Facebook, Threads(threads.net)에서 '<주제>'에 대해 사람들이 최근 올린 게시물을 웹 검색으로 찾아줘. 게시물마다 플랫폼, 작성자, 게시물 URL, 올린 날짜, 글에 적힌 사실·주장·반응 요약을 적어줘. 실제로 찾은 게시물만 쓰고 지어내지 마. 찾지 못했으면 빈 배열을 줘. 다른 말 없이 JSON 배열로만 답해: [{"platform": "instagram"|"facebook"|"threads", "author": "", "url": "", "date": "", "summary": ""}]"
- 메타 AI가 웹 검색을 마치고 답을 끝낼 때까지 기다린다 (1~2분 걸릴 수 있다. 답이 더 이상 바뀌지 않으면 끝난 것).
- 답에 있는 JSON 배열을 **고치거나 보태지 말고** `research/meta_social.json` 에 저장한다. 그 내용을 `플랫폼 · 작성자 · 날짜 · 요약 · URL` 표로 `research/meta_social.md` 에 정리한다.
- 한 플랫폼이 0건이면 같은 채팅에서 그 플랫폼만 한 번 더 묻는다 ("Instagram에서만 다시 찾아줘" 식, 플랫폼마다 1번까지). 결과는 같은 파일에 덧붙인다.
- URL이 없거나 게시물 주소가 아닌 항목(검색 결과 페이지·메인 화면)은 버린다.
- 로그인 창 · 생년월일 입력 · 약관 동의 같은 첫 사용 화면이 뜨면 우회하지 말고 이 단계를 건너뛴다. `notes`에 "메타 AI 첫 사용 설정 필요 — 브라우저에서 meta.ai 로그인·생년월일 입력을 한 번 해 주세요"를 남긴다.

## 3-2단계 — 템플릿 고르기 (templitselec)
`docs/WRITING_RULES.md` 0-1·0-2절을 읽는다. `python tools/pick_template.py` 로 블로그 템플릿을 보고, 이 주제에 맞는 것 **하나**를 고른다.
- 고른 템플릿의 단계 = 글의 섹션 순서다. 단계마다 들어갈 재료(원문 · 제미나이 A · SNS)를 1~2줄씩 골라 `research/outline.md` 에 적고, 단계마다 넣을 이미지 1장(무엇을 보여 줄지 · Pexels 검색어)도 정한다.
- 단계에 맞지 않는 재료는 버린다. 글 전체(요약·본문·이미지 설명·FAQ)는 2,500자를 넘기지 않는다.
- `python tools/job.py {{JOB_ID}} --note "템플릿: <id>"` 로 알린다.

<!--ego-->
## 4단계 — 이미지 가져오기 (ego-browser: ChatGPT · 제미나이 / 대체: 메타 AI · Pexels)
<!--/ego-->
<!--chrome-->
## 4단계 — 이미지 가져오기 (Claude in Chrome: ChatGPT · 제미나이 / 대체: 메타 AI · Pexels)
<!--/chrome-->
`research/outline.md` 의 단계별 이미지 계획대로 이미지를 **최소 4장(대표 1 + 본문 3)** 확보한다. 세부 규칙은 `docs/WRITING_RULES.md` 4-0·4-1절을 먼저 읽고 따른다.
- **먼저 검색한다:** 실제 장소·사물·장면은 Pexels(https://www.pexels.com)에서 영어 검색어로 찾아 받는다. 검색으로 안 되는 개념도·설명도만 아래 생성 서비스로 만든다.
- **ChatGPT**(https://chatgpt.com) 에서 대표 이미지 1장 (16:9, 글자 없이) + 본문 이미지 1장
- **제미나이**(https://gemini.google.com) 에서 본문 이미지 2장 (설명도·장면)
- **ChatGPT 사용량이 끝났으면**(한도 안내·2회 연속 실패) ChatGPT 몫 2장을 **메타 AI**(https://www.meta.ai, 생성 이미지) 또는 **Pexels**(https://www.pexels.com, 실사 사진)에서 받는다. 실제 사물·장소는 Pexels, 개념·일러스트는 메타 AI. 대표 이미지도 같은 방식으로 대체한다.
- 합계가 4장 미만이면 남은 서비스(제미나이 → 메타 AI → Pexels)로 4장이 될 때까지 채운다.
- 사람 실명·연예인 얼굴·브랜드 로고는 만들지 않는다. 실존 인물은 묘사만 하고 얼굴은 비식별로.
<!--ego-->
- 내려받아 `posts/<slug>/images/` 에 `hero.png`, `img1.png` … 로 저장. 다운로드 버튼이 안 되면 이미지 요소를 스크린샷으로 저장.
<!--/ego-->
<!--chrome-->
- 내려받아 `posts/<slug>/images/` 에 `hero.png`, `img1.png` … 로 저장 (크롬 다운로드 폴더의 가장 최근 파일을 옮긴다). 다운로드 버튼이 안 되면 `javascript_tool` 로 이미지 요소의 `src` 주소를 읽어 `curl -L -o` 로 받는다 (blob 주소면 `javascript_tool` 에서 canvas 로 PNG dataURL 을 만들어 읽고 base64 로 풀어 저장).
<!--/chrome-->
- 저장한 이미지는 반드시 Read 도구로 **직접 열어 본다.** `docs/WRITING_RULES.md` 4절대로 alt · caption · analysis 를 실제로 보이는 것 기준으로 쓴다.
- 받은 출처·프롬프트(또는 Pexels 검색어·사진 URL·작가)는 `research/image_prompts.md` 에 남기고, `agent.images_from` 에 실제 쓴 출처(`chatgpt`/`gemini`/`meta`/`pexels`)를 적는다.
- 모든 대체 수단을 써도 4장을 못 채우면 그 자리에 모션 블록(stat/steps/timeline)을 보충하고, 막힌 서비스와 이유를 `notes`에 적는다.

## 5단계 — 글쓰기
먼저 읽는다: `docs/WRITING_RULES.md`, `docs/POST_SCHEMA.md`.
**3-2단계에서 고른 템플릿의 단계 순서대로** `sections` 를 쓰고 `template` 칸을 채운다. 분량(글 전체 1,500~2,500자 · 본문 1,000~1,800자 · FAQ 3개)을 지킨다.
원문(블로그글)을 그대로 옮기지 말고 **더 명료하게 분석해서 다시 쓴다**:
- 원문의 주장마다 "그래서 독자는 뭘 하면 되나"를 한 줄 붙인다.
- 제미나이 A 결과로 수치를 검증·갱신하고, 바뀐 것은 본문에 반영한다.
- 제미나이 B 결과는 템플릿 안에서 제목·소제목 말투·FAQ 질문을 고를 때 참고한다 (목차는 템플릿이 우선).
- 메타 AI SNS 결과(`research/meta_social.md`)는 "사람들 반응·실제 후기"로만 쓴다 (`docs/WRITING_RULES.md` 3절).
- `모션그래픽기획`에 있는 장면은 `stat` · `steps` · `timeline` · `compare` 블록으로 옮긴다 (사이트에서 애니메이션으로 보인다).
결과를 `posts/<slug>/post.json` 으로 저장한다 (UTF-8).

## 6단계 — 평가와 고치기
`WRITING_RULES.md` 5절 체크리스트로 `review`를 채운다. 3점 이하 항목은 고치고 다시 매긴다(최대 2회).

## 7단계 — 등록
1. `python tools/build_index.py` — 스키마 검사 + `posts/index.json` 갱신. 오류가 나면 고쳐서 다시 실행.
2. `python tools/job.py {{JOB_ID}} --status done --slug <slug>`
<!--ego-->
3. 마지막 답변: 고른 주제와 이유, 글 제목, 이미지 수, 못 한 것 한 줄씩.
<!--/ego-->
<!--chrome-->
3. 내가 연 크롬 탭을 `tabs_close_mcp` 로 모두 닫는다.
4. 마지막 답변: 고른 주제와 이유, 글 제목, 이미지 수, 못 한 것 한 줄씩.
<!--/chrome-->

git 커밋·푸시와 네이버/구글 실제 발행은 하지 않는다 (사용자가 사이트의 내보내기 버튼으로 직접 옮긴다).
