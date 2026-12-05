"use strict";

const QuizHistory = (() => {
    const key = "gdh.v2.history";
    const clearedKey = "gdh.v2.chapterHistoryCleared";
    const limit = 40;

    function read() {
        try {
            const entries = JSON.parse(localStorage.getItem(key));
            if (!Array.isArray(entries)) return [];
            const snapshots = new Map(entries.filter(entry => entry?.attemptId && entry.qData)
                .map(entry => [entry.attemptId, entry.qData]));
            return entries.map(entry => {
                if (!entry?.questionsFrom) return entry;
                const {questionsFrom, ...fields} = entry;
                return {...fields, qData: snapshots.get(questionsFrom)};
            });
        } catch {
            return [];
        }
    }

    function write(entries, trimOnQuota = true) {
        // Repeated chapter attempts can share the same question snapshot. References
        // point to earlier entries so trimming the oldest entries keeps them valid.
        const snapshots = new Map();
        const retained = entries.slice(0, limit).map(entry => {
            if (entry.kind !== "chapter" || !entry.attemptId || !entry.qData) return entry;
            const {qData, ...fields} = entry;
            const snapshot = JSON.stringify(qData);
            const questionsFrom = snapshots.get(snapshot);
            if (questionsFrom) return {...fields, questionsFrom};
            snapshots.set(snapshot, entry.attemptId);
            return entry;
        });
        while (true) {
            try {
                localStorage.setItem(key, JSON.stringify(retained));
                return true;
            } catch (error) {
                if (!trimOnQuota || error.name !== "QuotaExceededError" || retained.length <= 1) return false;
                retained.pop();
            }
        }
    }

    function add(entry) {
        return write([entry, ...read()]);
    }

    function clear() {
        localStorage.removeItem(key);
        localStorage.setItem(clearedKey, String(Date.now()));
    }

    function chapterProgressKey(id) {
        return "gdh.chapter.v1.progress." + id;
    }

    function unarchivedChapterProgress(id) {
        try {
            const clearedAt = Number(localStorage.getItem(clearedKey));
            const progress = JSON.parse(localStorage.getItem(chapterProgressKey(id)));
            if (progress?.submitted && !progress.historyArchived && progress.answers &&
                typeof progress.answers === "object" && progress.chapter_id === id) {
                if (clearedAt && (Date.parse(progress.submittedAt) || 0) <= clearedAt) return null;
                return progress;
            }
        } catch {}
        return null;
    }

    function recoverChapter(chapter) {
        const progress = unarchivedChapterProgress(chapter.chapter_id);
        if (!progress || progress.revision !== chapter.revision) return false;

        const history = read();
        const entry = chapterHistoryEntry(chapter, progress);
        const alreadySaved = history.some(item => item.attemptId === entry.attemptId);
        if (!alreadySaved) {
            const saved = progress.attemptId ? add(entry) :
                history.length < limit && write([...history, entry], false);
            if (!saved) return false;
        }
        try {
            localStorage.setItem(chapterProgressKey(chapter.chapter_id),
                JSON.stringify({...progress, historyArchived: true}));
        } catch {}
        return !alreadySaved;
    }

    return {key, limit, read, write, add, clear, chapterProgressKey, unarchivedChapterProgress, recoverChapter};
})();

function chapterAnswerStatus(question, answer) {
    if (question.type === "cloze") {
        if (question.blanks.every(blank => answer?.[blank.id] === blank.correct_option_id)) return "correct";
        return question.blanks.some(blank => answer?.[blank.id]) ? "wrong" : "blank";
    }
    if (!Array.isArray(answer) || !answer.length) return "blank";
    const key = question.correct_option_ids;
    return answer.length === key.length && key.every(id => answer.includes(id)) ? "correct" : "wrong";
}

function chapterHistoryEntry(chapter, {answers, attemptId, submittedAt}) {
    const correct = chapter.questions.filter(question => chapterAnswerStatus(question, answers[question.id]) === "correct").length;
    const total = chapter.questions.length;
    // Keep the original review content available after a question bank update.
    const qData = chapter.questions.map(question => {
        const {id, number, type, stem, blanks, options, correct_option_ids, explanation, sources} = question;
        return {id, number, type, stem, blanks, options, correct_option_ids,
            explanation: {correct: explanation.correct},
            sources: sources.map(({section, start_line, end_line, quote}) => ({section, start_line, end_line, quote}))};
    });
    return {
        kind: "chapter",
        attemptId: attemptId || "legacy-chapter-" + chapter.chapter_id + "-" + chapter.revision,
        chapterId: chapter.chapter_id,
        time: submittedAt ? new Date(submittedAt).toLocaleString("vi-VN") : "",
        exam: "Chương " + chapter.chapter_id + " · " + chapter.chapter_title,
        correct,
        total,
        points: Number((10 * correct / total).toFixed(2)),
        qData,
        uAns: answers
    };
}
