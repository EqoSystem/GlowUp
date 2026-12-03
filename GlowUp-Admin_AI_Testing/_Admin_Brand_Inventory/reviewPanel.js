// The "Review product details" window of Quick fill: reviewModel.js decides the rows, this paints them.
// Resolves with the ids of the ticked rows, or null when the admin cancels. Nothing is saved here.
import { escapeHtml } from "../_Shared/adminCommon.js";
import { dialogFrame } from "../_Shared/adminShell.js";

const SECTIONS = [["product", "Product information"], ["ingredients", "Ingredients"], ["extra", "Additional information"]];
const STATES = { verified: "Verified", review: "Needs review", unavailable: "Unavailable" };
const LONG = 160;

function valueHtml(r) {
    if (!r.text) return '<span class="muted">Not given by the page</span>';
    if (r.list) {
        return `<p class="field-hint">${escapeHtml(r.completeness)}</p>
            <details><summary>Show ${r.list.length} ingredient names</summary><p class="qf-long">${escapeHtml(r.list.join(", "))}</p></details>
            ${r.unknown.length ? `<p class="qf-warn">Not recognised: ${escapeHtml(r.unknown.join(", "))}</p>` : ""}`;
    }
    if (r.shades) {
        return `<ul class="qf-shades">${r.shades.map((s) => `<li><span class="qf-dot" style="background:${s.hex}"></span>${escapeHtml(s.label)} <small class="muted">${s.hex}${s.from ? " · " + escapeHtml(s.from) : ""}</small></li>`).join("")}</ul>`;
    }
    if (r.text.length > LONG) return `<details><summary>${escapeHtml(r.text.slice(0, 90))}...</summary><p class="qf-long">${escapeHtml(r.text)}</p></details>`;
    return `<span>${escapeHtml(r.text)}</span>`;
}

const rowHtml = (r) => `<li class="qf-row" data-id="${r.id}">
    <input type="checkbox" id="qfPick-${r.id}" data-row="${r.id}"${r.ticked ? " checked" : ""}${r.selectable ? "" : " disabled"}>
    <div class="qf-row-body">
        <div class="qf-row-head"><label for="qfPick-${r.id}">${escapeHtml(r.label)}</label><span class="qf-state qf-state-${r.state}">${STATES[r.state]}</span></div>
        ${valueHtml(r)}
        ${r.current && r.current !== r.text ? `<p class="field-hint">In the form now: ${escapeHtml(r.current.slice(0, 220))}</p>` : ""}
        ${r.note ? `<p class="field-hint">${escapeHtml(r.note)}</p>` : ""}
    </div>
</li>`;

export function openReviewPanel({ title, url, review }) {
    return new Promise((resolve) => {
        const finish = (answer) => { frame.close(); resolve(answer); };
        const frame = dialogFrame(title, () => finish(null));
        frame.box.classList.add("wide", "qf-compare");
        const link = /^https:\/\//i.test(String(url || "")) ? url : "";
        frame.box.insertAdjacentHTML("beforeend", `
            <p class="modal-intro">Tick what goes into the Add Product form. Nothing is saved or published until you press Save Product.</p>
            <label class="qf-all"><input type="checkbox" data-act="all"> Select all</label>
            <div class="qf-body" tabindex="0">
                ${SECTIONS.map(([id, heading]) => `<section><h4>${heading}</h4>
                    ${id === "extra" ? `<p class="qf-source">Source page: ${link ? `<a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link)}</a>` : "not known"}</p>` : ""}
                    <ul class="qf-rows">${review.rows.filter((r) => r.section === id).map(rowHtml).join("")}</ul>
                    ${id === "extra" && review.warnings.length ? `<ul class="qf-warnings">${review.warnings.map((w) => `<li class="qf-warn">${escapeHtml(w)}</li>`).join("")}</ul>` : ""}
                </section>`).join("")}
            </div>
            <div class="modal-actions"><button type="button" class="cancel-btn" data-act="cancel">Cancel</button><button type="button" class="save-btn" data-act="ok">Fill Selected Values</button></div>`);
        const all = frame.box.querySelector('[data-act="all"]'), ok = frame.box.querySelector('[data-act="ok"]');
        const boxes = Array.from(frame.box.querySelectorAll("[data-row]:not(:disabled)"));
        const paint = () => {
            const n = boxes.filter((b) => b.checked).length;
            all.checked = n > 0 && n === boxes.length;
            all.indeterminate = n > 0 && n < boxes.length;
            all.disabled = boxes.length === 0;
            ok.disabled = n === 0;
        };
        all.addEventListener("change", () => { boxes.forEach((b) => { b.checked = all.checked; }); paint(); });
        boxes.forEach((b) => b.addEventListener("change", paint));
        frame.box.querySelector('[data-act="cancel"]').addEventListener("click", () => finish(null));
        ok.addEventListener("click", () => finish(boxes.filter((b) => b.checked).map((b) => b.dataset.row)));
        paint();
    });
}
