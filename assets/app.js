// 메인 화면: 글 목록 · Drive 재료 · 글작성(Paseo) 버튼
const $ = (s) => document.querySelector(s);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STEPS = ["queued", "selecting", "researching", "images", "writing", "reviewing", "done"];
const LABEL = { queued: "대기", selecting: "주제 선정", researching: "제미나이 조사", images: "이미지 수집", writing: "글쓰기", reviewing: "평가·퇴고", done: "완료", failed: "실패" };
const ACTIVE = new Set(STEPS.slice(0, 6));
let serverOk = true;

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600);
}

async function api(path, opts) {
  const r = await fetch(path, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || r.statusText), { data, status: r.status });
  return data;
}

async function loadPosts() {
  let posts = [];
  try { posts = (await api("api/posts")).posts; }
  catch { serverOk = false; try { posts = (await (await fetch("posts/index.json")).json()).posts; } catch {} }
  $("#postCount").textContent = `${posts.length}편`;
  $("#cards").innerHTML = posts.length ? posts.map((p) => `
    <a class="card reveal" href="post.html?slug=${encodeURIComponent(p.slug)}" style="--c:${esc(p.accent || "")}">
      <div class="thumb">${p.hero ? `<img src="posts/${esc(p.slug)}/${esc(p.hero)}" alt="" loading="lazy">` : `<div class="ph">${esc(p.title)}</div>`}</div>
      <div class="body">
        <div class="meta"><span>${esc(p.date)}</span>${p.category ? `<span>· ${esc(p.category)}</span>` : ""}<span>· 이미지 ${p.images}</span></div>
        <h3>${esc(p.title)}</h3>
        <p>${esc((p.summary || [])[0] || p.subtitle || "")}</p>
      </div>
    </a>`).join("") : `<div class="empty">아직 완성된 글이 없어요. 위의 <b>글작성</b>을 눌러 첫 글을 만들어 보세요.</div>`;
  observe();
}

async function loadTopics() {
  if (!serverOk) { $("#topicList").innerHTML = `<div class="empty">서버(python server.py)로 열면 Drive 재료가 보여요.</div>`; return; }
  const d = await api("api/topics");
  $("#driveInfo").textContent = d.available ? `${d.topics.length}개 주제 · ${d.topics.filter((t) => !t.used).length}개 미사용` : "Drive 폴더를 찾지 못함";
  $("#topicList").innerHTML = d.topics.map((t) => `
    <div class="topic ${t.used ? "used" : ""}">
      <div class="name">${esc(t.folder.replace(/^\d{4}-\d{2}-\d{2}_\d+_/, ""))}</div>
      <div class="hint">${esc(t.folder)}</div>
      <div class="docs">${t.docs.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}${t.used ? `<span class="chip ok">글 ${t.posts.length}편</span>` : ""}</div>
      <button class="btn" data-topic="${esc(t.folder)}">이 주제로 글작성</button>
    </div>`).join("") || `<div class="empty">trendblog 폴더가 비어 있어요.</div>`;
}

function jobHtml(j) {
  const st = j.status || "queued";
  const idx = STEPS.indexOf(st);
  const cls = j.stale ? "stale" : st === "done" ? "done" : st === "failed" ? "failed" : "active";
  const title = j.topic ? j.topic.replace(/^\d{4}-\d{2}-\d{2}_\d+_/, "") : "주제 자동 선정 중";
  const sub = j.stale ? `에이전트가 '${esc(j.agent_status)}' 상태로 멈췄어요 — Paseo 앱에서 확인하세요`
    : `${LABEL[st] || st}${j.agent_id ? ` · Paseo ${esc(j.agent_id.slice(0, 7))}` : ""} · ${esc((j.updated || j.created || "").replace("T", " "))}`;
  const link = st === "done" && j.slug ? `<a class="btn" href="post.html?slug=${encodeURIComponent(j.slug)}">글 보기</a>` : "";
  const log = (j.log || []).slice(-1).map((l) => `<div class="s">${esc(l)}</div>`).join("");
  return `<div class="job ${cls}"><span class="pulse"></span>
    <div><div class="t">${esc(title)}</div><div class="s">${sub}</div>${log}
      <div class="steps-bar">${STEPS.map((_, i) => `<i class="${i <= idx ? "on" : ""}"></i>`).join("")}</div></div>${link}</div>`;
}

let lastDone = new Set();
async function loadJobs() {
  if (!serverOk) { $("#writeHint").textContent = "서버 없이 열려 있어요 — start.bat 으로 실행하면 글작성이 켜집니다"; $("#btnWrite").disabled = true; $("#btnScript").disabled = true; $("#btnSubject").disabled = true; return; }
  const { jobs } = await api("api/jobs");
  // 진행 중인 작업만 표시 (완료·실패·멈춘 작업은 숨김)
  const recent = jobs.filter((j) => ACTIVE.has(j.status) && !j.stale);
  $("#jobs").innerHTML = recent.map(jobHtml).join("");
  const running = jobs.some((j) => ACTIVE.has(j.status) && !j.stale);
  $("#btnWrite").classList.toggle("busy", running);
  $("#writeHint").textContent = running ? "Claude가 작업 중이에요. 진행 상황이 아래에 실시간으로 보입니다." : "누르면 Paseo에서 Claude 에이전트가 시작됩니다 (10~25분)";
  const done = new Set(jobs.filter((j) => j.status === "done").map((j) => j.id));
  if ([...done].some((id) => !lastDone.has(id)) && lastDone.size) { toast("새 글이 완성됐어요!"); loadPosts(); loadTopics(); }
  lastDone = done.size ? done : new Set(["_"]);
  clearTimeout(loadJobs.t); loadJobs.t = setTimeout(loadJobs, running ? 4000 : 15000);
}

async function write(topic, force = false) {
  const btn = $("#btnWrite"); btn.disabled = true;
  try {
    const job = await api("api/write", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic, force }) });
    toast(`Paseo에서 Claude가 시작됐어요 (${(job.agent_id || "").slice(0, 7)})`);
  } catch (e) {
    if (e.status === 409 && confirm("이미 진행 중인 글작성이 있어요. 하나 더 시작할까요?")) return write(topic, true);
    toast(`실패: ${e.message}`);
  } finally { btn.disabled = false; loadJobs(); }
}

// 주제만 넣고 글쓰기 (시작에 실패하면 넣은 주제는 그대로 남는다)
async function submitSubject(force = false) {
  const input = $("#subject"), btn = $("#btnSubject");
  const subject = input.value.trim();
  if (subject.length < 4) return toast("주제를 4자 이상 적어 주세요");
  btn.disabled = true;
  try {
    const job = await api("api/topic", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject, force }) });
    toast(`이 주제로 글작성을 시작했어요 (${(job.agent_id || "").slice(0, 7)})`);
    input.value = "";
  } catch (e) {
    if (e.status === 409 && confirm("이미 진행 중인 글작성이 있어요. 하나 더 시작할까요?")) return submitSubject(true);
    if (e.status === 404) return toast("서버가 옛 버전이에요 — 서버를 껐다 켜 주세요");
    toast(`실패: ${e.message}`);
  } finally { btn.disabled = false; loadJobs(); }
}
$("#subjectForm").addEventListener("submit", (e) => { e.preventDefault(); submitSubject(); });

// 대본으로 글쓰기 폼 (입력 중인 대본은 브라우저에 임시 저장)
const form = $("#scriptForm");
const F = form.elements;
const DRAFT = "trendblog.scriptDraft";
function saveDraft() {
  const d = Object.fromEntries(new FormData(form)); d.research = F.research.checked;
  localStorage.setItem(DRAFT, JSON.stringify(d));
  $("#scriptCount").textContent = `${F.script.value.trim().length.toLocaleString()}자`;
}
try {
  const d = JSON.parse(localStorage.getItem(DRAFT) || "null");
  if (d) for (const [k, v] of Object.entries(d)) { const el = form.elements[k]; if (!el) continue; if (el.type === "checkbox") el.checked = v; else el.value = v; }
} catch {}
saveDraft();
form.addEventListener("input", saveDraft);

async function submitScript(force = false) {
  const btn = $("#btnScript");
  const body = {
    title: F.title.value.trim(), category: F.category.value.trim(), memo: F.memo.value.trim(),
    script: F.script.value.trim(), chatgpt: +F.chatgpt.value, gemini: +F.gemini.value,
    research: F.research.checked, force,
    templates: [...document.querySelectorAll("#tplPick input:checked")].map((i) => i.value),
  };
  if (body.script.length < 200) return toast("대본을 200자 이상 넣어 주세요");
  if (body.chatgpt + body.gemini === 0) return toast("이미지를 1장 이상 골라 주세요");
  btn.disabled = true;
  try {
    const job = await api("api/script", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    toast(`대본으로 글작성을 시작했어요 (${(job.agent_id || "").slice(0, 7)})`);
    localStorage.removeItem(DRAFT); form.reset(); saveDraft(); syncPick();
    $(".hero").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    if (e.status === 409 && confirm("이미 진행 중인 글작성이 있어요. 하나 더 시작할까요?")) return submitScript(true);
    if (e.status === 404) return toast("서버가 옛 버전이에요 — start.bat 창을 닫고 다시 실행해 주세요");
    toast(`실패: ${e.message}`);
  } finally { btn.disabled = false; loadJobs(); }
}
form.addEventListener("submit", (e) => { e.preventDefault(); submitScript(); });

// 참고 템플릿: 링크 등록 · 목록 · 대본 폼에서 고르기
const PLATFORM = { miricanvas: "미리캔버스", figma: "Figma", wix: "Wix", canva: "Canva", other: "기타" };
const FOCUS = { layout: "레이아웃", color: "색감", thumbnail: "썸네일", structure: "글 구조", font: "글꼴·소제목" };
const PICKED = "trendblog.pickedTemplates";
let tplMax = 3;
async function loadTemplates() {
  if (!serverOk) { $("#tplList").innerHTML = `<div class="empty">서버(start.bat)로 열면 템플릿을 등록할 수 있어요.</div>`; $("#btnTpl").disabled = true; return; }
  const d = await api("api/templates");
  tplMax = d.max_pick || 3;
  const items = d.templates.slice().reverse();
  $("#tplList").innerHTML = items.map((t) => `
    <div class="tpl">
      <div class="top"><span class="chip">${esc(PLATFORM[t.platform] || "기타")}</span><button class="del" data-del="${esc(t.id)}" type="button">삭제</button></div>
      <div class="name">${esc(t.name)}</div>
      <a class="url" href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.url)}</a>
      <div class="chips">${(t.focus || []).map((f) => `<span class="chip ok">${esc(FOCUS[f] || f)}</span>`).join("")}</div>
      ${t.memo ? `<div class="memo">${esc(t.memo)}</div>` : ""}
    </div>`).join("") || `<div class="empty">아직 등록한 템플릿이 없어요. 위 사이트에서 마음에 드는 템플릿 링크를 복사해 넣어 보세요.</div>`;
  const picked = new Set(JSON.parse(localStorage.getItem(PICKED) || "[]"));
  $("#tplPick").innerHTML = items.map((t) => `
    <label><input type="checkbox" value="${esc(t.id)}" ${picked.has(t.id) ? "checked" : ""}> ${esc(PLATFORM[t.platform] || "기타")} · ${esc(t.name)}</label>`).join("")
    || `<span class="none">등록한 템플릿이 없어요 — <a href="#templates">참고 템플릿</a>에서 링크를 추가하세요</span>`;
  syncPick();
}
function syncPick() {
  const boxes = [...document.querySelectorAll("#tplPick input")];
  const on = boxes.filter((b) => b.checked);
  boxes.forEach((b) => (b.disabled = !b.checked && on.length >= tplMax));
  $("#tplPickCount").textContent = on.length ? `${on.length}/${tplMax}개 선택 — Claude가 이 템플릿의 구조·분위기를 참고해요` : `(선택 · 최대 ${tplMax}개)`;
  localStorage.setItem(PICKED, JSON.stringify(on.map((b) => b.value)));
}
$("#tplPick").addEventListener("change", syncPick);

const tplForm = $("#tplForm");
tplForm.elements.url.addEventListener("input", (e) => {
  const sel = tplForm.elements.platform; if (sel.dataset.touched) return;
  const host = (() => { try { return new URL(e.target.value).hostname; } catch { return ""; } })();
  sel.value = Object.keys(PLATFORM).find((k) => k !== "other" && (host === `${k}.com` || host.endsWith(`.${k}.com`))) || (host ? "other" : "");
});
tplForm.elements.platform.addEventListener("change", (e) => (e.target.dataset.touched = "1"));
tplForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = tplForm.elements;
  const body = { url: f.url.value.trim(), platform: f.platform.value, name: f.name.value.trim(), memo: f.memo.value.trim(),
    focus: [...tplForm.querySelectorAll("input[name=focus]:checked")].map((i) => i.value) };
  $("#btnTpl").disabled = true;
  try {
    const t = await api("api/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    toast(`템플릿을 등록했어요: ${t.name}`);
    tplForm.reset(); delete f.platform.dataset.touched;
    const picked = JSON.parse(localStorage.getItem(PICKED) || "[]");
    if (picked.length < tplMax) localStorage.setItem(PICKED, JSON.stringify([...picked, t.id]));
    await loadTemplates();
  } catch (err) {
    toast(err.status === 404 ? "서버가 옛 버전이에요 — start.bat 창을 닫고 다시 실행해 주세요" : `실패: ${err.message}`);
  } finally { $("#btnTpl").disabled = false; }
});
$("#tplList").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-del]"); if (!b || !confirm("이 템플릿을 지울까요?")) return;
  try { await api("api/templates/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.dataset.del }) }); loadTemplates(); }
  catch (err) { toast(`실패: ${err.message}`); }
});

function observe() {
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: .12 });
  document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
}

$("#btnWrite").addEventListener("click", () => write(null));
$("#topicList").addEventListener("click", (e) => { const b = e.target.closest("[data-topic]"); if (b) write(b.dataset.topic); });

(async () => { await loadPosts(); loadTopics().catch(() => {}); loadTemplates().catch(() => {}); loadJobs().catch((e) => ($("#writeHint").textContent = `상태 확인 실패: ${e.message}`)); })();
