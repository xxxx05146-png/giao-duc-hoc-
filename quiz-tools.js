"use strict";

function setupQuizTools(root, panelAction) {
    const toggle = root.querySelector(".quiz-palette-toggle");
    const panel = root.querySelector(".quiz-question-panel");
    const icon = toggle.firstElementChild;

    function close() {
        if (panel.hidden) return false;
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        icon.textContent = "☷";
        return true;
    }

    toggle.addEventListener("click", () => {
        if (close()) return;
        panel.hidden = false;
        toggle.setAttribute("aria-expanded", "true");
        icon.textContent = "×";
        if (panelAction && !panelAction.hidden) {
            panel.scrollTop = 0;
            panelAction.focus({preventScroll: true});
            return;
        }
        const current = panel.querySelector(".current-view") || panel.querySelector(".palette-item");
        current?.focus();
    });
    document.addEventListener("pointerdown", (event) => {
        if (!panel.contains(event.target) && !toggle.contains(event.target)) close();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && close()) toggle.focus();
    });

    return { close, get isOpen() { return !panel.hidden; } };
}
