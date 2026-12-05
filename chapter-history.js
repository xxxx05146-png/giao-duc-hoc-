"use strict";

const chapterHistory = (() => {
    const key = "gdh.v2.history";
    const limit = 40;
    const progressPrefix = "gdh.chapter.v1.progress.";

    function readProgress(chapterId) {
        try { return JSON.parse(localStorage.getItem(progressPrefix + chapterId)); }
        catch { return null; }
    }

    function getProgressKeys() {
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const name = localStorage.key(i);
            if (name?.startsWith(progressPrefix)) keys.push(name);
        }
        return keys;
    }

    function matches(question, answer) {
        if (question.type === "cloze") {
            return question.blanks.every(blank => answer?.[blank.id] === blank.correct_option_id);
        }
        return Array.isArray(answer) &&
            answer.length === question.correct_option_ids.length &&
            question.correct_option_ids.every(id => answer.includes(id));
    }

    async function readJSON(url) {
        const response = await fetch(url, {cache: "no-cache"});
        if (!response.ok) throw Error("Không tải được bộ câu hỏi.");
        return response.json();
    }

    async function loadRevision(chapterId, revision) {
        if (!Number.isInteger(chapterId) || chapterId < 1 || !Number.isInteger(revision) || revision < 1) {
            throw Error("Phiên bản chương không hợp lệ.");
        }
        let data;
        try {
            data = await readJSON("chapters/history/" + String(chapterId).padStart(2, "0") + "-v" + revision + ".json");
        } catch {
            const catalog = await readJSON("chapters/index.json");
            const current = catalog.find(item => item.chapter_id === chapterId && item.revision === revision);
            if (current?.file) data = await readJSON("chapters/" + current.file);
        }
        if (data?.schema_version !== "gdh.chapter.v1" || data.chapter_id !== chapterId ||
            data.revision !== revision || !data.questions?.length) {
            throw Error("Không tìm thấy phiên bản chương đã làm.");
        }
        return data;
    }

    function read() {
        const entries = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(entries) ? entries : [];
    }

    function buildEntry(chapter, progress) {
        const attemptId = progress.attemptId || "legacy-" + chapter.chapter_id + "-" + chapter.revision;
        const correct = chapter.questions.filter(question => matches(question, progress.answers[question.id])).length;
        const total = chapter.questions.length;
        return {
            attemptId,
            chapterId: chapter.chapter_id,
            revision: chapter.revision,
            time: progress.submittedAt ? new Date(progress.submittedAt).toLocaleString("vi-VN") : "",
            exam: "Chương " + chapter.chapter_id + " · " + chapter.chapter_title,
            correct,
            total,
            points: Number((correct * 10 / total).toFixed(2)),
            uAns: progress.answers,
        };
    }

    function record(chapter, progress) {
        const entry = buildEntry(chapter, progress);
        const entries = read();
        if (entries.some(item => item?.attemptId === entry.attemptId)) return;
        if (progress.submittedAt) entries.unshift(entry);
        else entries.push(entry);
        localStorage.setItem(key, JSON.stringify(entries.slice(0, limit)));
    }

    async function recover() {
        let progressKeys;
        try { progressKeys = getProgressKeys(); } catch { return; }
        await Promise.allSettled(progressKeys.map(async name => {
            const raw = localStorage.getItem(name);
            const saved = JSON.parse(raw);
            if (!saved?.submitted || saved.historyRecorded || !saved.answers) return;
            const chapter = await loadRevision(saved.chapter_id, saved.revision);
            if (localStorage.getItem(name) !== raw) return;
            record(chapter, saved);
            saved.historyRecorded = true;
            localStorage.setItem(name, JSON.stringify(saved));
        }));
    }

    function markCleared() {
        for (const name of getProgressKeys()) {
            const saved = JSON.parse(localStorage.getItem(name));
            if (!saved?.submitted || saved.historyRecorded) continue;
            saved.historyRecorded = true;
            localStorage.setItem(name, JSON.stringify(saved));
        }
    }

    return {key, limit, matches, loadRevision, buildEntry, record, read, readProgress, recover, markCleared};
})();
