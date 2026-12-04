// "Quick fill" at the top of the Add Product form: a name or a barcode in, a filled form out.
// The admin still checks and saves: nothing is written to the database here.
// Every value put into the form is marked "Detected" with the source it came from (capture.js); a value already in the form is
// never replaced unless the admin ticks it in the comparison window.
// 28 Nov 2026 (owner): the photo, gallery and phone buttons were removed. Opening a product that lacks details fills the EMPTY
// fields by itself (autoFill): it asks the sources by barcode, then by brand and name, and takes only a sure match of the same brand.
import { signInWords } from "../_Shared/signInWords.js";
import { escapeHtml } from "../_Shared/adminCommon.js";
import { auth } from "../_Database/firebase-console.js";
import { icon, dialogFrame } from "../_Shared/adminShell.js";
import { lookupProduct } from "../_Shared/quickFill.js";
import { brandFor, existingProduct, queryKind, officialLinks } from "../_Shared/smartAdd.js";
import { planFill, chosenValues, matchRoute, ROUTE_WORDS, fieldLabel } from "../_Shared/capture.js";
import { barcodeKey, compactName } from "../_Shared/glowupRules.js";
import { splitIngredientList } from "../_Shared/ingredientPaste.js";
import { swatchColours } from "../_Shared/swatchColour.js";
import { buildReview, chosen } from "../_Shared/reviewModel.js";
import { openReviewPanel } from "./reviewPanel.js";
import { autoShades } from "./shadeAutoFill.js";
import { mountSiteScan } from "./siteScan.js";

const el = (id) => document.getElementById(id);
// the fields autoFill tries to complete (the photo link and the shades are left to the admin)
const AUTO_KEYS = ["name", "brand", "cosmeticType", "barcode", "fdaNumber", "ingredients"];

// readForm(): the form's current values { name, brand, cosmeticType, imageUrl, barcode, fdaNumber, ingredients }.
// fill(values, { partial }): puts values into the form. noteOrigins(rows, method, score): marks the filled fields as Detected.
// noteRaw(text, from): keeps the ingredient statement exactly as the source gave it.
// editingId(): the id of the product open in the form ("" for a new one), so its own inventory row is not "already in the inventory".
// readOrigins(): the form's fieldOrigins. identify(name): the INCI check of one ingredient name, or null.
// addShades(list of { hex, name, code }, from): puts shades with a colour into the shade editor (marked Needs review).
// needColour(list of { name, code }): shades the page names without a readable colour; the editor offers to pick each one.
// importScanned(records, host): saves products found by a site scan as Pending (adminBrandInventory.js) and returns a summary.
export function mountProductQuickFill({ brands, products, readForm, fill, openExisting, noteOrigins, noteRaw, editingId = () => "", addShades = null, needColour = null, importScanned = null, readOrigins = () => ({}), identify = null }) {
    let shown = [];
    let run = 0;                                   // a newer fill (or a closed form) makes an older automatic fill stop
    const status = (text, tone) => { const s = el("productQuickStatus"); s.textContent = text || ""; s.className = "field-hint qf-status" + (tone ? " " + tone : ""); };
    const token = () => (auth.currentUser ? auth.currentUser.getIdToken() : "");
    // QA 30 Nov 2026 (owner): the button says what it does and shows a spinner while it searches
    const busy = (on) => {
        const button = el("productQuickFind");
        button.disabled = on; button.classList.toggle("is-loading", on); button.setAttribute("aria-busy", on ? "true" : "false");
        button.innerHTML = on ? '<span class="qf-spinner" aria-hidden="true"></span>Finding...' : `${icon("search")}Find Product`;
    };
    // the page a candidate came from: the link of its first source ("title | https://..."), else the brand's official site
    const sourceLink = (c) => {
        const fromSource = (c.sources || []).map((line) => String(line).slice(String(line).lastIndexOf("|") + 1).trim()).find((url) => /^https:\/\//i.test(url));
        return fromSource || (officialLinks(c, brands())[0] || {}).url || "";
    };
    const sameAsOpen = (c) => { const same = existingProduct(c, products(), brands()); return same && same.id === editingId() ? null : same; };

    function paint(list) {
        shown = list;
        const host = el("productQuickResults");
        if (list.length === 0) { host.innerHTML = ""; return; }
        host.innerHTML = list.map((c, at) => {
            const brand = brandFor(c.brand, brands());
            const same = sameAsOpen(c);
            const route = matchRoute(c.score);
            const facts = [
                c.cosmeticType || "kind not known",
                c.ingredients.length ? `${c.ingredients.length} ingredients` : "no ingredient list",
                c.barcode ? `barcode ${c.barcode}` : "",
                c.fdaNumber ? `FDA ${c.fdaNumber}` : "",
                brand ? "" : (c.brand ? "new brand" : "brand not known")
            ].filter(Boolean).join(" · ");
            const notMakeup = c.makeup === "skincare" || c.makeup === "out";
            const disagree = (c.conflicts || []).map((x) => fieldLabel(x.key).toLowerCase());
            const picture = /^https:\/\//i.test(String(c.imageUrl || "")) ? c.imageUrl : "";
            const link = sourceLink(c);
            return `<div class="qf-hit${notMakeup ? " qf-out" : ""}">
                <span class="qf-thumb">${icon("lipstick")}${picture ? `<img src="${escapeHtml(picture)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}</span>
                <div class="qf-hit-text"><small class="qf-brand">${escapeHtml(c.brand || "Brand not known")}</small>
                    <strong>${escapeHtml(c.name)}</strong>
                    <small class="qf-from">Source: ${escapeHtml(c.origins.join(" + "))}${c.note ? " · " + escapeHtml(c.note) : ""}</small>
                    <small>${escapeHtml(facts)}</small>
                    ${ROUTE_WORDS[route] ? `<small class="qf-route qf-route-${route}">${escapeHtml(ROUTE_WORDS[route])}${route === "strong" ? "" : ": compare the name with the pack"}</small>` : ""}
                    ${disagree.length ? `<small class="qf-warn">The sources disagree on the ${escapeHtml(disagree.join(", "))}: you choose when you fill.</small>` : ""}
                    ${notMakeup ? '<small class="qf-warn">Not make-up: GlowUp cannot list it.</small>' : ""}
                    ${same ? `<small class="qf-warn">Already in the inventory as "${escapeHtml(same.name)}".</small>` : ""}</div>
                <div class="qf-hit-actions">
                    ${link ? `<a class="btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${icon("eye")}View Source</a>` : ""}
                    ${same ? `<button type="button" class="btn" data-open="${at}">Open existing</button>`
                        : `<button type="button" class="btn primary" data-fill="${at}"${notMakeup ? " disabled" : ""}>${icon("edit")}Review &amp; Edit</button>`}
                </div>
            </div>`;
        }).join("");
    }

    // ---- "Fill from the brand's page" (29 Nov 2026, panel revision): one official link in, a filled form out ----
    // api/official-page.js reads the page; every value it returns was checked to be printed on that page.
    const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch (error) { return ""; } };
    const sameSite = (a, b) => !!a && !!b && (a === b || a.endsWith("." + b) || b.endsWith("." + a));
    function officialNote(pageHost, brandName) {
        const brand = brandFor(brandName, brands());
        if (!brand) return { tone: "warn", text: "Brand not in the inventory yet: check this is the brand's own website." };
        const saved = hostOf(brand.website || "");
        if (!saved) return { tone: "warn", text: `No official website is saved for ${brand.name}: check this is its own site, then save it on the brand.` };
        return sameSite(pageHost, saved) ? { tone: "ok", text: `Official site of ${brand.name}.` } : { tone: "warn", text: `Not ${brand.name}'s saved website (${saved}): check this is the official page.` };
    }

    async function findLink(url) {
        const mine = ++run;
        status("Reading the brand's page...");
        busy(true);
        try {
            let response;
            try {
                response = await fetch("/api/official-page", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await token() }, body: JSON.stringify({ url }) });
            } catch (error) { if (mine === run) status("The page could not be read: no connection. Try again.", "warn"); return; }
            if (mine !== run) return;
            const answer = await response.json().catch(() => ({}));
            if (response.status === 401) { status(signInWords(answer.reason), "warn"); return; }
            if (response.status === 429) { status("Six pages a minute at most. Wait a minute, then try again.", "warn"); return; }
            if (response.status === 503) { status("Reading pages is not set up on this website yet.", "warn"); return; }
            if (!response.ok) { status("The page could not be read this time. Try again in a minute, or paste the ingredient list from the page.", "warn"); return; }
            // 30 Nov 2026: a home page or a category page is a whole site, not one product: scan it for products
            if (!answer.found && answer.why === "site") { paint([]); status(""); siteScan.start(answer.url || url); return; }
            if (!answer.found) { paint([]); status(answer.message || "Nothing could be read from that page.", "warn"); return; }
            await fillFromPage(answer, mine, true);
        } finally { if (mine === run) busy(false); }
    }

    // One product page's answer, reviewed in the panel before anything reaches the form: used by a pasted product link and by
    // Review & Edit in a site scan. answer: { url, host, title, name, brand, cosmeticType, ingredientsText, imageUrl, shades,
    // description, category, dropped }.
    async function fillFromPage(answer, mine, list) {
        const official = officialNote(answer.host, readForm().brand || answer.brand);
        const read = splitIngredientList(answer.ingredientsText || "");
        const c = {
            name: answer.name || "", brand: answer.brand || "", cosmeticType: answer.cosmeticType || "", barcode: "", fdaNumber: "",
            imageUrl: /^https:\/\//i.test(String(answer.imageUrl || "")) ? answer.imageUrl : "",
            ingredients: read.names, ingredientsText: answer.ingredientsText || "", score: 1, makeup: "makeup",
            description: answer.description || "", category: answer.category || "", dropped: answer.dropped || {}, url: answer.url,
            origins: [`the brand's page (${answer.host})`], sources: [`${(answer.title || answer.name || answer.host).slice(0, 100)} | ${answer.url}`],
            note: official.text, conflicts: [], fieldFrom: {}, shades: (answer.shades || []).map((s) => ({ ...s })),
            fromLink: true, host: answer.host, official: official.tone === "ok"
        };
        if (list) paint([c]);
        if (!sameAsOpen(c)) await reviewPage(c, mine);
    }

    // The shade colours the page does not print: first its swatch pictures, then shadeAutoFill.js (seller swatch or estimate).
    // Every colour that is not the page's own carries "from", so the panel shows it apart and does not tick it.
    async function colourShades(c, mine) {
        const pictured = c.shades.filter((s) => !s.hex && s.swatch);
        if (pictured.length) {
            status(`Reading the colours of ${pictured.length} swatch picture${pictured.length === 1 ? "" : "s"}...`);
            const colours = await swatchColours(pictured.map((s) => s.swatch), await token());
            pictured.forEach((s) => { if (colours[s.swatch]) { s.hex = colours[s.swatch]; s.fromPicture = true; } });
        }
        const plain = c.shades.filter((s) => !s.hex);
        if (!plain.length || mine !== run) return "";
        status(`Looking for the colour of ${plain.length} shade${plain.length === 1 ? "" : "s"}...`);
        try {
            const found = await autoShades({
                product: { name: c.name, brandName: c.brand, cosmeticType: c.cosmeticType },
                rows: c.shades.map((s) => ({ name: s.name, hex: s.hex })), addAll: false, signal: new AbortController().signal, getToken: token
            });
            found.fill.forEach((f) => { c.shades[f.at].hex = f.hex; c.shades[f.at].from = f.from; });
            return found.why;
        } catch (error) { console.warn("Shade colours could not be looked up:", error); return "The shade service did not answer."; }
    }

    async function reviewPage(c, mine) {
        busy(true);
        let why = "";
        try { why = await colourShades(c, mine); } finally { if (mine === run) busy(false); }
        if (mine !== run) return;
        const dropped = c.dropped || {};
        const review = buildReview({
            candidate: c, form: readForm(), origins: readOrigins(), identify, official: c.official,
            warnings: [c.note, why && `Shade colours: ${why}`, dropped.name && "The name was not taken: it is not printed on the page as read.",
                dropped.ingredients && "The ingredient list was not taken: it is not printed on the page as read. Paste it from the page.",
                dropped.shades && `${dropped.shades} shade name(s) were not taken: they are not printed on the page.`]
        });
        status("Check the values in the panel.");
        const ticked = await openReviewPanel({ title: `Review details from ${c.host}`, url: c.url, review });
        if (mine !== run) return;
        if (!ticked) { status("Nothing was changed."); return; }
        const picked = chosen(review, ticked);
        if (picked.plan.some((r) => r.apply)) apply(c, picked.plan);
        else status("");
        let after = c.note || "";
        if (picked.shades.length && addShades) {
            // one origin line per kind of colour, so the form says which are estimates
            const from = Array.from(new Set(picked.shades.map((s) => s.from).filter(Boolean)));
            addShades(picked.shades, c.host, from.join(" + "));
            const left = review.uncoloured.length;
            if (needColour && left) needColour(review.uncoloured);
            const pictured = c.shades.filter((s) => s.fromPicture).length;
            after = `${picked.shades.length} shade${picked.shades.length === 1 ? "" : "s"} added (Needs review)${pictured ? `, ${pictured} of them from the page's swatch pictures` : ""}.`
                + (left ? ` ${left} still need${left === 1 ? "s" : ""} a colour: pick ${left === 1 ? "it" : "each"} under Shades.` : "") + " " + after;
        }
        if (after) status(`${el("productQuickStatus").textContent} ${after}`.trim(), c.official && !review.uncoloured.length ? "ok" : "warn");
    }

    // ---- a whole brand website (30 Nov 2026, owner QA): siteScan.js lists its products ----
    const siteScan = mountSiteScan({
        host: el("productSiteScan"), token, brands, products,
        // Review & Edit: the form fills from that product's page as read (nothing is saved); the list stays for the next one
        review: async (it) => {
            const mine = ++run;
            await fillFromPage({ url: it.url, host: hostOf(it.url), title: it.name, name: it.name, brand: it.brand, cosmeticType: it.cosmeticType,
                ingredientsText: it.ingredientsText, imageUrl: it.imageUrl, shades: it.shades, description: it.description, category: it.category }, mine, false);
            const basics = el("productSecBasics");
            if (basics && mine === run) basics.scrollIntoView({ behavior: "smooth", block: "start" });
        },
        importRecords: (records, host) => (importScanned ? importScanned(records, host) : Promise.reject(new Error("import is not available here")))
    });

    async function find(text) {
        const typed = String(text || "").trim();
        if (/^https?:\/\//i.test(typed)) {
            // the brand's home page: straight to the site scan (any other link is read as one product first)
            let home = false;
            try { home = new URL(typed).pathname.replace(/\/$/, "") === ""; } catch (error) { home = false; }
            if (home) { run++; busy(false); paint([]); status(""); return siteScan.start(typed.replace(/^http:\/\//i, "https://")); }
            siteScan.reset();
            return findLink(typed);
        }
        siteScan.reset();
        const query = queryKind(text);
        if (query.kind === "empty") { status("Type a product name, a brand, a barcode or a link first.", "warn"); el("productQuickInput").focus(); return; }
        const mine = ++run;
        status(query.kind === "barcode" ? `Looking up barcode ${query.value}...` : `Looking for "${query.value}"...`);
        busy(true);
        try {
            const { candidates, note } = await lookupProduct(text, { getToken: token });
            if (mine !== run) return;
            if (candidates.length === 0) {
                // no match is not the end: the barcode is kept in the form
                if (query.kind === "barcode") {
                    const current = readForm();
                    if (!current.barcode) { fill({ barcode: query.value }, { partial: true }); noteOrigins([{ key: "barcode", apply: true, from: "Scanned or typed barcode" }], "barcode", 1); }
                    status(`Nothing is known about barcode ${query.value} yet (Open Beauty Facts and UPCitemdb were asked${note ? "; " + note : ""}). It is kept in the Barcode box. Try the brand and the product name.`, "warn");
                } else status(`No products found for "${query.value}". Check the spelling, try the brand and the product name, or paste the product's official page link.`, "warn");
                paint([]);
                return;
            }
            status(`${candidates.length === 1 ? "1 product" : candidates.length + " products"} found. Press Review & Edit on the right one: the form fills, nothing is saved yet.`);
            paint(candidates);
            // one strong answer: fill at once (the list stays for a change of mind)
            const first = candidates[0];
            const sure = (candidates.length === 1 && matchRoute(first.score) !== "weak") || (query.kind === "barcode" && barcodeKey(first.barcode) === query.key);
            if (sure && !sameAsOpen(first) && planFill(first, readForm()).every((r) => r.kind !== "conflict") && !(first.conflicts || []).length) useCandidate(first);
        } finally { if (mine === run) busy(false); }
    }

    // The comparison window: one row per field, what the form has, what the source says, and a tick for each value to take.
    function compare(c, rows) {
        return new Promise((resolve) => {
            const finish = (answer) => { frame.close(); resolve(answer); };
            const frame = dialogFrame(`Fill from ${c.origins.join(" + ")}?`, () => finish(null));
            frame.box.classList.add("wide", "qf-compare");
            const shownRows = rows.filter((r) => r.kind === "new" || r.kind === "conflict");
            const conflictsOf = (key) => ((c.conflicts || []).find((x) => x.key === key) || { values: [] }).values;
            frame.box.insertAdjacentHTML("beforeend", `
                <p class="modal-intro">Ticked values go into the form. A value the form already has is only replaced if you tick it. Nothing is saved until you press Save Product.</p>
                <table class="qf-table"><thead><tr><th scope="col">Take</th><th scope="col">Field</th><th scope="col">In the form now</th><th scope="col">From the source</th></tr></thead><tbody>
                ${shownRows.map((r, at) => `<tr class="${r.kind}">
                    <td><input type="checkbox" data-row="${at}" ${r.apply ? "checked" : ""} aria-label="Take the ${escapeHtml(r.label.toLowerCase())} from the source"></td>
                    <th scope="row">${escapeHtml(r.label)}${r.kind === "conflict" ? '<br><small class="qf-warn">differs</small>' : ""}</th>
                    <td>${r.current ? escapeHtml(r.current.slice(0, 220)) : '<span class="muted">empty</span>'}</td>
                    <td>${escapeHtml(r.proposed.slice(0, 220))}<br><small class="muted">from ${escapeHtml(r.from || "the source")}</small>
                        ${conflictsOf(r.key).length ? `<br><small class="qf-warn">Sources disagree: ${conflictsOf(r.key).map((v) => `${escapeHtml(v.from)} says "${escapeHtml(v.value.slice(0, 80))}"`).join("; ")}</small>` : ""}</td>
                </tr>`).join("")}
                </tbody></table>
                ${rows.some((r) => r.kind === "absent") ? `<p class="field-hint">Not given by this source (left as they are): ${escapeHtml(rows.filter((r) => r.kind === "absent").map((r) => r.label).join(", "))}.</p>` : ""}
                <div class="modal-actions"><button type="button" class="cancel-btn" data-act="cancel">Cancel</button><button type="button" class="save-btn" data-act="ok">Fill the ticked values</button></div>`);
            frame.box.querySelector('[data-act="cancel"]').addEventListener("click", () => finish(null));
            frame.box.querySelector('[data-act="ok"]').addEventListener("click", () => {
                frame.box.querySelectorAll("[data-row]").forEach((box) => { shownRows[Number(box.dataset.row)].apply = box.checked; });
                finish(rows);
            });
        });
    }

    const gapsOf = (form) => {
        const gaps = [];
        if (!form.ingredients.length) gaps.push("the ingredient list");
        if (!form.cosmeticType) gaps.push("the cosmetic type");
        if (!form.brand) gaps.push("the brand");
        if (!form.barcode) gaps.push("the barcode");
        if (!form.fdaNumber) gaps.push("the FDA registration number");
        return gaps;
    };

    async function useCandidate(c) {
        let rows = planFill(c, readForm());
        if (rows.some((r) => r.kind === "conflict" || r.sourcesDisagree)) {
            rows = await compare(c, rows);
            if (!rows) { status("Nothing was changed."); return; }
        }
        apply(c, rows);
    }

    // The ticked rows into the form, with where they came from.
    function apply(c, rows) {
        const values = chosenValues(rows, c);
        fill({ ...values, sources: c.sources }, { partial: true });
        noteOrigins(rows, rows.some((r) => r.key === "barcode" && r.apply) && c.score === 1 ? "barcode" : "lookup", c.score);
        if (values.ingredients) noteRaw(c.ingredientsText || c.ingredients.join(", "), c.fieldFrom && c.fieldFrom.ingredients ? c.fieldFrom.ingredients : c.origins[0]);
        const brand = brandFor(c.brand, brands());
        const gaps = gapsOf(readForm());
        const taken = rows.filter((r) => r.apply).map((r) => r.label.toLowerCase());
        status((taken.length ? `Filled ${taken.join(", ")} from ${c.origins.join(" + ")}. They are marked Detected: tick Checked beside each once it matches the pack.` : "Nothing new to fill.")
            + (brand || !values.brand ? "" : ` "${c.brand}" is a new brand: it is added when you save.`)
            + (gaps.length ? ` Still missing: ${gaps.join(", ")}.` : ""), gaps.length ? "warn" : "ok");
    }

    // ---- automatic fill: the empty fields of the product open in the form ----
    // Asks by barcode first (exact), then by brand and name. A candidate is used only when it is the same brand as the form and
    // its name match is not weak (matchRoute), so a different product's list never lands in the form. Values the form has are
    // never touched: only empty fields are filled, each marked Detected (Needs review on a "check" match), and the admin saves.
    async function autoFill() {
        const start = readForm();
        const empty = AUTO_KEYS.filter((k) => (Array.isArray(start[k]) ? !start[k].length : !start[k]));
        if (!empty.length || !(start.name || start.barcode)) return;
        const mine = ++run;
        busy(true);
        status(`Filling the missing details by itself (${gapsOf(start).join(", ") || empty.map((k) => fieldLabel(k).toLowerCase()).join(", ")}): asking the FDA Philippines list, Open Beauty Facts and UPCitemdb...`);
        const queries = [];
        if (start.barcode) queries.push(start.barcode);
        if (start.name) queries.push([start.brand, start.name].filter(Boolean).join(" "));
        const brandKey = compactName(start.brand);
        const filled = [], from = new Set();
        let seen = [];
        try {
            for (const text of queries) {
                const query = queryKind(text);
                const answer = await lookupProduct(text, { getToken: token }).catch(() => ({ candidates: [] }));
                if (mine !== run) return;
                const list = answer.candidates || [];
                seen = seen.concat(list);
                for (const c of list) {
                    const exactCode = query.kind === "barcode" && barcodeKey(c.barcode) === query.key;
                    const sameBrand = !brandKey || compactName(c.brand) === brandKey;
                    if (!sameBrand || (!exactCode && matchRoute(c.score) === "weak")) continue;
                    if (c.makeup === "skincare" || c.makeup === "out") continue;
                    const rows = planFill(c, readForm()).map((r) => ({ ...r, apply: r.kind === "new" && AUTO_KEYS.includes(r.key) && !r.sourcesDisagree }));
                    if (!rows.some((r) => r.apply)) continue;
                    const values = chosenValues(rows, c);
                    fill({ ...values, sources: c.sources }, { partial: true });
                    noteOrigins(rows, exactCode ? "barcode" : "lookup", exactCode ? 1 : c.score);
                    if (values.ingredients) noteRaw(c.ingredientsText || c.ingredients.join(", "), c.fieldFrom && c.fieldFrom.ingredients ? c.fieldFrom.ingredients : c.origins[0]);
                    rows.filter((r) => r.apply).forEach((r) => filled.push(r.label.toLowerCase()));
                    c.origins.forEach((o) => from.add(o));
                }
                if (!gapsOf(readForm()).length) break;
            }
            if (mine !== run) return;
            // the candidates stay listed below, so the admin can still pick another one by hand
            const unique = []; const keys = new Set();
            seen.forEach((c) => { const k = compactName(c.brand) + "|" + compactName(c.name) + "|" + barcodeKey(c.barcode || ""); if (!keys.has(k)) { keys.add(k); unique.push(c); } });
            paint(unique.slice(0, 6));
            const gaps = gapsOf(readForm());
            if (filled.length) status(`Filled by itself: ${filled.join(", ")} from ${Array.from(from).join(" + ")}. Marked Detected: check them against the pack, then save.${gaps.length ? ` No source had ${gaps.join(", ")}.` : ""}`, gaps.length ? "warn" : "ok");
            else status(`No source had the missing details (${gaps.join(", ")}) for this exact product.${unique.length ? " Similar products are listed below: fill from one only if it is the same product." : " Type another name or the barcode and press Find."}`, "warn");
        } finally { if (mine === run) busy(false); }
    }

    el("productQuickFind").addEventListener("click", () => find(el("productQuickInput").value));
    el("productQuickInput").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); find(el("productQuickInput").value); } });
    el("productQuickResults").addEventListener("click", (event) => {
        const fillButton = event.target.closest("[data-fill]"), openButton = event.target.closest("[data-open]");
        const hit = fillButton && shown[Number(fillButton.dataset.fill)];
        if (hit) (hit.fromLink ? reviewPage(hit, ++run) : useCandidate(hit)).then(() => { const basics = el("productSecBasics"); if (basics) basics.scrollIntoView({ behavior: "smooth", block: "start" }); });
        if (openButton) { const same = sameAsOpen(shown[Number(openButton.dataset.open)]); if (same) openExisting(same); }
    });

    return {
        reset: () => { run++; el("productQuickInput").value = ""; busy(false); status(""); paint([]); siteScan.reset(); },
        autoFill
    };
}
