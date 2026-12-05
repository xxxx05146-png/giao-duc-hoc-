"use strict";

// Each review card supplies a data-status: correct, wrong or blank.
function setupQuizReview(root) {
    root.innerHTML = `
        <div class="review-summary">
            <div class="review-score"><strong></strong><span>/10</span></div>
            <div><p class="review-caption">Kết quả bài làm</p><h2 class="review-title"></h2><p class="review-detail"></p></div>
        </div>
        <div class="review-filters" role="group" aria-label="Lọc đáp án theo kết quả"></div>
        <p class="review-empty" role="status" hidden></p>
        <button class="quiz-palette-toggle" type="button" aria-label="Bảng câu hỏi" title="Bảng câu hỏi" aria-controls="review-panel" aria-expanded="false"><span aria-hidden="true">☷</span></button>
        <section id="review-panel" class="quiz-question-panel" aria-label="Bảng câu hỏi" hidden>
            <h2 class="quiz-panel-title">Bảng câu hỏi</h2>
            <button class="review-restart btn-submit-sidebar" type="button"></button>
            <nav class="palette-grid" aria-label="Chọn câu để xem đáp án"></nav>
        </section>`;
    const restart = root.querySelector(".review-restart");
    const tools = setupQuizTools(root, restart);
    const filters = root.querySelector(".review-filters");
    const palette = root.querySelector("nav");
    const empty = root.querySelector(".review-empty");
    const labels = {all: "Tất cả", correct: "Đúng", wrong: "Sai", blank: "Bỏ trống"};

    function render(title, container, restartLabel, onRestart) {
        tools.close();
        const cards = Array.from(container.children);
        const counts = {all: cards.length, correct: 0, wrong: 0, blank: 0};
        cards.forEach(card => counts[card.dataset.status]++);
        const score = cards.length ? 10 * counts.correct / cards.length : 0;
        root.querySelector(".review-score strong").textContent = score.toLocaleString("vi-VN", {maximumFractionDigits: 2});
        root.querySelector(".review-title").textContent = title;
        const grade = score >= 9 ? "Xuất sắc" : score >= 8 ? "Giỏi" : score >= 6.5 ? "Khá" : score >= 5 ? "Đạt" : "Chưa đạt";
        root.querySelector(".review-detail").textContent = counts.correct + "/" + cards.length + " câu đúng · " + grade;
        restart.hidden = !onRestart;
        restart.textContent = restartLabel;
        restart.onclick = onRestart;

        function filter(status) {
            for (const button of filters.children) {
                button.setAttribute("aria-pressed", String(button.dataset.filter === status));
            }
            cards.forEach(card => { card.hidden = status !== "all" && card.dataset.status !== status; });
            empty.hidden = counts[status] > 0;
            empty.textContent = empty.hidden ? "" : "Không có câu nào trong nhóm này.";
        }
        filters.replaceChildren();
        for (const [status, label] of Object.entries(labels)) {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.filter = status;
            button.textContent = label + " · " + counts[status];
            button.onclick = () => filter(status);
            filters.append(button);
        }
        filter("all");
        palette.replaceChildren();
        cards.forEach((card, index) => {
            const number = index + 1;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "palette-item";
            button.dataset.status = card.dataset.status;
            button.textContent = number;
            button.setAttribute("aria-label", "Câu " + number + ", " + labels[card.dataset.status]);
            card.tabIndex = -1;
            button.onclick = () => {
                if (card.hidden) filter("all");
                tools.close();
                card.focus({preventScroll: true});
                card.scrollIntoView({behavior: "instant", block: "start"});
            };
            palette.append(button);
        });
    }
    return {render, close: tools.close};
}
