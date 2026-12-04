"use strict";
const paper = document.querySelector("#paper"),
  actions = document.querySelector("#actions"),
  statusLine = document.querySelector("#status");
let chapter,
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
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    statusLine.textContent =
      "Trình duyệt chưa lưu được bài. Hãy giữ trang này mở.";
  }
}
function fresh() {
  progress = {
    chapter_id: chapter.chapter_id,
    revision: chapter.revision,
    answers: {},
    submitted: false,
  };
  undo.clear();
  pending = active = null;
  draw();
  save();
}
function matches(q) {
  const a = progress.answers[q.id];
  if (q.type === "cloze")
    return q.blanks.every((b) => a?.[b.id] === b.correct_option_id);
  return (
    Array.isArray(a) &&
    a.length === q.correct_option_ids.length &&
    q.correct_option_ids.every((id) => a.includes(id))
  );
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
    const blank = chapter.questions
      .find((x) => x.id === q)
      .blanks.find((x) => x.id === b);
    const o = blank.options.find((x) => x.id === progress.answers[q]?.[b]);
    s.textContent = "Ô " + b.slice(1) + " · " + (o?.text || "…");
    s.classList.toggle("active", active?.q === q && active.b === b);
  }
  for (const r of paper.querySelectorAll(".row")) {
    const { q, b, id } = r.dataset;
    const selected = progress.answers[q]?.[b] === id;
    r.classList.toggle("selected", selected);
    r.firstChild.setAttribute("aria-pressed", String(selected));
    r.lastChild.setAttribute(
      "aria-pressed",
      String(pending?.q === q && pending.b === b && pending.id === id),
    );
  }
  for (const btn of paper.querySelectorAll("[data-undo]"))
    btn.disabled = !undo.get(btn.dataset.undo)?.length;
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
  const stem = el("p", null, "stem");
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
  for (const b of q.blanks) {
    const group = el("fieldset");
    group.append(el("legend", "Ô " + b.id.slice(1)));
    b.options.forEach((o, i) => {
      const row = el("div", null, "row");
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
    group.append(button("Xóa ô " + b.id.slice(1), () => mark(q, b, null)));
    box.append(group);
  }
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
  box.append(back);
}
function choices(box, q) {
  const group = el("fieldset");
  group.append(el("legend", q.stem));
  if (q.type === "multi") group.append(el("small", "Chọn tất cả đáp án đúng."));
  q.options.forEach((o, i) => {
    const label = el("label", null, "choice"),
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
    el("strong", good ? "Đúng · 1 điểm" : "0 điểm", good ? "right" : "wrong"),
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
function draw() {
  paper.replaceChildren();
  actions.replaceChildren();
  statusLine.textContent = progress.submitted
    ? "Kết quả · " + chapter.questions.filter(matches).length + "/50 điểm"
    : "Nhấn giữ đáp án, kéo tới ô trống rồi thả. Bạn cũng có thể bấm A/B/C/D để điền ngay hoặc chạm từ rồi chạm ô.";
  for (const q of chapter.questions) {
    const box = el("article");
    box.append(el("h2", "Câu " + q.number));
    if (progress.submitted) review(box, q);
    else if (q.type === "cloze") cloze(box, q);
    else choices(box, q);
    paper.append(box);
  }
  if (progress.submitted)
    actions.append(
      button("Làm lại chương", () => {
        if (confirm("Bắt đầu lại chương này?")) {
          fresh();
          window.scrollTo(0, 0);
        }
      }),
    );
  else {
    refresh();
    actions.append(
      button("Nộp bài", () => {
        if (!confirm("Nộp bài và xem lời giải?")) return;
        progress.submitted = true;
        draw();
        save();
        window.scrollTo(0, 0);
      }),
    );
  }
}
async function json(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw Error();
  return r.json();
}
async function openChapter() {
  const id = Number(new URLSearchParams(location.search).get("id"));
  const entry = (await json("chapters/index.json")).find(
    (c) => c.chapter_id === id,
  );
  if (!entry) {
    statusLine.textContent = "Không tìm thấy chương.";
    return;
  }
  document.querySelector("h1").textContent =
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
    statusLine.textContent =
      "Bài đã lưu thuộc phiên bản " +
      saved.revision +
      ". Bộ hiện tại là phiên bản " +
      chapter.revision +
      ". Bắt đầu lại để dùng bộ mới.";
    actions.append(button("Bắt đầu phiên bản mới", fresh));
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
