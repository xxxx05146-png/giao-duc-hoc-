"use strict";

let showSavedAttempts = false;

function renderAttemptList() {
    const saved = showSavedAttempts;
    document.getElementById("recent-attempts").setAttribute("aria-pressed", String(!saved));
    document.getElementById("saved-attempts").setAttribute("aria-pressed", String(saved));
    document.getElementById("recent-limit").hidden = saved;
    document.getElementById("delete-attempts").hidden = saved;
    const entries = saved ? studyEntries.list().reverse() : Store.getHistory();
    const body = document.getElementById("history-body");
    body.replaceChildren();
    if (!entries.length) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = 5;
        cell.className = "empty-state";
        cell.textContent = saved ? "Chưa có bài lưu để ôn. Bạn có thể lưu bài từ màn kết quả." : "Chưa có bài làm nào được lưu.";
        return;
    }
    for (const entry of entries) {
        if (!entry) continue;
        const row = body.insertRow();
        for (const value of [entry.time || "Không rõ", entry.exam, entry.correct + "/" + entry.total,
            Number(entry.points).toFixed(2)]) {
            row.insertCell().textContent = value;
        }
        const action = row.insertCell();
        let open;
        if (entry.chapterId && entry.attemptId) {
            open = document.createElement("a");
            const params = new URLSearchParams({id: entry.chapterId, attempt: entry.attemptId, v: "study2"});
            if (saved) params.set("from", "saved");
            open.href = "chapter.html?" + params;
        } else if (entry.qData?.length) {
            open = document.createElement("button");
            open.type = "button";
            open.onclick = () => showResult(entry, saved);
        } else {
            action.textContent = "Chỉ còn điểm";
            continue;
        }
        open.className = "quiz-back attempt-detail";
        open.textContent = "Xem lại";
        action.append(open);
    }
}

async function showHistory(saved = false) {
    showSavedAttempts = saved;
    toggleScreen("history-screen");
    document.getElementById("history-cap").textContent = CONFIG.historyLimit;
    renderAttemptList();
    if (!saved) {
        await chapterHistory.recover();
        if (!document.getElementById("history-screen").classList.contains("hidden")) renderAttemptList();
    }
}

window.addEventListener("hashchange", () => {
    if (location.hash === "#history" || location.hash === "#saved") {
        showHistory(location.hash === "#saved");
    } else if (!document.getElementById("history-screen").classList.contains("hidden")) {
        goHome();
    }
});
