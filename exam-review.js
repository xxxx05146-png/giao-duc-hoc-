"use strict";

const examReview = setupQuizReview(document.getElementById("exam-review"));

function showResult(entry, backToSaved = false) {
    toggleScreen("result-screen");
    studyEntries.addControls(document.getElementById("exam-study"), entry, backToSaved);
    document.getElementById("review-container").innerHTML = entry.qData.map(function (q, i) {
        const picked = entry.uAns[q.id];
        const isCorrect = picked === q.answer;
        const status = picked === undefined ? "blank" : isCorrect ? "correct" : "wrong";
        const verdict = {correct: "Đúng", wrong: "Sai", blank: "Bỏ trống"}[status];

        const opts = q.options.map(function (opt, oi) {
            const key = oi === q.answer;
            const chosen = oi === picked;
            const kind = key ? "right" : chosen ? "wrong" : "";
            const mark = key && chosen ? " · Bạn chọn đúng" : key ? " · Đáp án đúng" : chosen ? " · Bạn đã chọn" : "";
            return '<div class="review-option ' + kind + '">' + String.fromCharCode(65 + oi) + ". " + escapeHtml(opt) + mark + "</div>";
        }).join("");

        return '<article class="question-block review-item" data-status="' + status + '">' +
               '<strong class="review-verdict">' + verdict + '</strong>' +
               '<h3 class="question-text">Câu ' + (i + 1) + ". " + escapeHtml(q.question) + "</h3>" +
               opts + '<button type="button" class="fb-trigger" data-qid="' + escapeHtml(q.id) + '" data-qtext="' + escapeHtml(q.question) + '" onclick="openFeedback(this.dataset.qid, this.dataset.qtext)">🚩 Báo lỗi / góp ý câu này</button>' +
               "</article>";
    }).join("");

    const isChapter = /^Chương\s/i.test(entry.exam);
    const label = isChapter ? "Làm lại chương" : "Làm lại đề";
    examReview.render(entry.exam, document.getElementById("review-container"), label, () => {
        if (confirm(label + " này?")) beginExam(entry.exam, entry.qData);
    });
    window.scrollTo({top: 0, behavior: "instant"});
}
