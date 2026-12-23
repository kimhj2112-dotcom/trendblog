// 글 화면: post.json 렌더링 + 모션 + 네이버/구글 내보내기
const $ = (s) => document.querySelector(s);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inl = (s = "") => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const slug = new URLSearchParams(location.search).get("slug");
const base = `posts/${encodeURIComponent(slug || "")}/`;
const src = (p) => (/^https?:/.test(p) ? p : base + p);
let post;

function toast(msg) {
  const t = $("#toast"), dlg = $("#naverGuide"), host = dlg?.open ? dlg : document.body;
  if (t.parentElement !== host) host.append(t); // 모달(top layer) 위에서도 보이게
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2400);
}

// ---------- 블록 렌더 (사이트용) ----------
const R = {
  p: (b) => `<p>${inl(b.text)}</p>`,
  h3: (b) => `<h3>${inl(b.text)}</h3>`,
  image: (b) => `<figure class="reveal"><img src="${esc(src(b.src))}" alt="${esc(b.alt)}" loading="lazy">
    ${b.caption ? `<figcaption>${inl(b.caption)}</figcaption>` : ""}
    ${b.analysis?.length ? `<div class="analysis"><b>이미지에서 볼 것</b><ul>${b.analysis.map((a) => `<li>${inl(a)}</li>`).join("")}</ul></div>` : ""}</figure>`,
  stat: (b) => `<div class="stats stagger">${b.items.map((s) => `<div class="stat"><div class="v" data-count="${Number(s.value) || 0}" data-suffix="${esc(s.suffix || "")}">${esc(s.value)}${esc(s.suffix || "")}</div><div class="l">${inl(s.label)}</div></div>`).join("")}</div>`,
  steps: (b) => `<div class="stepcards stagger">${b.items.map((s) => `<div class="stepcard"><div><div class="tt">${inl(s.title)}</div><div class="tx">${inl(s.text)}</div></div></div>`).join("")}</div>`,
  timeline: (b) => `<div class="timeline reveal"><span class="bar"></span>${b.items.map((s) => `<div class="tl"><div class="time">${esc(s.time || "")}</div><div class="tt">${inl(s.title)}</div><div class="tx">${inl(s.text || "")}</div></div>`).join("")}</div>`,
  compare: (b) => `<div class="compare stagger">${[b.left, b.right].map((c) => `<div><h5>${inl(c.title)}</h5><ul>${c.items.map((i) => `<li>${inl(i)}</li>`).join("")}</ul></div>`).join("")}</div>`,
  list: (b) => { const t = b.ordered ? "ol" : "ul"; return `<${t}>${b.items.map((i) => `<li>${inl(i)}</li>`).join("")}</${t}>`; },
  table: (b) => `<table class="reveal"><thead><tr>${b.headers.map((h) => `<th>${inl(h)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inl(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
  quote: (b) => `<blockquote class="reveal">${inl(b.text)}${b.cite ? `<cite>— ${esc(b.cite)}</cite>` : ""}</blockquote>`,
  callout: (b) => `<div class="callout ${esc(b.tone || "info")}">${inl(b.text)}</div>`,
};

function render() {
  document.title = `${post.title} · trendblog`;
  document.querySelector('meta[name="description"]').content = post.seo?.meta_description || post.summary?.[0] || "";
  if (post.accent) document.documentElement.style.setProperty("--accent", post.accent);

  $("#head").innerHTML = `${post.category ? `<div class="cat">${esc(post.category)}</div>` : ""}
    <h1>${inl(post.title)}</h1>${post.subtitle ? `<p class="subtitle">${inl(post.subtitle)}</p>` : ""}
    <div class="meta"><span>${esc(post.date)}</span>${post.source?.folder ? `<span>재료: ${esc(post.source.folder)}</span>` : ""}<span id="readTime"></span></div>`;
  $("#heroImg").innerHTML = post.hero?.src ? `<img src="${esc(src(post.hero.src))}" alt="${esc(post.hero.alt || "")}">` : "";
  if (!post.hero?.src) $("#heroImg").remove();

  let h = "";
  if (post.hero?.caption) h += `<p class="hint">${inl(post.hero.caption)}</p>`;
  if (post.summary?.length) h += `<div class="summary reveal"><h4>3줄 요약</h4><ol>${post.summary.map((s) => `<li>${inl(s)}</li>`).join("")}</ol></div>`;
  post.sections.forEach((sec, i) => {
    h += `<h2 id="s${i}" class="reveal">${inl(sec.heading)}</h2>`;
    (sec.blocks || []).forEach((b) => { h += (R[b.type] || (() => ""))(b); });
  });
  if (post.faq?.length) h += `<h2 id="faq" class="reveal">자주 묻는 질문</h2>` + post.faq.map((f) => `<details class="faq"><summary>${inl(f.q)}</summary><p>${inl(f.a)}</p></details>`).join("");
  if (post.cta) h += `<div class="cta reveal">${inl(post.cta)}</div>`;
  if (post.hashtags?.length) h += `<div class="tags">${post.hashtags.map((t) => `<span>#${esc(t.replace(/^#/, ""))}</span>`).join("")}</div>`;
  if (post.sources?.length) h += `<h3>출처</h3><ul class="sources">${post.sources.map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>` : esc(s.title)}</li>`).join("")}</ul>`;
  $("#article").innerHTML = h;

  const chars = $("#article").innerText.replace(/\s/g, "").length;
  $("#readTime").textContent = `${chars.toLocaleString()}자 · 약 ${Math.max(1, Math.round(chars / 500))}분`;

  $("#toc").innerHTML = `<h4>목차</h4>` + post.sections.map((s, i) => `<a href="#s${i}">${esc(s.heading.replace(/\*\*/g, ""))}</a>`).join("") + (post.faq?.length ? `<a href="#faq">자주 묻는 질문</a>` : "");

  let side = "";
  if (post.template?.name) side += `<h4>글 템플릿</h4><p style="margin:0 0 14px">${esc(post.template.name)}${post.template.why ? ` — ${inl(post.template.why)}` : ""}</p>`;
  if (post.why_selected) side += `<h4>이 주제를 고른 이유</h4><p style="margin:0 0 14px">${inl(post.why_selected)}</p>`;
  if (post.review?.length) side += `<h4>발행 전 평가</h4><ul class="review" style="padding:0;margin:0 0 14px;list-style:none">${post.review.map((r) => `<li title="${esc(r.why || "")}"><span>${esc(r.item)}</span><span class="sc">${esc(r.score)}/5</span></li>`).join("")}</ul>`;
  if (post.seo?.naver_keywords?.length) side += `<h4>네이버 키워드</h4><p style="margin:0 0 14px">${post.seo.naver_keywords.map(esc).join(", ")}</p>`;
  if (post.notes?.length) side += `<h4>확인 필요</h4><ul style="margin:0;padding-left:16px">${post.notes.map((n) => `<li>${inl(n)}</li>`).join("")}</ul>`;
  $("#sidePanel").innerHTML = side || "";
  if (!side) $("#sidePanel").remove();
  $("#mobileExport").innerHTML = $("#exportPanel").innerHTML.replace(/<h4>.*?<\/h4>|<div class="hint".*?<\/div>|<div class="naver-status".*?<\/div>/g, "");
  motion();
  pollNaver();
}

// ---------- 모션 ----------
function countUp(el) {
  const to = Number(el.dataset.count), suf = el.dataset.suffix, dec = to % 1 ? 1 : 0, t0 = performance.now(), dur = 1400;
  const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    el.textContent = (to * e).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf;
    if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function motion() {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add("in");
    e.target.querySelectorAll?.("[data-count]").forEach(countUp);
    io.unobserve(e.target);
  }), { threshold: .15 });
  document.querySelectorAll(".reveal, .stagger, .timeline").forEach((el) => io.observe(el));

  const heads = [...document.querySelectorAll("article h2")], links = [...document.querySelectorAll(".toc a")];
  addEventListener("scroll", () => {
    const d = document.documentElement;
    $("#progress").style.width = `${(d.scrollTop / (d.scrollHeight - d.clientHeight)) * 100}%`;
    let cur = 0; heads.forEach((h, i) => { if (h.getBoundingClientRect().top < 140) cur = i; });
    links.forEach((a, i) => a.classList.toggle("on", i === cur));
  }, { passive: true });
}

// ---------- 내보내기 ----------
function allImages() {
  const list = [];
  if (post.hero?.src) list.push(post.hero);
  post.sections.forEach((s) => (s.blocks || []).forEach((b) => b.type === "image" && list.push(b)));
  return list;
}
const strip = (s = "") => s.replace(/\*\*(.+?)\*\*/g, "$1");

// 네이버 스마트에디터에 붙여넣기 좋은 단순 HTML (인라인 스타일만)
// mode "copy": 이미지 자리에 [이미지 n] 자리표시 줄 / mode "auto": <!--IMG:n--> 표시 (자동 입력이 그 자리에 업로드)
// 2026-12-01 ego로 확인: 스마트에디터 ONE은 붙여넣은 HTML의 <img>를 업로드하지 않는다
//   (base64는 사라지고 localhost 주소는 그대로 남아 발행 뒤 깨짐). 이미지는 파일 업로드나 이미지 클립보드 Ctrl+V 만 된다.
function exportNaver(mode = "copy") {
  const imgs = allImages(); let n = 0;
  const cap = (b) => (b.caption ? `<p style="text-align:center;font-size:13px;color:#777">${inl(b.caption)}</p>` : "");
  const ph = (b) => { n = imgs.indexOf(b) + 1;
    if (mode === "auto") return `<!--IMG:${n}-->${cap(b)}`;
    return `<p style="text-align:center;color:#888">📷 [이미지 ${n}] ← 이 줄을 클릭하고 Ctrl+V (도우미에서 ‘이미지 ${n} 복사’)</p>${cap(b)}`; };
  const B = {
    p: (b) => `<p>${inl(b.text)}</p>`, h3: (b) => `<p><b style="font-size:17px">${inl(b.text)}</b></p>`,
    image: (b) => ph(b) + (b.analysis?.length ? `<p style="font-size:14px;color:#555">👀 ${b.analysis.map(inl).join(" / ")}</p>` : ""),
    stat: (b) => `<p>${b.items.map((s) => `<b style="font-size:22px;color:${post.accent || "#ff5a36"}">${esc(s.value)}${esc(s.suffix || "")}</b> ${inl(s.label)}`).join("<br>")}</p>`,
    steps: (b) => `<p>${b.items.map((s, i) => `<b>${i + 1}. ${inl(s.title)}</b><br>${inl(s.text)}`).join("<br><br>")}</p>`,
    timeline: (b) => `<p>${b.items.map((s) => `<b>${esc(s.time || "")} ${inl(s.title)}</b> — ${inl(s.text || "")}`).join("<br>")}</p>`,
    compare: (b) => `<table border="1" style="border-collapse:collapse;width:100%"><tr><th style="padding:8px;background:#f3f3f3">${inl(b.left.title)}</th><th style="padding:8px;background:#f3f3f3">${inl(b.right.title)}</th></tr><tr><td style="padding:8px;vertical-align:top">${b.left.items.map(inl).join("<br>")}</td><td style="padding:8px;vertical-align:top">${b.right.items.map(inl).join("<br>")}</td></tr></table>`,
    list: (b) => `<p>${b.items.map((i, k) => `${b.ordered ? k + 1 + "." : "•"} ${inl(i)}`).join("<br>")}</p>`,
    table: (b) => `<table border="1" style="border-collapse:collapse;width:100%"><tr>${b.headers.map((x) => `<th style="padding:8px;background:#f3f3f3">${inl(x)}</th>`).join("")}</tr>${b.rows.map((r) => `<tr>${r.map((c) => `<td style="padding:8px">${inl(c)}</td>`).join("")}</tr>`).join("")}</table>`,
    quote: (b) => `<blockquote><p><b>“${inl(b.text)}”</b>${b.cite ? `<br>— ${esc(b.cite)}` : ""}</p></blockquote>`,
    callout: (b) => `<p style="background:#f5f2ff;padding:12px">💡 ${inl(b.text)}</p>`,
  };
  let h = "";
  if (post.hero?.src) h += ph(post.hero);
  if (post.summary?.length) h += `<p style="background:#fafafa;padding:14px"><b>📌 3줄 요약</b><br>${post.summary.map((s, i) => `${i + 1}. ${inl(s)}`).join("<br>")}</p>`;
  post.sections.forEach((s) => { h += `<h2>${inl(s.heading)}</h2>` + (s.blocks || []).map((b) => (B[b.type] || (() => ""))(b)).join(""); });
  if (post.faq?.length) h += `<h2>자주 묻는 질문</h2>` + post.faq.map((f) => `<p><b>Q. ${inl(f.q)}</b><br>A. ${inl(f.a)}</p>`).join("");
  if (post.cta) h += `<p><b>${inl(post.cta)}</b></p>`;
  if (post.sources?.length) h += `<p style="font-size:13px;color:#888">출처: ${post.sources.map((s) => esc(s.title || s.url)).join(" · ")}</p>`;
  if (post.hashtags?.length) h += `<p>${post.hashtags.map((t) => "#" + esc(t.replace(/^#/, ""))).join(" ")}</p>`;
  return h;
}

// 자동 입력용: 본문을 [HTML 조각, 이미지, HTML 조각, ...] 순서로 자른다
function naverSegments() {
  const imgs = allImages();
  return exportNaver("auto").split(/(<!--IMG:\d+-->)/).filter(Boolean).map((part) => {
    const m = part.match(/^<!--IMG:(\d+)-->$/);
    return m ? { n: Number(m[1]), src: imgs[m[1] - 1].src } : { html: part };
  });
}

// 이미지 한 장을 클립보드에 (PNG로) — 네이버 에디터에서 Ctrl+V 하면 네이버 서버로 업로드된다
async function copyImage(i) {
  const url = src(allImages()[i].src);
  const toPng = async () => {
    const blob = await (await fetch(url)).blob();
    if (blob.type === "image/png") return blob;
    const bmp = await createImageBitmap(blob), c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0);
    return await new Promise((r) => c.toBlob(r, "image/png"));
  };
  await navigator.clipboard.write([new ClipboardItem({ "image/png": toPng() })]);
}

// ---------- 네이버 단계별 도우미 ----------
const nvKey = () => `trendblog:naver:${post.slug}`;
const nvDone = () => new Set(JSON.parse(localStorage.getItem(nvKey()) || "[]"));
function nvMark(id) { const s = nvDone(); s.add(id); localStorage.setItem(nvKey(), JSON.stringify([...s])); nvRender(); }

function nvSteps() {
  const imgs = allImages();
  return [
    { id: "open", title: "네이버 글쓰기 열기", text: "새 창에 글쓰기 화면이 열려요. ‘작성 중인 글이 있습니다’가 뜨면 <b>취소</b>(새 글).", act: `<a class="btn" data-nv="open" href="https://blog.naver.com/GoBlogWrite.naver" target="_blank" rel="noopener">글쓰기 열기 ↗</a>` },
    { id: "title", title: "제목 복사 → 제목 칸에 Ctrl+V", text: esc(strip(post.title)), act: `<button class="btn" data-nv="title">제목 복사</button>` },
    { id: "body", title: "본문 복사 → 본문 칸에 Ctrl+V", text: "소제목 · 굵게 · 색 · 표 · 인용구가 그대로 들어가요. 이미지 자리에는 <b>📷 [이미지 n]</b> 줄이 생겨요.", act: `<button class="btn" data-nv="body">본문 복사</button>` },
    ...(imgs.length ? [{ id: "images", title: `이미지 ${imgs.length}장 넣기`, text: "<b>이미지 n 복사</b> → 에디터의 <b>📷 [이미지 n]</b> 줄 클릭 → Ctrl+V → 그 줄은 지우기. 붙여넣은 사진은 네이버 서버에 바로 올라가요.",
      act: `<div class="nv-imgs">${imgs.map((im, i) => `<button class="nv-img${nvDone().has("img" + i) ? " ok" : ""}" data-nv="img" data-i="${i}"><img src="${esc(src(im.src))}" alt=""><span>이미지 ${i + 1} 복사</span></button>`).join("")}</div>` }] : []),
    ...(post.hashtags?.length ? [{ id: "tags", title: "태그 넣기", text: "발행 버튼을 누르면 나오는 창의 <b>태그 편집</b> 칸에 붙여넣기 (본문 끝에도 이미 들어가 있어요).", act: `<button class="btn" data-nv="tags">해시태그 복사</button>` }] : []),
    { id: "check", title: "발행 전 확인 → 발행", text: "대표 이미지(첫 사진 우측 상단 ‘대표’) · 카테고리 · 공개 설정 확인. <b>발행은 직접</b> 누르세요.", act: `<button class="btn" data-nv="check">확인했어요</button>` },
  ];
}
function nvRender() {
  const done = nvDone(), steps = nvSteps();
  $("#nvSteps").innerHTML = steps.map((s, i) => `<li class="nv-step${done.has(s.id) ? " done" : ""}" style="--i:${i}">
    <div class="nv-num">${done.has(s.id) ? "✓" : i + 1}</div>
    <div class="nv-body"><div class="nv-tt">${s.title}</div><div class="nv-tx">${s.text}</div><div class="nv-act">${s.act}</div></div></li>`).join("")
    + `<li class="nv-foot"><button class="linkbtn" data-nv="reset">체크 초기화</button></li>`;
  $("#nvBar").style.width = `${(steps.filter((s) => done.has(s.id)).length / steps.length) * 100}%`;
}

// ---------- 네이버 자동 입력 (ego 브라우저) ----------
async function naverAuto() {
  if (!confirm("ego 브라우저로 네이버 글쓰기 화면을 열어 제목 · 본문 · 이미지를 자동으로 넣습니다.\n발행은 하지 않아요 — 마지막에 직접 확인하고 [발행]을 누르세요.\n\n진행할까요?")) return;
  const r = await fetch("/api/naver/fill", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug: post.slug, title: strip(post.title), segments: naverSegments() }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.error || "자동 입력을 시작하지 못했어요"); return; }
  pollNaver();
}
async function pollNaver() {
  const box = $("#naverStatus");
  const st = await (await fetch("/api/naver/status", { cache: "no-store" })).json().catch(() => null);
  if (!st || !st.state || st.slug !== post.slug) return;
  box.hidden = false;
  const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
  box.className = `naver-status ${st.state}`;
  box.innerHTML = `<div class="ns-bar"><i style="width:${st.state === "done" ? 100 : pct}%"></i></div><div class="ns-tx">${esc(st.step || "")}</div>`;
  if (st.state === "running") setTimeout(pollNaver, 1500);
  else if (st.state === "done") toast("네이버 입력 완료 — ego 브라우저에서 확인하고 직접 발행하세요");
}

// 구글 블로거 HTML 보기에 붙여넣는 코드 (FAQ 구조화 데이터 포함)
function exportBlogger() {
  const B = { ...R,
    image: (b) => `<figure><img src="${esc(b.src.split("/").pop())}" alt="${esc(b.alt)}" style="width:100%;border-radius:12px"/>${b.caption ? `<figcaption style="font-size:14px;color:#666">${inl(b.caption)}</figcaption>` : ""}</figure>`,
    stat: (b) => `<ul>${b.items.map((s) => `<li><strong>${esc(s.value)}${esc(s.suffix || "")}</strong> ${inl(s.label)}</li>`).join("")}</ul>`,
    steps: (b) => `<ol>${b.items.map((s) => `<li><strong>${inl(s.title)}</strong> — ${inl(s.text)}</li>`).join("")}</ol>`,
    timeline: (b) => `<ul>${b.items.map((s) => `<li><strong>${esc(s.time || "")} ${inl(s.title)}</strong> — ${inl(s.text || "")}</li>`).join("")}</ul>`,
    compare: (b) => `<table><tr><th>${inl(b.left.title)}</th><th>${inl(b.right.title)}</th></tr><tr><td>${b.left.items.map(inl).join("<br/>")}</td><td>${b.right.items.map(inl).join("<br/>")}</td></tr></table>`,
    callout: (b) => `<p style="background:#f5f2ff;padding:12px;border-radius:8px">${inl(b.text)}</p>`,
  };
  let h = `<!-- 제목: ${esc(strip(post.seo?.google_title || post.title))} -->\n<!-- 검색 설명: ${esc(post.seo?.meta_description || "")} -->\n<!-- 이미지: 블로거에 업로드한 뒤 src 의 파일 이름을 업로드 주소로 바꾸세요 -->\n`;
  if (post.hero?.src) h += B.image(post.hero) + "\n";
  if (post.summary?.length) h += `<div style="background:#fafafa;padding:16px;border-radius:10px"><strong>3줄 요약</strong><ol>${post.summary.map((s) => `<li>${inl(s)}</li>`).join("")}</ol></div>\n`;
  post.sections.forEach((s) => { h += `<h2>${inl(s.heading)}</h2>\n` + (s.blocks || []).map((b) => (B[b.type] || (() => ""))(b).replace(/ class="[^"]*"/g, "")).join("\n") + "\n"; });
  if (post.faq?.length) {
    h += `<h2>자주 묻는 질문</h2>\n` + post.faq.map((f) => `<h3>${inl(f.q)}</h3><p>${inl(f.a)}</p>`).join("\n");
    h += `\n<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: post.faq.map((f) => ({ "@type": "Question", name: strip(f.q), acceptedAnswer: { "@type": "Answer", text: strip(f.a) } })) })}<\/script>\n`;
  }
  if (post.cta) h += `<p><strong>${inl(post.cta)}</strong></p>\n`;
  if (post.sources?.length) h += `<h3>출처</h3><ul>${post.sources.map((s) => `<li><a href="${esc(s.url || "#")}">${esc(s.title || s.url)}</a></li>`).join("")}</ul>\n`;
  return h;
}

function exportMd() {
  const M = {
    p: (b) => b.text, h3: (b) => `### ${b.text}`,
    image: (b) => `![${b.alt}](${b.src})\n*${b.caption || ""}*` + (b.analysis?.length ? "\n" + b.analysis.map((a) => `> - ${a}`).join("\n") : ""),
    stat: (b) => b.items.map((s) => `- **${s.value}${s.suffix || ""}** ${s.label}`).join("\n"),
    steps: (b) => b.items.map((s, i) => `${i + 1}. **${s.title}** — ${s.text}`).join("\n"),
    timeline: (b) => b.items.map((s) => `- **${s.time || ""} ${s.title}** — ${s.text || ""}`).join("\n"),
    compare: (b) => `| ${b.left.title} | ${b.right.title} |\n|---|---|\n| ${b.left.items.join("<br>")} | ${b.right.items.join("<br>")} |`,
    list: (b) => b.items.map((i, k) => `${b.ordered ? k + 1 + "." : "-"} ${i}`).join("\n"),
    table: (b) => `| ${b.headers.join(" | ")} |\n|${b.headers.map(() => "---").join("|")}|\n` + b.rows.map((r) => `| ${r.join(" | ")} |`).join("\n"),
    quote: (b) => `> ${b.text}${b.cite ? `\n> — ${b.cite}` : ""}`, callout: (b) => `> 💡 ${b.text}`,
  };
  let m = `# ${post.title}\n\n`;
  if (post.hero?.src) m += `![${post.hero.alt || ""}](${post.hero.src})\n\n`;
  if (post.summary?.length) m += post.summary.map((s, i) => `${i + 1}. ${s}`).join("\n") + "\n\n";
  post.sections.forEach((s) => { m += `## ${s.heading}\n\n` + (s.blocks || []).map((b) => (M[b.type] || (() => ""))(b)).join("\n\n") + "\n\n"; });
  if (post.faq?.length) m += `## 자주 묻는 질문\n\n` + post.faq.map((f) => `**Q. ${f.q}**\n\nA. ${f.a}`).join("\n\n") + "\n\n";
  if (post.cta) m += `${post.cta}\n\n`;
  if (post.hashtags?.length) m += post.hashtags.map((t) => "#" + t.replace(/^#/, "")).join(" ") + "\n";
  return m;
}

async function copyRich(html) {
  try { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([html.replace(/<[^>]+>/g, "")], { type: "text/plain" }) })]); }
  catch { // http 환경 등 Clipboard API가 막힌 경우
    const d = document.createElement("div"); d.contentEditable = "true"; d.innerHTML = html; d.style.cssText = "position:fixed;left:-9999px"; document.body.append(d);
    const r = document.createRange(); r.selectNodeContents(d); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand("copy"); d.remove();
  }
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); }
}
function download(name, href) { const a = document.createElement("a"); a.href = href; a.download = name; document.body.append(a); a.click(); a.remove(); }

document.addEventListener("click", async (e) => {
  const nv = e.target.closest("[data-nv]");
  if (nv && post) {
    const a = nv.dataset.nv;
    try {
      if (a === "open") nvMark("open");
      if (a === "title") { await copyText(strip(post.title)); nvMark("title"); toast("제목 복사됨 — 제목 칸에 Ctrl+V"); }
      if (a === "body") { await copyRich(exportNaver()); nvMark("body"); toast("본문 복사됨 — 본문 칸에 Ctrl+V"); }
      if (a === "img") { const i = Number(nv.dataset.i); await copyImage(i); nvMark("img" + i);
        if (allImages().every((_, k) => nvDone().has("img" + k))) nvMark("images");
        toast(`이미지 ${i + 1} 복사됨 — 에디터의 [이미지 ${i + 1}] 줄 클릭 → Ctrl+V`); }
      if (a === "tags") { await copyText((post.hashtags || []).map((t) => t.replace(/^#/, "")).join(",")); nvMark("tags"); toast("태그 복사됨 — 발행 창의 태그 칸에 붙여넣기"); }
      if (a === "check") nvMark("check");
      if (a === "reset") { localStorage.removeItem(nvKey()); nvRender(); }
    } catch (err) { toast(`복사 실패: ${err.message}`); }
    return;
  }
  const x = e.target.closest("[data-x]")?.dataset.x; if (!x || !post) return;
  if (x === "naver-guide") { nvRender(); $("#naverGuide").showModal(); }
  if (x === "naver-close") $("#naverGuide").close();
  if (x === "naver-auto") naverAuto();
  if (x === "naver") { await copyRich(exportNaver()); toast("복사됨 — 네이버에 붙여넣고 [이미지 n] 줄에 사진을 Ctrl+V (단계별 올리기 참고)"); }
  if (x === "blogger") { await copyText(exportBlogger()); toast("복사됨 — 블로거 글쓰기 ‘HTML 보기’에 붙여넣으세요"); }
  if (x === "md") { download(`${post.slug}.md`, URL.createObjectURL(new Blob([exportMd()], { type: "text/markdown" }))); }
  if (x === "tags") { await copyText((post.hashtags || []).map((t) => "#" + t.replace(/^#/, "")).join(" ")); toast("해시태그 복사됨"); }
  if (x === "images") { allImages().forEach((im, i) => setTimeout(() => download(`${String(i + 1).padStart(2, "0")}_${im.src.split("/").pop()}`, src(im.src)), i * 300)); toast(`이미지 ${allImages().length}장 내려받는 중`); }
});

(async () => {
  try { post = await (await fetch(base + "post.json", { cache: "no-store" })).json(); render(); }
  catch { $("#article").innerHTML = `<div class="empty">글을 찾지 못했어요: ${esc(slug)}</div>`; }
})();
