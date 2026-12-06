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
  if (!serverOk) { $("#writeHint").textContent = "서버 없이 열려 있어요 — start.bat 으로 실행하면 글작성이 켜집니다"; $("#btnWrite").disabled = true; return; }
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

function observe() {
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: .12 });
  document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
}

$("#btnWrite").addEventListener("click", () => write(null));
$("#topicList").addEventListener("click", (e) => { const b = e.target.closest("[data-topic]"); if (b) write(b.dataset.topic); });

(async () => { await loadPosts(); loadTopics().catch(() => {}); loadJobs().catch((e) => ($("#writeHint").textContent = `상태 확인 실패: ${e.message}`)); })();
