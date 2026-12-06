// ego 브라우저로 네이버 블로그 글쓰기 화면을 열어 제목 · 본문 · 이미지를 채운다.
// 발행 버튼은 절대 누르지 않는다 — 마지막 확인과 발행은 사람이 한다.
//
// 실행: server.py 가 data/naver_fill.json 을 쓴 뒤
//   ego-browser nodejs -e "await import('file:///C:/.../tools/naver_fill.mjs')"
// 진행 상황은 data/naver_fill_status.json 에 기록한다.
const fs = await import("node:fs/promises");
const { fileURLToPath } = await import("node:url");
const path = await import("node:path");
const { execFileSync } = await import("node:child_process");

// 이미지를 Windows 클립보드에 넣는다 → 에디터에서 Ctrl+V 하면 네이버 서버로 업로드된다.
// (2026-12-01 확인: 숨은 file input 에 넣는 방식은 업로드가 안 되는 경우가 있었고, 클립보드 붙여넣기는 매번 올라갔다)
function clipboardImage(file) {
  const p = file.replace(/\//g, "\\").replace(/'/g, "''");
  try {
    execFileSync("powershell.exe", ["-STA", "-NoProfile", "-Command",
      `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $i=[System.Drawing.Image]::FromFile('${p}'); [System.Windows.Forms.Clipboard]::SetImage($i); $i.Dispose(); 'ok'`],
      { timeout: 30000, encoding: "utf-8" });
  } catch (e) { if (!String(e.stdout || "").includes("ok")) throw new Error(`클립보드에 이미지를 넣지 못했습니다: ${e.message}`); }
}

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const JOB = path.join(ROOT, "data", "naver_fill.json");
const STATUS = path.join(ROOT, "data", "naver_fill_status.json");
const job = JSON.parse(await fs.readFile(JOB, "utf-8"));

const status = { id: job.id, slug: job.slug, state: "running", step: "시작", done: 0, total: job.segments.length, log: [], started: new Date().toISOString() };
const save = async (patch = {}) => { Object.assign(status, patch); await fs.writeFile(STATUS, JSON.stringify(status, null, 1), "utf-8"); };
const log = async (msg) => { status.log.push(`${new Date().toTimeString().slice(0, 8)} ${msg}`); console.log(msg); await save({ step: msg }); };

let task;
try {
  await log("ego 브라우저 작업 공간 여는 중");
  task = await taskSpace(`trendblog 네이버 입력 ${job.id}`);
  const page = task.page("p1");
  const ev = (fn, arg) => (arg === undefined ? page.evaluate(fn) : page.evaluate(fn, arg));

  await log("네이버 글쓰기 화면 여는 중");
  await page.goto("https://blog.naver.com/GoBlogWrite.naver", { timeout: 40000 });
  await page.cdp("Page.bringToFront").catch(() => {});
  const ready = await page.waitForFunction(() => !!document.querySelector("#mainFrame")?.contentDocument?.querySelector(".se-documentTitle"), undefined, { timeout: 40000 }).catch(() => false);
  if (!ready) {
    // 로그인이 안 돼 있으면 사람에게 넘긴다
    await save({ state: "need_login", step: "네이버 로그인이 필요합니다. ego 브라우저에서 로그인한 뒤 다시 누르세요." });
    await task.handOff();
    process.exit(0);
  }
  await page.waitForTimeout(2000);

  // '작성 중인 글이 있습니다' → 취소 (새 글로 시작, 임시저장 글은 지워지지 않음)
  const popup = await ev(() => { const b = document.querySelector("#mainFrame").contentDocument.querySelector(".se-popup-button-cancel"); if (b) { b.click(); return true; } return false; });
  if (popup) { await log("이어쓰기 팝업 → 새 글로 시작"); await page.waitForTimeout(1000); }
  // 도움말 패널이 떠 있으면 닫기
  await ev(() => document.querySelector("#mainFrame").contentDocument.querySelector(".se-help-panel-close-button")?.click());

  const posOf = (sel) => ev((s) => {
    const f = document.querySelector("#mainFrame"), d = f.contentDocument, list = d.querySelectorAll(s), t = list[list.length - 1];
    t.scrollIntoView({ block: "center" });
    const r = t.getBoundingClientRect(), q = f.getBoundingClientRect();
    return { x: q.left + r.left + Math.min(r.width - 4, 20), y: q.top + r.top + r.height / 2 };
  }, sel);

  await log("제목 입력");
  let p = await posOf(".se-documentTitle .se-text-paragraph");
  await page.mouse.click(p.x, p.y, { label: "click title" });
  await page.keyboard.insertText(job.title);

  p = await posOf(".se-component.se-text .se-text-paragraph");
  await page.mouse.click(p.x, p.y, { label: "click body" });

  const nImg = () => ev(() => [...document.querySelector("#mainFrame").contentDocument.querySelectorAll(".se-component.se-image img")].filter((i) => i.src.startsWith("https://")).length).catch(() => -1);
  // 이미지를 넣은 뒤 커서를 맨 끝 문단으로 보낸다
  const caretToEnd = async () => {
    const q = await ev(() => {
      const f = document.querySelector("#mainFrame"), d = f.contentDocument;
      const comps = [...d.querySelectorAll(".se-main-container > .se-component")];
      const last = comps[comps.length - 1];
      const para = last?.classList.contains("se-text") ? [...last.querySelectorAll(".se-text-paragraph")].pop() : null;
      if (!para) return null;
      para.scrollIntoView({ block: "center" });
      const r = para.getBoundingClientRect(), fr = f.getBoundingClientRect();
      return { x: fr.left + r.right - 2, y: fr.top + r.top + r.height / 2 };
    });
    if (q) { await page.mouse.click(q.x, q.y, { label: "move caret to end" }); await page.keyboard.press("End"); return true; }
    return false;
  };

  for (const [i, s] of job.segments.entries()) {
    if (s.html) {
      await page.keyboard.paste({ text: s.html.replace(/<[^>]+>/g, " "), html: s.html });
      await page.waitForTimeout(700);
    } else if (s.img) {
      await log(`이미지 ${s.n} 올리는 중 (${path.basename(s.img)})`);
      const before = await nImg();
      clipboardImage(s.img);
      try { await page.keyboard.press("Control+V"); } catch { /* 업로드 중엔 페이지가 잠깐 응답하지 않는다 */ }
      const t0 = Date.now(); let n = before;
      while (Date.now() - t0 < 60000) { n = await nImg(); if (n > before) break; await page.waitForTimeout(1500); }
      if (n <= before) await log(`⚠️ 이미지 ${s.n} 업로드 확인 실패 — 직접 올려 주세요`);
      await page.waitForTimeout(800);
      if (!(await caretToEnd())) { await page.keyboard.press("Enter"); }
    }
    await save({ done: i + 1 });
  }

  await save({ state: "done", step: "입력 완료 — ego 브라우저에서 확인하고 직접 [발행]을 누르세요.", finished: new Date().toISOString() });
  await task.finish({ keep: ["p1"] });
} catch (e) {
  await save({ state: "failed", step: `실패: ${String(e.message || e).slice(0, 300)}`, finished: new Date().toISOString() });
  if (task) await task.handOff().catch(() => {});
  process.exitCode = 1;
}
