"use strict";
const paper = document.querySelector("#paper"),
  actions = document.querySelector("#actions"),
  statusLine = document.querySelector("#status");
let chapter,
  progress,
  storageKey,
  pending,
  dragged,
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
  pending = dragged = active = null;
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
    slot.ondragover = (e) => {
      if (target(dragged, q, b)) e.preventDefault();
    };
    slot.ondrop = (e) => {
      e.preventDefault();
      if (target(dragged, q, b)) mark(q, b, dragged.id);
      dragged = null;
    };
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
      word.draggable = true;
      word.ondragstart = (e) => {
        dragged = { q: q.id, b: b.id, id: o.id };
        e.dataTransfer.setData("text/plain", o.id);
        e.dataTransfer.effectAllowed = "copy";
      };
      word.ondragend = () => {
        dragged = null;
      };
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
    : "50 câu · Bấm chữ A/B/C/D để điền ngay, hoặc chọn từ rồi chạm ô. Bạn cũng có thể kéo từ vào ô tương ứng.";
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
