// Add New Brand: "Find and import brand details" (owner QA, 3 Dec 2026). Nothing here is a new importer: it joins pieces
// the Add Product window already uses.
//   - A brand name: the brand look-up (quickFill.lookupBrand: the FDA Philippines list and Open Beauty Facts, local copy and
//     live search) lists the products those sources hold for that brand.
//   - The brand's website (https://...): the brand website scan (siteScan.js, api/official-page.js: robots.txt, sitemap,
//     shop pages; rules only, no AI) lists the products its pages print.
// Both show in the site scan's list in "pick" mode: picture, name, type, ingredient count or "No list found", the source
// link, the ingredient list to read, a tick box; products already in the inventory or the Review queue cannot be ticked.
// The brand boxes are filled for the admin to check (name, market when a source says it, website); the ownership box is
// never ticked here. Nothing is saved until Save Brand: the window then saves the brand once and hands the ticked
// products to the page's batch import (progress, Cancel, Pending in the Review queue).
import { brandFor } from "../_Shared/smartAdd.js";
import { compactName } from "../_Shared/glowupRules.js";
import { mountSiteScan } from "./siteScan.js";

const el = (id) => document.getElementById(id);
const isLink = (text) => /^https?:\/\//i.test(String(text || "").trim());
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const HINT = "Search by brand name, or paste the brand's official website to retrieve its products.";

// the name most of the found products give their brand (the admin's own spelling when none do)
function commonBrand(list, typed) {
    const count = new Map();
    list.forEach((x) => { const b = String(x.brand || "").trim(); if (b) count.set(b, (count.get(b) || 0) + 1); });
    const exact = Array.from(count.keys()).filter((b) => compactName(b) === compactName(typed));
    const pool = exact.length ? exact : Array.from(count.keys());
    return pool.sort((a, b) => count.get(b) - count.get(a))[0] || "";
}

/** onFound({ name, website, market, why }) fills the brand boxes. Returns { reset, chosen, running }. */
export function mountBrandFind({ token, brands, products, lookupBrand, onFound }) {
    const input = el("brandFindInput"), button = el("brandFindBtn"), line = el("brandFindStatus");
    let run = 0;
    const say = (text, tone) => { line.textContent = text || ""; line.className = "field-hint qf-status" + (tone ? " " + tone : ""); };

    const scan = mountSiteScan({
        host: el("brandFindList"), token, brands, products, pick: true,
        review: () => {}, importRecords: () => Promise.reject(new Error("Products are imported with Save Brand.")),
        // a website scan ended: the brand name its product pages print (or the brand already listed for that site)
        onDone: (items, site) => {
            const known = site && site.brandGuess ? brandFor(site.brandGuess, brands()) : null;
            const name = known ? known.name : commonBrand(items, site ? site.brandGuess : "");
            if (name) onFound({ name, why: "website" });
            else say("The website's pages do not print a brand name: type it in Brand Name.", "warn");
        }
    });

    async function find() {
        const text = input.value.replace(/\s+/g, " ").trim();
        if (!text) { say("Type a brand name or paste the brand's website first.", "warn"); input.focus(); return; }
        const mine = ++run;
        if (isLink(text)) {
            let url = null;
            try { url = new URL(text); } catch (error) { url = null; }
            if (!url || url.protocol !== "https:") { say("Paste the brand's website as an https:// address.", "warn"); input.focus(); return; }
            say("");
            // the website box gets the site's address now (its ownership box stays unticked); the name comes when the scan ends
            onFound({ website: `${url.origin}/`, why: "website" });
            scan.start(url.href);
            return;
        }
        button.disabled = true;
        say(`Looking for "${text}" in the FDA Philippines list and Open Beauty Facts...`);
        try {
            const answer = await lookupBrand(text).catch(() => ({ candidates: [] }));
            if (mine !== run) return;
            const found = (answer && answer.candidates) || [];
            const known = brandFor(text, brands());
            const name = known ? known.name : commonBrand(found, text) || text;
            // a market only when a source says it: the FDA Philippines list holds products notified for sale in the Philippines
            const market = found.some((c) => c.origin === "fda") ? "Philippines" : "";
            onFound({ name, market, why: "name" });
            const withList = found.filter((c) => (c.ingredients || []).length).length;
            say("");
            scan.show(found, found.length
                ? `${many(found.length, "product", "products")} of "${name}" found (FDA Philippines list, Open Beauty Facts), ${withList} with an ingredient list.`
                    + `${market ? " Market: Philippines (on the FDA Philippines list)." : ""} Tick the products to import, then press Save Brand.`
                : `No products of "${text}" were found in the FDA Philippines list or Open Beauty Facts. Paste the brand's website, or fill the boxes and save the brand by hand.`,
            found.length ? "ok" : "warn");
        } finally { if (mine === run) button.disabled = false; }
    }

    button.addEventListener("click", find);
    // Enter finds (it must not press the form's Save Brand)
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); find(); } });

    return {
        reset() { run++; input.value = ""; button.disabled = false; say(HINT); scan.reset(); },
        // the form was reset around the list (an existing brand was opened): the ticks are painted again from what is chosen
        refresh(text) { input.value = text || ""; scan.refresh(); },
        typed: () => input.value,
        chosen: () => scan.chosen(),
        running: () => scan.running()
    };
}
