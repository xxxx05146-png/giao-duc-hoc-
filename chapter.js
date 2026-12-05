"use strict";
const paper = document.querySelector("#paper"),
  actions = document.querySelector("#actions"),
  statusLine = document.querySelector("#status");
let historicalEntry,
  viewingSaved = false,
  chapter,
  progress,
  storageKey,
  pending,
  active,
  undo = new Map();
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, fn, cls) {
  const b = el("button", text, cls);
  b.type = "button";
  b.onclick = fn;
  return b;
}
function save() {
  accountTime();
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
    return true;
  } catch {
    statusLine.textContent =
      "Trình duyệt chưa lưu được bài. Hãy giữ trang này mở.";
    return false;
  }
}
function fresh() {
  visibleSince = null;
  progress = {
    chapter_id: chapter.chapter_id,
    revision: chapter.revision,
    answers: {},
    elapsedMs: 0,
    submitted: false,
  };
  undo.clear();
  pending = active = null;
  draw();
  save();
}
function matches(q) {
  return chapterHistory.matches(q, progress.answers[q.id]);
}
function mark(q, blank, id) {
  if (progress.submitted || (id && !blank.options.some((o) => o.id === id)))
    return;
  const a = (progress.answers[q.id] ||= {});
  if (a[blank.id] !== id) {
    const stack = undo.get(q.id) || [];
    stack.push({ ...a });
    undo.set(q.id, stack);
    if (id) a[blank.id] = id;
    else delete a[blank.id];
  }
  pending = null;
  active = { q: q.id, b: blank.id };
  save();
  refresh();
}
function target(item, q, b) {
  return item && item.q === q.id && item.b === b.id;
}
function refresh() {
  for (const s of paper.querySelectorAll(".slot")) {
    const { q, b } = s.dataset;
    const question = chapter.questions.find((x) => x.id === q);
    const blank = question.blanks.find((x) => x.id === b);
    const o = blank.options.find((x) => x.id === progress.answers[q]?.[b]);
    const label = "Ô " + b.slice(1);
    s.textContent = o?.text ?? (question.blanks.length > 1 ? label : "…");
    s.setAttribute("aria-label", label + ", " + (o?.text ?? "chưa điền"));
    s.classList.toggle("active", active?.q === q && active.b === b);
  }
  for (const r of paper.querySelectorAll(".row")) {
    const { q, b, id } = r.dataset;
    const selected = progress.answers[q]?.[b] === id;
    r.classList.toggle("picked", selected);
    r.firstChild.setAttribute("aria-pressed", String(selected));
    r.lastChild.setAttribute(
      "aria-pressed",
      String(pending?.q === q && pending.b === b && pending.id === id),
    );
  }
  for (const btn of paper.querySelectorAll("[data-undo]"))
    btn.disabled = !undo.get(btn.dataset.undo)?.length;
  updateProgress();
}
// Delay the lift so a swipe that begins on an answer still scrolls the page.
function installAnswerDrag(container) {
  const holdMs = 320;
  let gesture = null;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function dropZone(g) {
    const hit = document.elementFromPoint(g.x, g.y);
    if (!hit) return null;
    if (g.slot.contains(hit)) return g.slot;
    // With one blank the whole passage is an unambiguous destination.
    if (g.question.blanks.length === 1 && g.stem.contains(hit)) return g.slot;
    return null;
  }

  function frame(g) {
    if (gesture !== g || !g.ghost) return;
    const edge = Math.min(68, innerHeight / 7);
    const distance =
      g.y < edge ? g.y - edge : Math.max(0, g.y - innerHeight + edge);
    if (distance)
      window.scrollBy(
        0,
        Math.sign(distance) * Math.min(12, Math.ceil(Math.abs(distance) / 5)),
      );
    const left = Math.max(
      6,
      Math.min(innerWidth - g.width - 6, g.x - g.anchor),
    );
    const top = g.y >= g.height + 20 ? g.y - g.height - 12 : g.y + 12;
    g.ghost.style.transform = `translate3d(${left}px,${top}px,0)`;
    g.slot.classList.toggle("drop-over", Boolean(dropZone(g)));
    g.frame = requestAnimationFrame(() => frame(g));
  }

  function lift(g) {
    if (gesture !== g) return;
    const ghost = el("div", null, "drag-preview");
    ghost.setAttribute("aria-hidden", "true");
    ghost.append(
      el("span", g.row.querySelector(".letter").textContent, "drag-badge"),
      el("span", g.row.querySelector(".word").textContent),
    );
    document.body.append(ghost);
    g.ghost = ghost;
    const rect = ghost.getBoundingClientRect();
    g.width = rect.width;
    g.height = rect.height;
    g.anchor = rect.width / 2;
    g.row.classList.add("lifted");
    g.slot.classList.add("drop-ready");
    if (!reducedMotion.matches) {
      if (g.input === "touch") navigator.vibrate?.(18);
      ghost.lastChild.animate?.(
        [
          { transform: "translateX(-2px)" },
          { transform: "translateX(2px)" },
          { transform: "translateX(0)" },
        ],
        { duration: 120 },
      );
    }
    frame(g);
  }

  function finish(accept = false) {
    const g = gesture;
    if (!g) return;
    gesture = null;
    clearTimeout(g.timer);
    cancelAnimationFrame(g.frame);

    if (!g.ghost) return;
    const zone = accept && dropZone(g);
    if (zone) mark(g.question, g.blank, g.row.dataset.id);
    g.row.classList.remove("lifted");
    g.slot.classList.remove("drop-ready", "drop-over");
    const rect = (zone || g.row).getBoundingClientRect();
    const ghost = g.ghost;
    if (!reducedMotion.matches && ghost.animate) {
      const settle = ghost.animate(
        [
          { transform: ghost.style.transform, opacity: 1 },
          {
            transform: `translate3d(${rect.left + (rect.width - g.width) / 2}px,${rect.top + (rect.height - g.height) / 2}px,0) scale(.9)`,
            opacity: 0,
          },
        ],
        { duration: 160, easing: "ease-out", fill: "forwards" },
      );
      settle.onfinish = settle.oncancel = () => ghost.remove();
    } else ghost.remove();
  }

  function begin(row, input, finger, x, y) {
    const question = chapter.questions.find((q) => q.id === row.dataset.q);
    const blank = question.blanks.find((b) => b.id === row.dataset.b);
    const stem = row.closest("article").querySelector(".stem");
    const slot = [...stem.querySelectorAll(".slot")].find(
      (s) => s.dataset.b === blank.id,
    );
    const g = {
      row,
      question,
      blank,
      stem,
      slot,
      input,
      finger,
      x: x,
      y: y,
      startX: x,
      startY: y,
    };
    gesture = g;

    g.timer = setTimeout(() => lift(g), holdMs);
  }
  let suppressClick = false;
  container.addEventListener(
    "click",
    (e) => {
      if (suppressClick && e.detail) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  container.addEventListener("pointerdown", (e) => {
    suppressClick = false;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const row = e.target.closest(".row");
    if (!row || progress.submitted) return;
    finish();
    begin(row, "mouse", e.pointerId, e.clientX, e.clientY);
  });
  window.addEventListener("pointermove", (e) => {
    const g = gesture;
    if (g?.input !== "mouse" || e.pointerId !== g.finger) return;
    g.x = e.clientX;
    g.y = e.clientY;
    if (!g.ghost && Math.hypot(g.x - g.startX, g.y - g.startY) > 5) {
      clearTimeout(g.timer);
      lift(g);
    }
  });
  window.addEventListener("pointerup", (e) => {
    const g = gesture;
    if (g?.input !== "mouse" || g.finger !== e.pointerId) return;
    g.x = e.clientX;
    g.y = e.clientY;
    suppressClick = Boolean(g.ghost);
    finish(true);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && gesture) {
      suppressClick = true;
      finish();
    }
  });
  container.addEventListener(
    "touchstart",
    (e) => {
      finish();
      const row = e.target.closest(".row");
      if (!row || e.touches.length !== 1 || progress.submitted) return;
      const t = e.changedTouches[0];
      begin(row, "touch", t.identifier, t.clientX, t.clientY);
    },
    { passive: true },
  );
  container.addEventListener(
    "touchmove",
    (e) => {
      const g = gesture;
      if (!g) return;
      const t = [...e.touches].find((t) => t.identifier === g.finger);
      if (!t || e.touches.length !== 1) {
        finish();
        return;
      }
      g.x = t.clientX;
      g.y = t.clientY;
      if (!g.ghost) {
        if (Math.hypot(g.x - g.startX, g.y - g.startY) > 8) finish();
        return;
      }
      if (!e.cancelable) {
        finish();
        return;
      }
      e.preventDefault();
    },
    { passive: false },
  );
  container.addEventListener(
    "touchend",
    (e) => {
      const g = gesture;
      if (!g) return;
      const t = [...e.changedTouches].find((t) => t.identifier === g.finger);
      if (!t) return;
      if (g.ghost && e.cancelable) e.preventDefault(); // Suppress the tap synthesized after a drop.
      g.x = t.clientX;
      g.y = t.clientY;
      finish(true);
    },
    { passive: false },
  );
  container.addEventListener("contextmenu", (e) => {
    if (gesture && gesture.row.contains(e.target)) e.preventDefault();
  });
  container.addEventListener("touchcancel", () => finish());
  window.addEventListener("blur", () => finish());
  window.addEventListener("pagehide", () => finish());
}
installAnswerDrag(paper);

function cloze(box, q) {
  const stem = el("p", "Câu " + q.number + ". ", "stem question-text");
  for (const part of q.stem.split(/({{b\d+}})/)) {
    if (!part.startsWith("{{")) {
      stem.append(part);
      continue;
    }
    const b = q.blanks.find((x) => x.id === part.slice(2, -2));
    const slot = button(
      "",
      () => {
        active = { q: q.id, b: b.id };
        if (target(pending, q, b)) mark(q, b, pending.id);
        else {
          pending = null;
          refresh();
        }
      },
      "slot",
    );
    Object.assign(slot.dataset, { q: q.id, b: b.id });
    stem.append(slot);
  }
  box.append(stem);
  const multipleBlanks = q.blanks.length > 1;
  const groups = el("div", null, multipleBlanks ? "blank-columns" : "");
  const controls = el("div", null, "tools");
  for (const b of q.blanks) {
    const group = el("fieldset", null, "blank-group");
    if (multipleBlanks) group.append(el("legend", "Ô " + b.id.slice(1)));
    else group.setAttribute("aria-label", "Các từ để điền");
    b.options.forEach((o, i) => {
      const row = el("div", null, "row option");
      Object.assign(row.dataset, { q: q.id, b: b.id, id: o.id });
      const letter = button("ABCD"[i], () => mark(q, b, o.id), "letter");
      letter.setAttribute(
        "aria-label",
        "Chọn " +
          letter.textContent +
          " · " +
          o.text +
          " cho ô " +
          b.id.slice(1),
      );
      const word = button(
        o.text,
        () => {
          pending = { q: q.id, b: b.id, id: o.id };
          active = pending;
          refresh();
        },
        "word",
      );
      row.append(letter, word);
      group.append(row);
    });
    const clearLabel = multipleBlanks ? "Xóa ô " + b.id.slice(1) : "Xóa từ";
    const clear = button(clearLabel, () => mark(q, b, null), "tool");
    (multipleBlanks ? group : controls).append(clear);
    groups.append(group);
  }
  box.append(groups);
  const back = button("Hoàn tác", () => {
    const prev = undo.get(q.id)?.pop();
    if (prev) {
      progress.answers[q.id] = prev;
      pending = null;
      save();
      refresh();
    }
  });
  back.dataset.undo = q.id;
  back.className = "tool";
  controls.append(back);
  box.append(controls);
}
function choices(box, q) {
  const group = el("fieldset");
  group.append(el("legend", "Câu " + q.number + ". " + q.stem, "question-text"));
  if (q.type === "multi") group.append(el("small", "Chọn tất cả đáp án đúng.", "multi-hint"));
  q.options.forEach((o, i) => {
    const label = el("label", null, "option"),
      input = el("input");
    input.type = q.type === "multi" ? "checkbox" : "radio";
    input.name = q.id;
    input.value = o.id;
    input.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.click();
      }
    };
    input.checked = (progress.answers[q.id] || []).includes(o.id);
    input.onchange = () => {
      progress.answers[q.id] = Array.from(
        group.querySelectorAll("input:checked"),
        (x) => x.value,
      );
      save();
      updateProgress();
    };
    label.append(input, "ABCD"[i] + ". " + o.text);
    group.append(label);
  });
  box.append(group);
}
function review(box, q) {
  const a = progress.answers[q.id],
    good = matches(q);
  box.append(
    el("strong", good ? "Đúng · 1 điểm" : box.dataset.status === "blank" ? "Bỏ trống · 0 điểm" : "Sai · 0 điểm", good ? "right" : "wrong"),
  );
  if (q.type === "cloze") {
    box.append(el("p", q.stem.replace(/{{b(\d+)}}/g, "[$1]")));
    for (const b of q.blanks) {
      const pick = b.options.find((o) => o.id === a?.[b.id]),
        key = b.options.find((o) => o.id === b.correct_option_id);
      box.append(
        el(
          "div",
          "Ô " +
            b.id.slice(1) +
            " · " +
            (pick?.text || "Chưa điền") +
            (pick === key ? " ✓" : " → " + key.text),
          pick === key ? "right" : "wrong",
        ),
      );
    }
  } else {
    box.append(el("p", q.stem));
    q.options.forEach((o, i) => {
      const picked = (a || []).includes(o.id),
        correct = q.correct_option_ids.includes(o.id);
      box.append(
        el(
          "div",
          "ABCD"[i] +
            ". " +
            o.text +
            " · " +
            (picked
              ? correct
                ? "Chọn đúng"
                : "Chọn thừa / sai"
              : correct
                ? "Bỏ sót đáp án đúng"
                : "Không chọn"),
          picked === correct ? "" : "wrong",
        ),
      );
    });
  }
  box.append(el("p", q.explanation.correct));
  for (const src of q.sources) {
    const d = el("details");
    d.append(
      el(
        "summary",
        src.section +
          " · Dòng " +
          src.start_line +
          (src.end_line === src.start_line ? "" : "–" + src.end_line),
      ),
      el("blockquote", src.quote),
    );
    box.append(d);
  }
}
const palette = document.querySelector("#palette");
const resultRoot = document.querySelector("#chapter-review");
const quizTools = setupQuizTools(document);
const chapterReview = setupQuizReview(resultRoot);
const paletteToggle = document.querySelector("#palette-toggle");
const timer = document.querySelector("#chapter-timer");
const clock = document.querySelector("#clock");
const durationMs = 60 * 60 * 1000;
let currentCard = -1;
let jumpPosition = null;
let visibleSince = null;

function accountTime() {
  if (visibleSince === null) return;
  const now = Date.now();
  progress.elapsedMs = Math.min(durationMs, (progress.elapsedMs || 0) + Math.max(0, now - visibleSince));
  visibleSince = now;
}
function showTime() {
  if (!progress || progress.submitted) return;
  const elapsed = (progress.elapsedMs || 0) + (visibleSince === null ? 0 : Math.max(0, Date.now() - visibleSince));
  const remaining = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
  const display = [Math.floor(remaining / 60), remaining % 60]
    .map((value) => String(value).padStart(2, "0")).join(":");
  if (clock.textContent !== display) clock.textContent = display;
  timer.classList.toggle("urgent", remaining <= 60);
  if (remaining === 0) pauseClock();
}
function resumeClock() {
  if (progress && !progress.submitted && !document.hidden && visibleSince === null &&
      (progress.elapsedMs || 0) < durationMs) {
    visibleSince = Date.now();
  }
  showTime();
}
function pauseClock() {
  if (visibleSince === null) return;
  save();
  visibleSince = null;
}
document.addEventListener("visibilitychange", () => document.hidden ? pauseClock() : resumeClock());
window.addEventListener("pagehide", pauseClock);
window.addEventListener("pageshow", resumeClock);
setInterval(showTime, 250);

const themeKey = "gdh.v2.theme";
const root = document.documentElement;
try {
  const theme = JSON.parse(localStorage.getItem(themeKey));
  if (theme === "dark" || theme === "light") root.dataset.theme = theme;
} catch {}
document.querySelector("#theme-toggle").onclick = () => {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem(themeKey, JSON.stringify(root.dataset.theme)); } catch {}
};

function updateProgress() {
  let count = 0;
  chapter.questions.forEach((q, i) => {
    const a = progress.answers[q.id];
    const done = q.type === "cloze" ? q.blanks.every(b => a?.[b.id]) : Boolean(a?.length);
    if (done) count++;
    const nav = palette.children[i];
    nav.classList.toggle("active", done);
    nav.setAttribute("aria-label", "Câu " + q.number + (done ? ", đã làm" : ", chưa làm xong"));
  });
  document.querySelector("#progress-fill").style.width = (100 * count / chapter.questions.length) + "%";
  document.querySelector("#progress-label").textContent = "Đã làm " + count + "/" + chapter.questions.length + " câu";
}
function highlight(i) {
  if (i === currentCard) return;
  if (currentCard >= 0) {
    paper.children[currentCard].classList.remove("focused");
    const previous = palette.children[currentCard];
    previous.classList.remove("current-view");
    previous.removeAttribute("aria-current");
  }
  currentCard = i;
  paper.children[i].classList.add("focused");
  palette.children[i].classList.add("current-view");
  palette.children[i].setAttribute("aria-current", "true");
}
function trackScroll() {
  const cards = paper.children;
  if (progress?.submitted || !cards.length || window.scrollY === jumpPosition) return;
  jumpPosition = null;
  const threshold = Math.max(80, innerHeight * 0.25);
  let lo = 0, hi = cards.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (cards[mid].getBoundingClientRect().top <= threshold) lo = mid;
    else hi = mid - 1;
  }
  highlight(lo);
}
window.addEventListener("scroll", trackScroll, {passive: true});
function submit() {
  if (!confirm("Nộp bài và xem lời giải?")) return;
  pauseClock();
  progress.submitted = true;
  progress.attemptId = crypto.randomUUID();
  progress.submittedAt = new Date().toISOString();
  save();
  draw();
  try {
    chapterHistory.record(chapter, progress);
    progress.historyRecorded = true;
    save();
  } catch {
    statusLine.textContent = "Chưa lưu được vào lịch sử. Web sẽ thử lại khi mở lịch sử.";
  }
  window.scrollTo(0, 0);
}
function restartChapter() {
  if (!confirm("Bắt đầu lại chương này?")) return;
  if (!progress.historyRecorded) {
    try {
      chapterHistory.record(chapter, progress);
    } catch {
      statusLine.textContent = "Chưa lưu được lượt vừa làm. Hãy thử lưu bài trước khi làm lại.";
      return;
    }
  }
  fresh();
  window.scrollTo(0, 0);
  paper.firstElementChild.focus({preventScroll: true});
}
function saveAndExit() {
  if (!save()) return;
  visibleSince = null;
  location.href = studyEntries.home;
}

function draw() {
  paper.replaceChildren();
  actions.replaceChildren();
  palette.replaceChildren();
  currentCard = -1;
  jumpPosition = null;
  quizTools.close();
  chapterReview.close();
  paletteToggle.hidden = progress.submitted;
  resultRoot.hidden = !progress.submitted;
  const study = document.querySelector("#chapter-study");
  study.hidden = !progress.submitted;
  document.querySelector("#chapter-title").hidden = progress.submitted;
  timer.hidden = progress.submitted;
  document.body.classList.toggle("has-timer", !progress.submitted);
  const total = chapter.questions.length;
  document.querySelector("#description").hidden = progress.submitted;
  document.querySelector("#description").textContent = "Ôn tập theo chương · " + total + " câu";
  statusLine.textContent = progress.submitted
    ? ""
    : "Nhấn giữ và kéo từ vào ô trống, chạm từ rồi chạm ô, hoặc bấm chữ cái để điền ngay.";
  for (const [i, q] of chapter.questions.entries()) {
    const box = el("article", null, "question-block");
    box.tabIndex = -1;
    box.setAttribute("aria-label", "Câu " + q.number);
    if (progress.submitted) {
      const answer = progress.answers[q.id];
      const attempted = Object.values(answer || {}).some(Boolean);
      box.dataset.status = matches(q) ? "correct" : attempted ? "wrong" : "blank";
      box.append(el("h3", "Câu " + q.number, "question-text"));
      review(box, q);
    } else if (q.type === "cloze") cloze(box, q);
    else choices(box, q);
    paper.append(box);
    if (progress.submitted) continue;
    palette.append(button(q.number, () => {
      quizTools.close();
      box.focus({preventScroll: true});
      box.scrollIntoView({block: "start"});
      jumpPosition = window.scrollY;
      highlight(i);
    }, "palette-item"));
  }
  if (progress.submitted) {
    chapterReview.render(document.querySelector("#chapter-title").textContent, paper, "Làm lại chương",
      historicalEntry ? null : restartChapter);
    studyEntries.addControls(study, historicalEntry || chapterHistory.buildEntry(chapter, progress), viewingSaved);
    return;
  }
  actions.append(button("Nộp bài", submit, "btn-submit-sidebar"),
    button("Lưu và thoát", saveAndExit, "btn-exit-sidebar"));
  refresh();
  trackScroll();
  resumeClock();
}
async function json(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw Error();
  return r.json();
}
async function openChapter() {
  const params = new URLSearchParams(location.search);
  const id = Number(params.get("id"));
  const attemptId = params.get("attempt");
  if (attemptId) {
    viewingSaved = params.get("from") === "saved";
    const back = document.querySelector(".quiz-back");
    back.href = studyEntries.home + (viewingSaved ? "#saved" : "#history");
    back.textContent = viewingSaved ? "← Bài lưu để ôn" : "← Lịch sử làm bài";
    const attempt = [...chapterHistory.read(), ...studyEntries.list()]
      .find(item => item?.chapterId === id && item.attemptId === attemptId);
    if (!attempt) {
      statusLine.textContent = "Không tìm thấy lượt làm bài này trong lịch sử.";
      return;
    }
    historicalEntry = attempt;
    chapter = await chapterHistory.loadRevision(id, attempt.revision);
    progress = {submitted: true, answers: attempt.uAns};
    document.querySelector("#chapter-title").textContent = attempt.exam;
    draw();
    return;
  }
  const entry = (await json("chapters/index.json")).find(
    (c) => c.chapter_id === id,
  );
  if (!entry) {
    statusLine.textContent = "Không tìm thấy chương.";
    return;
  }
  document.querySelector("#chapter-title").textContent =
    "Chương " + id + " · " + entry.chapter_title;
  if (!entry.file) {
    statusLine.textContent = "Chưa có bộ ôn tập";
    return;
  }
  chapter = await json("chapters/" + entry.file);
  if (
    chapter.schema_version !== "gdh.chapter.v1" ||
    chapter.chapter_id !== id ||
    chapter.chapter_title !== entry.chapter_title ||
    chapter.revision !== entry.revision ||
    chapter.questions.length !== 50
  )
    throw Error();
  storageKey = "gdh.chapter.v1.progress." + id;
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {}
  if (
    saved &&
    (saved.revision !== chapter.revision || saved.chapter_id !== id)
  ) {
    if (saved.submitted && !saved.historyRecorded) await chapterHistory.recover();
    statusLine.textContent =
      "Bài đã lưu thuộc phiên bản " +
      saved.revision +
      ". Bộ hiện tại là phiên bản " +
      chapter.revision +
      ". Bắt đầu lại để dùng bộ mới.";
    actions.append(button("Bắt đầu phiên bản mới", fresh, "btn-submit-sidebar"));
    return;
  }
  if (saved?.answers && typeof saved.answers === "object") {
    progress = saved;
    draw();
  } else fresh();
}
openChapter().catch(() => {
  statusLine.textContent = "Chưa tải được bộ ôn. Hãy tải lại trang.";
});
