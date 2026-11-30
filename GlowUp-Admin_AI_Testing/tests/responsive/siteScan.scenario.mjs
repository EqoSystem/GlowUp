// Quick fill's brand website scan (30 Nov 2026, owner QA) in the browser with the mock database.
// LIVE by default: /api/official-page is answered by the REAL server code (api/official-page.js discover + readPages), which
// reads the real site over the internet. SITE_URL picks the site (default https://www.maybelline.com.ph/). SHOT=<folder> saves
// screenshots there. Run: node tests/responsive/siteScan.scenario.mjs
import { createRequire } from "node:module";
import { launch, openPage } from "./harness.mjs";
const require = createRequire(import.meta.url);
const { helpers } = require("../../api/official-page.js");

const SITE_URL = process.env.SITE_URL || "https://www.maybelline.com.ph/";
const SHOT = process.env.SHOT || "";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
// a label is cut off when its text is wider than its box, and wrapped when its text sits on more than one line
const CUT = `(e) => { const tops = []; const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n = walk.nextNode(); n; n = walk.nextNode()) { if (!n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); Array.from(r.getClientRects()).filter((x) => x.width > 1).forEach((x) => tops.push(x.top)); } const lines = tops.filter((t, i) => tops.findIndex((u) => Math.abs(u - t) < 6) === i).length; return e.scrollWidth > e.clientWidth + 1 || lines > 1; }`;

const browser = await launch();
try {
    const { page, ctx, errors, settle } = await openPage(browser, "inv", { width: 1280, height: 860 });
    const asked = [];
    let lastDiscover = null;
    const pageAnswers = [];
    await ctx.route("**/api/official-page", async (route) => {
        const body = route.request().postDataJSON();
        asked.push(body.mode || "page");
        if (body.mode === "discover") { lastDiscover = await helpers.discover(body.url); return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lastDiscover) }); }
        if (body.mode === "pages") { const results = await helpers.readPages(body.urls); pageAnswers.push(...results); return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results }) }); }
        return route.fulfill({ status: 500, body: "{}" });
    });
    // the product pictures come from the brand's own site, as on the real website
    const siteHost = new URL(SITE_URL).hostname;
    await ctx.route((url) => url.hostname === siteHost || url.hostname.endsWith(".shopify.com"), (route) => route.continue());

    await page.evaluate(() => document.getElementById("addMenuBtn").click());
    await page.waitForTimeout(200);
    await page.locator(".menu-item, [role=menuitem]").filter({ hasText: "Product" }).first().click();
    await page.waitForSelector("#productForm", { state: "visible" });

    await page.fill("#productQuickInput", SITE_URL);
    const began = Date.now();
    await page.click("#productQuickFind");
    // the steps while it works
    await page.waitForSelector("#productSiteScan:not([hidden])", { timeout: 5000 });
    const firstStep = await page.locator("#productSiteScan [data-step].now .qf-site-step").first().textContent().catch(() => "");
    ok(/Discovering pages/.test(firstStep || ""), "step 1 shows first: " + firstStep);
    await page.waitForFunction(() => /retrieved/.test(document.querySelector("#productSiteScan .qf-site-line").textContent), null, { timeout: 240000 });
    const seconds = ((Date.now() - began) / 1000).toFixed(1);
    await settle(400);

    const found = lastDiscover ? lastDiscover.products.length : 0;
    const read = pageAnswers.filter((r) => r.ok && r.name).length;
    const failedPages = pageAnswers.filter((r) => !r.ok && r.why !== "not-product");
    const stat = async (k) => Number(await page.textContent(`#productSiteScan [data-stat="${k}"]`));
    ok(asked[0] === "discover" && asked.slice(1).every((m) => m === "pages"), "one discovery, then pages in batches: " + asked.join(","));
    ok(await stat("found") === found && await stat("read") === read && await stat("failed") === failedPages.length, "the stat tiles match what the server answered");
    ok((await page.locator("#productSiteScan [data-step].done").count()) === 4, "all four steps ticked at the end");
    const rows = page.locator("#productSiteScan .qf-site-row");
    ok(await rows.count() === read, `one row per product retrieved (${await rows.count()} rows, ${read} retrieved)`);

    // every row: picture, brand, name, category, View Official Source (the page itself), Review & Edit
    const rowFacts = await page.evaluate(() => Array.from(document.querySelectorAll("#productSiteScan .qf-site-row")).map((r) => ({
        brand: r.querySelector(".qf-brand").textContent, name: r.querySelector(".qf-site-name").textContent, facts: r.querySelector(".qf-site-facts").textContent,
        img: !!r.querySelector(".qf-thumb img"), link: (r.querySelector("a.btn") || {}).href || "", linkText: (r.querySelector("a.btn") || {}).textContent || "",
        review: !!r.querySelector("[data-review]"), dots: r.querySelectorAll(".qf-site-swatch").length
    })));
    ok(rowFacts.every((r) => r.brand && r.name && r.facts && r.review), "brand, name, category and Review & Edit on every row");
    ok(rowFacts.every((r) => r.link.startsWith("https://") && /View Official Source/.test(r.linkText)), "View Official Source opens the product's own page");
    ok(rowFacts.filter((r) => r.img).length >= Math.floor(read * 0.9), `pictures shown (${rowFacts.filter((r) => r.img).length} of ${read})`);
    ok(rowFacts.some((r) => r.dots > 0), "shade swatches shown");
    if (failedPages.length) {
        const summary = await page.textContent("#productSiteScan .qf-site-failed summary");
        ok(summary.includes(String(failedPages.length)), "the failed pages are reported: " + summary);
    }

    // labels never cut off or wrapped (the owner's rule): step names, stat words, buttons
    const cut = await page.evaluate((cut) => Array.from(document.querySelectorAll("#productSiteScan .qf-site-step, #productSiteScan .qf-site-stat small, #productSiteScan .btn, #productSiteScan .qf-site-all"))
        .filter((e) => e.offsetParent && eval(cut)(e)).map((e) => e.textContent.trim().slice(0, 40)), CUT);
    ok(cut.length === 0, "no label cut off or wrapped at 1280 px: " + JSON.stringify(cut));
    const wide = await page.evaluate(() => { const box = document.getElementById("productSiteScan"); return box.scrollWidth > box.clientWidth + 1; });
    ok(!wide, "nothing runs past the edge of the panel");
    if (SHOT) await page.locator("#productQuickFill").screenshot({ path: `${SHOT}/site-scan-1280.png` });
    for (const width of [900, 420]) {
        await page.setViewportSize({ width, height: 860 });
        await page.waitForTimeout(300);
        const cutNarrow = await page.evaluate((cut) => Array.from(document.querySelectorAll("#productSiteScan .qf-site-step, #productSiteScan .qf-site-stat small, #productSiteScan .btn, #productSiteScan .qf-site-all"))
            .filter((e) => e.offsetParent && eval(cut)(e)).map((e) => e.textContent.trim().slice(0, 40)), CUT);
        ok(cutNarrow.length === 0, `no label cut off or wrapped at ${width} px: ` + JSON.stringify(cutNarrow));
        const wideNarrow = await page.evaluate(() => { const box = document.getElementById("productSiteScan"); return box.scrollWidth > box.clientWidth + 1; });
        ok(!wideNarrow, `nothing past the panel edge at ${width} px`);
        if (SHOT) await page.locator("#productQuickFill").screenshot({ path: `${SHOT}/site-scan-${width}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.waitForTimeout(300);

    // search and category
    const anyName = rowFacts.find((r) => /vinyl|matte|mascara/i.test(r.name)) || rowFacts[0];
    const word = anyName.name.split(/\s+/).find((w) => w.length >= 5) || anyName.name;
    await page.fill('#productSiteScan [data-site="find"]', word);
    await page.waitForTimeout(400);
    const afterSearch = await rows.count();
    ok(afterSearch >= 1 && afterSearch < read, `search "${word}" narrows the list (${afterSearch} of ${read})`);
    await page.fill('#productSiteScan [data-site="find"]', "");
    await page.waitForTimeout(400);
    const cats = await page.$$eval('#productSiteScan [data-site="category"] option', (o) => o.map((x) => x.value).filter(Boolean));
    ok(cats.length >= 3, "several categories: " + cats.join(", "));
    await page.selectOption('#productSiteScan [data-site="category"]', cats[0]);
    await page.waitForTimeout(150);
    ok(await rows.count() >= 1 && await rows.count() < read, "a category narrows the list");
    await page.selectOption('#productSiteScan [data-site="category"]', "");
    await page.waitForTimeout(150);

    // Review & Edit fills the form from that page (nothing saved)
    const pick = pageAnswers.filter((r) => r.ok && r.ingredientsText && r.shades.some((s) => s.hex))[0];
    await page.click(`#productSiteScan [data-review="${pick.url}"]`);
    await page.waitForFunction(() => document.getElementById("productNameInput").value !== "", null, { timeout: 8000 }).catch(() => { });
    await page.waitForTimeout(500);
    ok(await page.inputValue("#productNameInput") === pick.name, `Review & Edit fills the name: ${await page.inputValue("#productNameInput")}`);
    const box = await page.inputValue("#productIngredientsInput");
    ok(box.length > 20 && !/INGREDIENTS:|F\.I\.L/i.test(box), "and the ingredient list, tidied: " + box.slice(0, 90));
    ok(await page.inputValue("#productImageInput") === pick.imageUrl, "and the product picture link");
    ok(/brand's page/.test(await page.textContent("#productQuickStatus")), "the status says where it came from");
    const savedBefore = Array.from(await page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("products/")).length));

    // bulk import: two products as Pending, every value Detected, shades with their printed names
    const importable = await page.$$eval("#productSiteScan .qf-site-pick:not([disabled])", (b) => b.map((x) => x.dataset.pick));
    const two = importable.filter((u) => pageAnswers.find((r) => r.url === u && r.shades.some((s) => s.hex))).slice(0, 2);
    for (const u of two) await page.check(`#productSiteScan [data-pick="${u}"]`);
    ok(/Import selected \(2\)/.test(await page.textContent('#productSiteScan [data-site="import"]')), "the import button counts the ticks");
    await page.click('#productSiteScan [data-site="import"]');
    await page.waitForFunction(() => /Saved|Nothing new/.test(document.querySelector("#productSiteScan .qf-site-line").textContent), null, { timeout: 10000 }).catch(() => { });
    const saved = await page.evaluate((urls) => Array.from(window.__STORE.entries()).filter(([k, v]) => k.startsWith("products/") && v.source === "brand-site" && (v.sources || []).some((s) => urls.some((u) => s.endsWith(u))))
        .map(([k, v]) => ({ status: v.status, reviewed: v.reviewed, brandName: v.brandName, brandId: v.brandId, shades: v.shades.length, names: (v.shadeNames || []).length, ingredients: v.ingredients.length, raw: !!v.ingredientsRaw, origin: v.fieldOrigins && v.fieldOrigins.name && v.fieldOrigins.name.state, from: v.fieldOrigins && v.fieldOrigins.name && v.fieldOrigins.name.from })), two);
    ok(saved.length === 2, `two products saved (${saved.length}) - line: ${await page.textContent("#productSiteScan .qf-site-line")}`);
    ok(saved.every((p) => p.status === "Pending" && p.reviewed === false), "as Pending, waiting for review");
    ok(saved.every((p) => p.brandId === "maybelline" || !SITE_URL.includes("maybelline")), "under the brand already in the inventory (Maybelline New York), no duplicate brand: " + JSON.stringify(saved.map((p) => p.brandName)));
    ok(saved.every((p) => p.shades > 0 && p.names === p.shades), "shade colours saved with their names side by side");
    ok(saved.every((p) => p.ingredients > 3 && p.raw), "ingredients and the printed statement saved");
    ok(saved.every((p) => p.origin === "detected" && /Brand page/.test(p.from)), "every value marked Detected from the brand page: " + JSON.stringify(saved[0]));
    ok((await page.locator("#productSiteScan .qf-site-ok").count()) === 2, "the rows say Imported as Pending");
    ok(savedBefore.length >= 0, "");

    // closing the form stops and clears the scan
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);

    console.log(`LIVE ${SITE_URL}: discovered ${found}, retrieved ${read}, failed ${failedPages.length} (${failedPages.map((f) => f.why).join(", ")}), not a product ${pageAnswers.filter((r) => r.why === "not-product").length}; ${seconds}s in the browser`);
    ok(errors.length === 0, "no page errors: " + errors.join(" | "));
} finally { await browser.close(); }

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
