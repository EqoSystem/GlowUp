// Search and import for ingredients (3 December 2026). Searching and View read what the page already holds: the INCI list the
// site ships with and the Curator's own entries. Only "Search online" and an import ask the outside sources (draftIngredient).
import { escapeHtml, notify, sameKey } from "../_Shared/adminCommon.js";
import { mountHints } from "../_Shared/buttonHints.js";
import { createRateLimit, matchInci } from "../_Shared/localSearch.js";

const el = (id) => document.getElementById(id);
const COSING = "https://ec.europa.eu/growth/tools-databases/cosing/details/";

/**
 * deps:
 *   find(name)          the Curator entry that has this name, or null
 *   add(name, signal)   adds one name as a Pending entry: "added" | "listed" | "unknown"
 *   draft(name)         the online look-up for one name (draftIngredient, strict)
 *   reload()            reads the Curator again
 *   open(entry)         opens an entry's window
 *   show()              shows the entries waiting for review
 */
export function mountCuratorSearch(deps) {
    const box = el("curSiQuery"), body = el("curSiBody"), run = el("curSiRun"), online = el("curSiOnline");
    const batch = new Map();                       // key -> name, kept across searches
    const viewing = new Set();
    let rows = [], lastTyped = "", names = null, loading = null, abort = null, busy = false;
    const searchRate = createRateLimit(20, 10000), onlineRate = createRateLimit(5, 60000);
    const note = (text) => { el("curSiNote").textContent = text; el("curSiNote").hidden = !text; };

    function load() {
        if (names) return Promise.resolve(names);
        loading = loading || fetch(new URL("../_Shared/data/inciNames.json", import.meta.url).href, { credentials: "omit" })
            .then((r) => { if (!r.ok) throw new Error("not loaded"); return r.json(); })
            .then((data) => { if (!data || !data.names) throw new Error("not loaded"); names = data.names; note(""); return names; })
            .catch((error) => { loading = null; note("The ingredient list did not load. Press Search to try again."); throw error; });
        return loading;
    }
    load().catch(() => {});

    const rowOf = (name, id = "", extra = null) => ({ key: sameKey(name), name, id, extra });
    const title = () => (rows.length ? `${rows.length} found for "${lastTyped}"` : `Nothing found for "${lastTyped}". Check the spelling, or press Search online.`);

    async function search() {
        if (busy) return;
        const typed = box.value.trim();
        if (typed.length < 2) { box.focus(); notify("Type at least two letters of an ingredient name.", "info"); return; }
        const wait = searchRate();
        if (wait) { note(`Too many searches. Wait ${wait} second${wait === 1 ? "" : "s"}.`); return; }
        try { await load(); } catch (error) { return; }
        note("");
        lastTyped = typed; viewing.clear();
        rows = matchInci(names, typed).map((m) => rowOf(m.name.toUpperCase(), m.id));
        // the Curator's own entry for exactly what was typed, also when the INCI list files it under another name
        const own = deps.find(typed);
        if (own && !rows.some((r) => deps.find(r.name) === own)) rows.unshift(rowOf(own.name));
        el("curSiResults").hidden = false;
        paint();
    }

    async function searchOnline() {
        if (busy || !lastTyped) return;
        const wait = onlineRate();
        if (wait) { note(`Too many online searches. Wait ${wait} second${wait === 1 ? "" : "s"}.`); return; }
        busy = true; online.disabled = true; run.disabled = true;
        note("Asking the online sources...");
        try {
            const draft = await deps.draft(lastTyped);
            if (!draft.identified) note("The online sources do not know this name. Your results are still here.");
            else if (rows.some((r) => r.key === sameKey(draft.name))) note("Nothing more was found online.");
            else { rows.unshift(rowOf(draft.name, "", draft)); note("1 more found online."); }
        } catch (error) { note("The online search did not work. Your results are still here."); }
        finally { busy = false; online.disabled = false; run.disabled = false; paint(); }
    }

    function detail(r) {
        const entry = deps.find(r.name), from = entry || r.extra || {};
        const fact = (label, value) => `<div><dt>${label}</dt><dd>${value ? escapeHtml(value) : "-"}</dd></div>`;
        return `<div class="si-detail"><div class="si-detail-text"><dl class="si-facts">${fact("INCI name", r.name)}${fact("CosIng number", r.id)}${fact("Purpose", from.purpose)}${fact("Also known as", (from.aliases || []).join(", "))}</dl>
            <p>${from.description ? escapeHtml(from.description) : `<span class="muted">${entry ? "No definition yet." : "Not in the Curator yet: its details are filled in when it is imported."}</span>`}</p>
            <p class="small">Source: ${r.id ? `<a href="${COSING}${encodeURIComponent(r.id)}" target="_blank" rel="noopener noreferrer">ec.europa.eu ↗</a>` : entry ? "GlowUp Curator" : "online look-up"}</p></div></div>`;
    }

    function paint() {
        el("curSiTitle").textContent = title();
        el("curSiPickAll").hidden = !rows.some((r) => !deps.find(r.name));
        body.innerHTML = rows.map((r) => {
            const entry = deps.find(r.name), open = viewing.has(r.key);
            const pick = entry ? "" : `<input type="checkbox" data-cs-pick="${escapeHtml(r.key)}" aria-label="Tick ${escapeHtml(r.name)}"${batch.has(r.key) ? " checked" : ""}>`;
            const status = entry
                ? `<span class="chip good">In Curator</span> <button type="button" class="btn" data-cs-open="${escapeHtml(r.key)}">Open</button>`
                : `<span class="chip">New</span>`;
            return `<tr><td class="si-pick">${pick}</td><td class="si-name"><strong>${escapeHtml(r.name)}</strong></td><td class="si-status">${status}</td>
                <td class="actions"><button type="button" class="btn" data-cs-view="${escapeHtml(r.key)}" aria-expanded="${open}">${open ? "Hide" : "View"}</button></td></tr>`
                + (open ? `<tr class="si-detail-row"><td colspan="4">${detail(r)}</td></tr>` : "");
        }).join("") || `<tr><td colspan="4" class="table-message">No ingredients to show.</td></tr>`;
        paintBatch();
    }

    function paintBatch() {
        el("curSiBatch").hidden = batch.size === 0;
        el("curSiBatchWords").textContent = batch.size ? `Batch: ${batch.size} ingredient${batch.size === 1 ? "" : "s"}, ready to import` : "";
        el("curSiImport").textContent = batch.size ? `Import batch (${batch.size})` : "Import batch";
        el("curSiImport").disabled = busy || !batch.size;
        el("curSiClear").disabled = busy;
    }

    // a look-up that hangs gives up after 20 s; Cancel stops waiting at once
    const inTime = (promise, signal) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timeout")), 20000);
        const stop = () => reject(new Error("stopped"));
        signal.addEventListener("abort", stop, { once: true });
        promise.then(resolve, reject).finally(() => { clearTimeout(timer); signal.removeEventListener("abort", stop); });
    });

    async function importBatch() {
        if (busy || !batch.size) return;
        busy = true; abort = new AbortController();
        const signal = abort.signal, say = el("curSiSay"), cancel = el("curSiCancel"), show = el("curSiShow");
        el("curSiStatus").hidden = false; cancel.hidden = false; show.hidden = true; run.disabled = true; online.disabled = true;
        paintBatch();
        const added = [], listed = [], unknown = [], failed = [];
        const list = Array.from(batch.entries());
        for (let i = 0; i < list.length && !signal.aborted; i++) {
            const [key, name] = list[i];
            say.textContent = `Importing ${i + 1} of ${list.length}: ${name}`;
            try {
                const result = await inTime(deps.add(name, signal), signal);
                if (result === "unknown") { unknown.push(name); continue; }
                (result === "listed" ? listed : added).push(name);
                batch.delete(key);
            } catch (error) {
                if (!signal.aborted) { console.warn("Search and import:", error && error.code ? error.code : error); failed.push(name); }
            }
        }
        const stopped = signal.aborted;
        if (added.length) await deps.reload();
        busy = false; abort = null; cancel.hidden = true; run.disabled = false; online.disabled = false;
        const parts = [stopped ? "Stopped." : "", added.length ? `Added ${added.length} to the Review queue as Pending.` : "Nothing new was added."];
        if (listed.length) parts.push(`Already listed: ${listed.join(", ")}.`);
        if (unknown.length) parts.push(`Not found by the sources (use Add): ${unknown.join(", ")}.`);
        if (failed.length) parts.push(`Not finished (check the connection and try again): ${failed.join(", ")}.`);
        say.textContent = parts.filter(Boolean).join(" ");
        show.hidden = !added.length;
        paint();
    }

    run.addEventListener("click", search);
    box.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); search(); } });
    online.addEventListener("click", searchOnline);
    el("curSiImport").addEventListener("click", importBatch);
    el("curSiClear").addEventListener("click", () => { batch.clear(); paint(); });
    el("curSiPickAll").addEventListener("click", () => { rows.filter((r) => !deps.find(r.name)).forEach((r) => batch.set(r.key, r.name)); paint(); });
    el("curSiCancel").addEventListener("click", () => { if (abort) abort.abort(); });
    el("curSiShow").addEventListener("click", () => deps.show());
    body.addEventListener("change", (event) => {
        const pick = event.target.closest("[data-cs-pick]");
        const row = pick && rows.find((r) => r.key === pick.dataset.csPick);
        if (!row) return;
        if (pick.checked) batch.set(row.key, row.name); else batch.delete(row.key);
        paintBatch();
    });
    body.addEventListener("click", (event) => {
        const view = event.target.closest("[data-cs-view]");
        if (view) { if (!viewing.delete(view.dataset.csView)) viewing.add(view.dataset.csView); paint(); return; }
        const open = event.target.closest("[data-cs-open]");
        const row = open && rows.find((r) => r.key === open.dataset.csOpen);
        const entry = row && deps.find(row.name);
        if (entry) deps.open(entry);
    });
    mountHints(el("curSiPanel"));
}
