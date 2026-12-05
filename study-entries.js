"use strict";

const studyEntries = (() => {
    const key = "gdh.v2.savedHistory";
    const home = "index.html?v=study2";

    function identity(entry) {
        return entry.attemptId || JSON.stringify([entry.exam, entry.time, entry.points,
            entry.qData?.map(question => question.id), entry.uAns]);
    }

    function list() {
        try {
            const saved = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(saved) ? saved.filter(Boolean) : [];
        } catch {
            return [];
        }
    }

    function merge(entries) {
        const combined = new Map(list().map(entry => [identity(entry), entry]));
        for (const entry of entries) {
            if (entry?.exam && (entry.attemptId || entry.qData?.length)) {
                combined.set(identity(entry), entry);
            }
        }
        localStorage.setItem(key, JSON.stringify(Array.from(combined.values())));
    }

    function addControls(container, entry, backToSaved = false) {
        container.replaceChildren();
        const save = document.createElement("button");
        save.type = "button";
        save.className = "quiz-back";
        const history = document.createElement("a");
        history.className = "quiz-back";
        history.textContent = backToSaved ? "Bài lưu để ôn" : "Lịch sử làm bài";
        history.href = home + (backToSaved ? "#saved" : "#history");
        const message = document.createElement("span");
        message.setAttribute("role", "status");
        const id = identity(entry);
        function refresh() {
            const saved = list().some(item => identity(item) === id);
            save.textContent = saved ? "Bỏ lưu bài này" : "Lưu để ôn lại";
            save.setAttribute("aria-pressed", String(saved));
            return saved;
        }
        refresh();
        save.onclick = () => {
            try {
                if (refresh()) {
                    const keep = list().filter(item => identity(item) !== id);
                    localStorage.setItem(key, JSON.stringify(keep));
                    message.textContent = "Đã bỏ lưu bài này.";
                } else {
                    merge([entry]);
                    message.textContent = "Đã thêm vào Bài lưu để ôn.";
                }
                refresh();
            } catch {
                message.textContent = "Chưa lưu được. Bộ nhớ trình duyệt có thể đang đầy hoặc bị chặn.";
            }
        };
        container.append(save, history, message);
    }

    return {home, list, merge, addControls};
})();
