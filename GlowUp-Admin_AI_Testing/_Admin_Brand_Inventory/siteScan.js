// Quick fill: scan a brand's WHOLE website (30 Nov 2026, owner QA). The admin pastes the brand's own site
// (https://www.maybelline.com.ph/), and its make-up products come back as a list: picture, brand, name, category,
// shades, ingredients, "View Source" and "Review & Edit", with tick boxes to import several at once.
//
// Steps shown while it works (all real, none is a timer):
//   1. Discovering product pages  - api/official-page.js reads robots.txt and the sitemap (or the shop pages)
//   2. Retrieving products        - the pages are asked for six at a time
//   3. Extracting product info    - each answer is turned into a product here (ingredient list split, kind of make-up)
//   4. Preparing results          - sorted by category, checked against the inventory
// A page that cannot be read is listed with the reason and the scan goes on. Nothing is saved until the admin presses
// Review & Edit (the form fills; Save Product saves) or Import selected (saved as Pending, every value Detected).
import { signInWords } from "../_Shared/signInWords.js";
import { escapeHtml } from "../_Shared/adminCommon.js";
import { productScope } from "../_Shared/adminCommon.js";
import { icon } from "../_Shared/adminShell.js";
import { brandFor, existingProduct } from "../_Shared/smartAdd.js";
import { makeupType } from "../_Shared/glowupRules.js";
import { splitIngredientList } from "../_Shared/ingredientPaste.js";

const el = (id) => document.getElementById(id);
// short enough never to be cut off; the line under the bar says each step in full ("Discovering product pages: ...")
const STEPS = ["Discovering pages", "Retrieving products", "Extracting details", "Preparing results"];
const SHORT = ["Discover", "Retrieve", "Extract", "Prepare"];          // a phone shows one word per step
const PER_CALL = 6;
const WHY = {
    dead: "not found (removed) or not answering", slow: "no answer in 8 seconds", blocked: "the site refused automatic reading",
    robots: "closed to robots by the site (robots.txt)", "not-product": "not a product page", private: "address not allowed",
    "bad-link": "not a page address", "not-https": "not https"
};
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** host: the element the scan paints into. review(item) fills the form; importRecords(records, host) saves and returns a summary.
 *  pick (3 Dec 2026, Add New Brand): the list only collects ticks for the window's own Save button. No Review & Edit, no
 *  Import selected; each row says "No list found" or lets the admin read its ingredient list, and a product already in the
 *  inventory or waiting in the Review queue is marked and cannot be ticked. chosen() gives the ticked products; show(list)
 *  lists products found by a brand name (no website scan); onDone(items, site) runs when a scan ends. Off by default, so
 *  the Add Product window works exactly as before. */
const WHY_ONE = {
    robots: "This website asks robots not to read that page (robots.txt), so it was not opened.",
    blocked: "The website refused automatic reading.",
    slow: "The page did not answer in time. Press Retry."
};

export function mountSiteScan({ host, token, brands, products, review, importRecords, pick = false, single = false, onDone = null }) {
    let run = 0, items = [], failures = [], site = null, selected = new Set(), lastUrl = "", stage = -1, scanning = false;
    const view = { text: "", category: "" };

    // the panel is built when a scan starts and removed on reset, so a form that never scans carries no hidden controls
    let typing = 0;
    const build = () => {
        if (host.firstElementChild) return;
        host.innerHTML = MARKUP;
        q('[data-site="find"]').addEventListener("input", (event) => {
            clearTimeout(typing);
            typing = setTimeout(() => { view.text = event.target.value.trim().toLowerCase(); paintTools(); paintList(); }, 150);
        });
    };
    const MARKUP = `
        <div class="qf-site-head">
            <ol class="qf-site-steps" aria-label="Scan progress">${STEPS.map((s, i) => `<li data-step="${i}"><span class="qf-site-dot" aria-hidden="true"></span><span class="qf-site-step">${escapeHtml(s)}</span><span class="qf-site-step qf-site-short">${SHORT[i]}</span></li>`).join("")}</ol>
            <button type="button" class="btn" data-site="stop">${icon("x")}Stop</button>
        </div>
        <div class="qf-site-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Scan progress"><span></span></div>
        <p class="field-hint qf-site-line" role="status" aria-live="polite"></p>
        <div class="qf-site-stats" hidden>
            <span class="qf-site-stat"><b data-stat="found">0</b><small>Found</small></span>
            <span class="qf-site-stat"><b data-stat="read">0</b><small>Retrieved</small></span>
            <span class="qf-site-stat"><b data-stat="failed">0</b><small>Failed</small></span>
        </div>
        <div class="qf-site-tools" hidden>
            <label class="qf-site-all"><input type="checkbox" data-site="all"> Select all</label>
            <label class="qf-search qf-site-find">${icon("search")}<input type="search" data-site="find" placeholder="Search these products" aria-label="Search the found products"></label>
            <select data-site="category" aria-label="Category"></select>
            <button type="button" class="btn primary" data-site="import" disabled>Import selected</button>
        </div>
        <div class="qf-site-list"></div>
        <details class="qf-site-failed" hidden><summary></summary><ul></ul></details>`;
    const q = (sel) => host.querySelector(sel);

    // ---------- painting ----------
    function steps(now, done = false) {
        stage = now;
        host.querySelectorAll("[data-step]").forEach((li) => {
            const i = Number(li.dataset.step);
            li.className = done || i < now ? "done" : i === now ? "now" : "";
            li.toggleAttribute("aria-current", !done && i === now);
        });
        q('[data-site="stop"]').hidden = done || now < 0;
    }
    function meter(part, text, tone) {
        const pct = Math.max(0, Math.min(100, Math.round(part * 100)));
        q(".qf-site-meter span").style.width = pct + "%";
        q(".qf-site-meter").setAttribute("aria-valuenow", String(pct));
        const line = q(".qf-site-line");
        line.textContent = text || "";
        line.className = "field-hint qf-site-line" + (tone ? " " + tone : "");
    }
    function stats() {
        q(".qf-site-stats").hidden = !site;
        q('[data-stat="found"]').textContent = site ? String(site.products.length) : "0";
        q('[data-stat="read"]').textContent = String(items.length);
        q('[data-stat="failed"]').textContent = String(failures.filter((f) => f.why !== "not-product").length);
    }
    const shown = () => items.filter((it) => (!view.category || it.category === view.category)
        && (!view.text || (it.name + " " + it.category + " " + it.shades.map((s) => s.name).join(" ")).toLowerCase().includes(view.text)));
    const canImport = (it) => !it.existing && !it.out && !it.imported;

    function paintTools() {
        const tools = q(".qf-site-tools");
        tools.hidden = items.length === 0;
        const select = q('[data-site="category"]'), wanted = view.category;
        const cats = Array.from(new Set(items.map((it) => it.category))).sort((a, b) => a.localeCompare(b));
        select.innerHTML = `<option value="">All categories (${items.length})</option>` + cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${items.filter((it) => it.category === c).length})</option>`).join("");
        select.value = cats.includes(wanted) ? wanted : "";
        const pickable = shown().filter(canImport);
        const all = q('[data-site="all"]');
        all.checked = pickable.length > 0 && pickable.every((it) => selected.has(it.url));
        all.indeterminate = !all.checked && pickable.some((it) => selected.has(it.url));
        all.disabled = pickable.length === 0;
        const button = q('[data-site="import"]');
        button.hidden = pick;
        button.disabled = selected.size === 0;
        button.textContent = selected.size ? `Import selected (${selected.size})` : "Import selected";
    }

    function dots(shades) {
        const first = shades.slice(0, 8).map((s) => `<i class="qf-site-swatch${s.hex ? "" : " none"}"${s.hex ? ` style="background:${escapeHtml(s.hex)}"` : ""} title="${escapeHtml(s.name)}"></i>`).join("");
        return first + (shades.length > 8 ? `<small>+${shades.length - 8}</small>` : "");
    }
    function paintList() {
        const list = shown();
        const box = q(".qf-site-list");
        if (!items.length) { box.innerHTML = ""; return; }
        if (!list.length) { box.innerHTML = `<p class="field-hint qf-site-empty">No found product matches this search.</p>`; return; }
        box.innerHTML = list.map((it) => {
            const picture = /^https:\/\//i.test(it.imageUrl) ? it.imageUrl : "";
            const facts = [it.category, it.shades.length ? many(it.shades.length, "shade", "shades") : "no shades listed", it.ingredients.length ? many(it.ingredients.length, "ingredient", "ingredients") : pick ? "No list found" : "no ingredient list on the page"];
            if (pick) facts.splice(1, 1);                                  // the brand window shows type and ingredients only
            const note = pick && it.existing ? `<small class="qf-warn">${it.existing.needsReview ? "Already pending" : "Already in inventory"}: "${escapeHtml(it.existing.name)}"</small>`
                : pick && it.out ? `<small class="qf-warn">Not make-up: GlowUp cannot list it</small>`
                : pick ? ""
                : it.imported ? `<small class="qf-site-ok">Imported as Pending</small>`
                : it.existing ? `<small class="qf-warn">Already in the inventory as "${escapeHtml(it.existing.name)}"</small>`
                : it.out ? `<small class="qf-warn">Not make-up: GlowUp cannot list it</small>`
                : !it.brandKnown ? `<small class="qf-site-new">New brand "${escapeHtml(it.brand)}": added as Pending on import</small>` : "";
            return `<div class="qf-hit qf-site-row${it.out || it.existing ? " qf-out" : ""}" data-url="${escapeHtml(it.url)}">
                <input type="checkbox" class="qf-site-pick" data-pick="${escapeHtml(it.url)}" aria-label="Select ${escapeHtml(it.name)}"${selected.has(it.url) ? " checked" : ""}${canImport(it) ? "" : " disabled"}>
                <span class="qf-thumb">${icon("lipstick")}${picture ? `<img src="${escapeHtml(picture)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}</span>
                <div class="qf-hit-text"><small class="qf-brand">${escapeHtml(it.brand || "Brand not known")}</small>
                    <strong class="qf-site-name">${escapeHtml(it.name)}</strong>
                    <small class="qf-site-facts">${escapeHtml(facts.join(" · "))}</small>
                    ${it.shades.length ? `<span class="qf-site-dots">${dots(it.shades)}</span>` : ""}
                    ${note}${pick ? pickList(it) : ""}</div>
                ${pick ? pickActions(it) : `<div class="qf-hit-actions">
                    <a class="btn" href="${escapeHtml(it.url)}" target="_blank" rel="noopener noreferrer">${icon("eye")}View Official Source</a>
                    <button type="button" class="btn primary" data-review="${escapeHtml(it.url)}"${it.out ? " disabled" : ""}>${icon("edit")}Review &amp; Edit</button>
                </div>`}
            </div>`;
        }).join("");
    }
    // pick mode: the source link, and the ingredient list to read before ticking (never made up: "No list found" otherwise)
    function pickActions(it) {
        const link = /^https:\/\//i.test(it.link || "") ? `<a class="btn" href="${escapeHtml(it.link)}" target="_blank" rel="noopener noreferrer">${icon("eye")}View Source</a>` : "";
        return `<div class="qf-hit-actions">${link}</div>`;
    }
    const pickList = (it) => (it.ingredients.length
        ? `<details class="qf-site-ings"><summary>See the list</summary><p>${escapeHtml(it.ingredients.join(", "))}</p></details>` : "");
    function paintFailures() {
        const box = q(".qf-site-failed");
        const real = failures.filter((f) => f.why !== "not-product"), skipped = failures.length - real.length;
        box.hidden = failures.length === 0;
        if (box.hidden) return;
        box.querySelector("summary").textContent = `${real.length ? many(real.length, "page could not be read", "pages could not be read") : "Every page was read"}${skipped ? ` · ${many(skipped, "page was", "pages were")} not a product` : ""}`;
        box.querySelector("ul").innerHTML = failures.map((f) => `<li><span>${escapeHtml(WHY[f.why] || "could not be read")}</span> <a href="${escapeHtml(f.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.url.replace(/^https:\/\/(www\.)?/i, ""))}</a></li>`).join("");
    }
    const paintAll = () => { stats(); paintTools(); paintList(); paintFailures(); };

    // ---------- talking to the server ----------
    async function post(body) {
        for (let tries = 0; ; tries++) {
            let response;
            try {
                response = await fetch("/api/official-page", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await token() }, body: JSON.stringify(body) });
            } catch (error) { return { status: 0, data: {} }; }
            // too many pages a minute: wait and ask again (at most three times), so a big site still finishes
            if (response.status === 429 && tries < 3) { await pause(20000); continue; }
            return { status: response.status, data: await response.json().catch(() => ({})) };
        }
    }
    const failText = (status, data) => (status === 0 ? "No connection." : status === 401 ? signInWords(data && data.reason) : status === 429 ? "Too many scans this minute: wait a minute." : status === 503 ? "Reading pages is not set up on this website yet." : "The server did not answer this time.");

    // what the rules read, made into a product the list can show (nothing is added that the page did not print)
    function toItem(r) {
        const known = brandFor(r.brand, brands()) || (site && site.brandGuess ? brandFor(site.brandGuess, brands()) : null);
        const brand = known ? known.name : r.brand;
        const cosmeticType = makeupType(r.category, r.name) || makeupType(r.path || "", r.name) || "";
        const ingredients = splitIngredientList(r.ingredientsText || "").names;
        const kind = productScope(cosmeticType || r.category, r.name);
        const existing = existingProduct({ name: r.name, brand, barcode: "" }, products(), brands());
        return { url: r.url, link: r.url, description: r.description || "", name: r.name, brand, brandKnown: !!known, category: r.category || "Other", path: r.path || "", cosmeticType, imageUrl: r.imageUrl || "",
            description: r.description || "", ingredientsText: r.ingredientsText || "", ingredients, shades: r.shades || [],
            out: kind === "out" || kind === "skincare", existing: existing || null, imported: false };
    }

    // a product found by the brand look-up (FDA Philippines list, Open Beauty Facts) as a row of the same list
    function fromCandidate(c, at) {
        const link = (c.sources || []).map((s) => String(s).slice(String(s).lastIndexOf("|") + 1).trim()).find((u) => /^https:\/\//i.test(u)) || "";
        const known = brandFor(c.brand, brands());
        const brand = known ? known.name : c.brand;
        const existing = existingProduct({ name: c.name, brand, barcode: c.barcode || "" }, products(), brands());
        const kind = productScope(c.cosmeticType, c.name);
        return { url: `found:${at}`, link, name: c.name, brand, brandKnown: !!known, category: c.cosmeticType || "Other", path: "", cosmeticType: c.cosmeticType || "",
            imageUrl: c.imageUrl || "", description: c.note || "", ingredientsText: c.ingredientsText || "", ingredients: Array.isArray(c.ingredients) ? c.ingredients.slice() : [],
            shades: [], out: kind === "out" || kind === "skincare", existing: existing || null, imported: false, candidate: c };
    }

    async function start(url) {
        const mine = ++run;
        build();
        q(".qf-site-steps").hidden = false;
        scanning = true;
        lastUrl = url;
        items = []; failures = []; site = null; selected = new Set(); view.text = ""; view.category = "";
        q('[data-site="find"]').value = "";
        host.hidden = false;
        steps(0);
        meter(0.02, "Discovering product pages: reading the site's robots.txt, sitemap and shop pages...");
        paintAll();

        // single (Search and import): one product's own page gives that product alone; any other page is scanned as a site
        if (single && new URL(url).pathname !== "/") {
            meter(0.3, "Reading that page...");
            const one = await post({ mode: "pages", urls: [url] });
            if (mine !== run) return;
            if (one.status !== 200) { stop(`${failText(one.status, one.data)} Nothing was read.`, true); return; }
            const r = (one.data.results || [])[0];
            if (r && r.ok && r.name) {
                const host = new URL(url).hostname.replace(/^www\./, "");
                site = { host, products: [url], brandGuess: host.split(".")[0] };
                items = [toItem(r)];
                scanning = false; paintAll();
                if (onDone) onDone(items, site);
                return;
            }
            if (r && r.why !== "not-product") { stop(WHY_ONE[r.why] || "That page could not be read. Check the link.", true); return; }
            meter(0.02, "Discovering product pages: reading the site's robots.txt, sitemap and shop pages...");
        }

        const found = await post({ mode: "discover", url });
        if (mine !== run) return;
        if (found.status !== 200) { stop(`${failText(found.status, found.data)} Nothing was scanned.`, true); return; }
        if (!found.data.ok) { stop(found.data.message || "The site could not be scanned.", true); return; }
        const done = () => { scanning = false; if (onDone) onDone(items, site); };
        site = found.data;
        site.brandGuess = (site.host || "").split(".")[0];
        if (!site.products.length) {
            stop(`No product pages were found on ${site.host} (${site.sitemaps ? "its sitemap" : "no sitemap"}${site.listingPages ? ` and ${many(site.listingPages, "shop page", "shop pages")}` : ""} checked${site.robotsBlocked ? `; ${site.robotsBlocked} closed by robots.txt` : ""}). ${pick ? "Type the brand name instead, or fill the boxes by hand." : "Paste one product's own page instead."}`, true);
            done();
            return;
        }
        stats();

        const total = site.products.length;
        for (let i = 0; i < total; i += PER_CALL) {
            if (mine !== run) return;
            const batch = site.products.slice(i, i + PER_CALL);
            steps(1);
            meter(0.05 + 0.9 * (i / total), `Retrieving products: ${Math.min(i + batch.length, total)} of ${total} from ${site.host}...`);
            const answer = await post({ mode: "pages", urls: batch });
            if (mine !== run) return;
            steps(2);
            meter(0.05 + 0.9 * ((i + batch.length) / total), `Extracting product information from ${many(batch.length, "page", "pages")}...`);
            const results = answer.status === 200 && Array.isArray(answer.data.results) ? answer.data.results : batch.map((u) => ({ ok: false, url: u, why: answer.status === 429 ? "slow" : "dead" }));
            results.forEach((r) => { if (r.ok && r.name) items.push(toItem(r)); else failures.push({ url: r.url, why: r.ok ? "not-product" : r.why }); });
            paintAll();
        }
        if (mine !== run) return;
        steps(3);
        meter(0.97, "Preparing results for review: sorting by category and checking the inventory...");
        items.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
        paintAll();
        steps(3, true);
        const real = failures.filter((f) => f.why !== "not-product").length;
        meter(1, `${many(total, "product page", "product pages")} found on ${site.host}: ${items.length} retrieved, ${real} failed`
            + `${site.robotsBlocked ? `, ${site.robotsBlocked} skipped (robots.txt)` : ""}. ${pick ? "Tick the products to import, then press Save Brand: they are saved as Pending." : "Tick products to import them as Pending, or press Review & Edit on one."}`, real ? "warn" : "ok");
        done();
    }

    // a stopped or failed scan keeps what it already found; Retry starts again
    function stop(text, failed = false) {
        run++;
        scanning = false;
        // the steps that really finished stay ticked; the one it stopped in is marked stopped
        const at = stage < 0 ? 0 : stage;
        host.querySelectorAll("[data-step]").forEach((li) => { const i = Number(li.dataset.step); li.className = i < at ? "done" : i === at ? "stopped" : ""; li.removeAttribute("aria-current"); });
        q('[data-site="stop"]').hidden = true;
        meter(failed ? 0 : (items.length + failures.length) / Math.max(1, site ? site.products.length : 1), "");
        const line = q(".qf-site-line");
        line.textContent = text;
        line.className = "field-hint qf-site-line warn";
        if (lastUrl) {
            const retry = document.createElement("button");
            retry.type = "button"; retry.className = "btn qf-site-retry"; retry.textContent = "Retry";
            retry.addEventListener("click", () => start(lastUrl));
            line.append(" ", retry);
        }
        paintAll();
    }

    // ---------- the admin's actions ----------
    host.addEventListener("click", async (event) => {
        const stopButton = event.target.closest('[data-site="stop"]');
        if (stopButton) { stop(`Stopped. ${many(items.length, "product was", "products were")} retrieved before you stopped.`); return; }
        const reviewButton = event.target.closest("[data-review]");
        if (reviewButton) { const it = items.find((x) => x.url === reviewButton.dataset.review); if (it) review(it); return; }
        if (event.target.closest('[data-site="import"]')) {
            const chosen = items.filter((it) => selected.has(it.url) && canImport(it));
            if (!chosen.length) return;
            const button = q('[data-site="import"]');
            button.disabled = true; button.textContent = `Importing ${chosen.length}...`;
            try {
                const summary = await importRecords(chosen.map(recordOf), site ? site.host : "");
                chosen.forEach((it) => { it.imported = true; selected.delete(it.url); });
                meter(1, summary || "Imported.", "ok");
            } catch (error) {
                meter(1, "The import did not work: " + (error && error.message ? error.message : "try again") + ". Nothing was half saved: each group is saved at once or not at all.", "warn");
            }
            paintAll();
        }
    });
    host.addEventListener("change", (event) => {
        const pick = event.target.closest("[data-pick]");
        if (pick) { if (pick.checked) selected.add(pick.dataset.pick); else selected.delete(pick.dataset.pick); paintTools(); return; }
        if (event.target.matches('[data-site="all"]')) {
            shown().filter(canImport).forEach((it) => { if (event.target.checked) selected.add(it.url); else selected.delete(it.url); });
            paintTools(); paintList(); return;
        }
        if (event.target.matches('[data-site="category"]')) { view.category = event.target.value; paintTools(); paintList(); }
    });
    // one found product as an import record (adminBrandInventory.js saveImportedProducts reads these keys)
    function recordOf(it) {
        return {
            brandName: it.brand, productName: it.name, cosmeticType: it.cosmeticType, description: it.description,
            ingredients: it.ingredients, ingredientsRaw: it.ingredientsText,
            shadeList: it.shades.filter((s) => s.hex).map((s) => ({ hex: s.hex, name: s.name, code: s.code })),
            imageUrl: it.imageUrl, sources: [`${it.name.slice(0, 80)} (${site ? site.host : "brand website"}) | ${it.url}`],
            pageFrom: site ? site.host : "", source: "brand-site"
        };
    }

    // pick mode: one product found by the brand look-up as an import candidate (the batch import's own shape)
    function candidateOf(it) {
        if (it.candidate) return { ...it.candidate, brand: it.brand };
        const r = recordOf(it);
        return { name: it.name, brand: it.brand, cosmeticType: it.cosmeticType, ingredients: it.ingredients.slice(), ingredientsText: it.ingredientsText, barcode: "", fdaNumber: "",
            imageUrl: it.imageUrl, sources: r.sources, note: it.description, origin: "brand-site", originLabel: `Brand website: ${site ? site.host : ""}`.trim() };
    }

    return {
        start,
        // a brand name's products from the look-up sources, shown in the same list (no scan steps)
        show(candidates, text, tone) {
            run++; scanning = false; build();
            items = candidates.map(fromCandidate); failures = []; site = null; selected = new Set(); lastUrl = ""; view.text = ""; view.category = "";
            q('[data-site="find"]').value = "";
            q(".qf-site-steps").hidden = true; q('[data-site="stop"]').hidden = true;
            host.hidden = false;
            items.sort((a, b) => Number(!!a.existing || a.out) - Number(!!b.existing || b.out) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
            meter(1, text, tone);
            paintAll();
        },
        chosen: () => items.filter((it) => selected.has(it.url) && canImport(it)).map(candidateOf),
        refresh: () => { if (host.firstElementChild) paintAll(); },
        found: () => items.slice(),
        candidates: () => items.filter((it) => !it.out).map(candidateOf),   // Search and import: the scan's products in its own results
        running: () => scanning,
        reset: () => { run++; scanning = false; clearTimeout(typing); items = []; failures = []; site = null; selected = new Set(); lastUrl = ""; stage = -1; view.text = ""; view.category = ""; host.hidden = true; host.innerHTML = ""; }
    };
}
