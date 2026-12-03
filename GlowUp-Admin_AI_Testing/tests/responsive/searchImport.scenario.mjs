// Search and import (3 December 2026): both pages, local search, Brand / Product, View, batch, rate limit, no overlap.
// `node searchImport.scenario.mjs` (SHOTS=<folder> also saves a picture of each panel).
import { launch, openPage } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

// visible controls of the panel that lie on top of each other
const overlaps = (page, panel) => page.evaluate((id) => {
    const list = [...document.querySelectorAll(`${id} :is(input, button, a, .chip, p, h3, strong, dt, dd, img)`)]
        .filter((n) => n.offsetParent && !n.closest(".si-scroll thead"))
        .map((n) => {
            // only what can be seen: rows scrolled out of the results box are cut off by it
            const r = n.getBoundingClientRect(), box = n.closest(".si-scroll"), c = box ? box.getBoundingClientRect() : r;
            const left = Math.max(r.left, c.left), right = Math.min(r.right, c.right), top = Math.max(r.top, c.top), bottom = Math.min(r.bottom, c.bottom);
            return { n, r: { left, right, top, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) } };
        }).filter((x) => x.r.width && x.r.height);
    const bad = [];
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
        if (a.n.contains(b.n) || b.n.contains(a.n)) return;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 1 && h > 1) bad.push(`${a.n.tagName}.${a.n.className}~${b.n.tagName}.${b.n.className}`);
    }));
    return bad.slice(0, 5);
}, panel);
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const fits = (page, panel) => page.evaluate((id) => [...document.querySelectorAll(`${id} .si-scroll`)].every((b) => b.scrollWidth <= b.clientWidth + 1), panel);
const shot = async (page, panel, name) => { if (process.env.SHOTS) await page.locator(panel).screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

const browser = await launch();
try {
    for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
        const w = `${width}px`;
        const { page, errors, settle } = await openPage(browser, "inv", { width, height });
        await settle(2000);
        const outside = [];
        page.on("request", (r) => { if (!r.url().startsWith("http://glowup.test/")) outside.push(r.url()); });
        ok(await page.isVisible("#siQuery") && await page.locator("[data-si-mode]").count() === 3, `${w}: the panel has the box and All / Brand / Product`);
        await page.fill("#siQuery", "absidy");
        await page.click("#siRun");
        await page.waitForSelector("#siBody tr.si-brand", { timeout: 8000 });
        ok(await page.locator("#siBody tr.si-product").count() > 0, `${w}: All shows brands and products`);
        ok(outside.length === 0, `${w}: a local search asks nothing outside (${outside.slice(0, 2).join(" ")})`);

        await page.click('[data-si-mode="brand"]'); await page.waitForTimeout(300);
        ok(await page.locator("#siBody tr.si-brand").count() > 0 && await page.locator("#siBody tr.si-product").count() === 0, `${w}: Brand shows only brands`);
        await page.click("#siBody [data-si-brand-view]");
        ok(await page.locator("#siBody tr.si-in-brand").count() > 0, `${w}: View on a brand lists its products`);
        await page.click("#siBody tr.si-in-brand [data-si-view]");
        ok(/Ingredients \(\d+\)/.test(await page.textContent("#siBody .si-detail")), `${w}: View on its product shows the content`);
        await page.check("#siBody [data-si-brand-pick]");
        const whole = await page.textContent("#siBatchWords");
        ok(/Batch: \d+ product/.test(whole), `${w}: ticking the brand fills the batch (${whole})`);
        ok((await overlaps(page, "#siPanel")).length === 0, `${w}: nothing overlaps, brand view (${await overlaps(page, "#siPanel")})`);
        ok(await noSideways(page), `${w}: no sideways scroll`);
        ok(await fits(page, "#siPanel"), `${w}: the results fit their box`);
        await shot(page, "#siPanel", `inv-brand-${width}`);

        await page.click('[data-si-mode="product"]');
        await page.fill("#siQuery", "lip");
        await page.click("#siRun"); await page.waitForTimeout(500);
        ok(await page.locator("#siBody tr.si-brand").count() === 0 && await page.locator("#siBody tr.si-product").count() > 0, `${w}: Product shows only products`);
        ok(/Batch: \d+/.test(await page.textContent("#siBatchWords")), `${w}: the batch is kept across searches`);
        await page.click("#siBody [data-si-view]");
        ok((await overlaps(page, "#siPanel")).length === 0, `${w}: nothing overlaps, product view (${await overlaps(page, "#siPanel")})`);
        await shot(page, "#siPanel", `inv-product-${width}`);

        await page.click("#siOnline"); await page.waitForTimeout(800);
        ok(/did not work/.test(await page.textContent("#siNote")) && await page.locator("#siBody tr.si-product").count() > 0, `${w}: a failed online search keeps the results`);
        for (let i = 0; i < 25; i++) await page.press("#siQuery", "Enter");
        await page.waitForTimeout(500);
        ok(/Too many searches\. Wait \d+ second/.test(await page.textContent("#siNote")), `${w}: the rate limit says how long to wait`);
        // a pasted website (its reader answered here, no internet)
        const asked = [];
        await page.route("**/api/official-page", (route) => {
            const body = route.request().postDataJSON(), u = "https://www.testbrandco.com/products/velvet-lip";
            asked.push(body.mode);
            if (body.mode === "discover") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, host: "www.testbrandco.com", products: [u], sitemaps: 1, listingPages: 0, robotsBlocked: 0 }) });
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [{ ok: true, url: u, name: "Velvet Lip Cream", brand: "TestBrandCo", category: "Lipstick", ingredientsText: "Mica, Cera Alba", imageUrl: "", shades: [] }] }) });
        });
        await page.waitForTimeout(10500);                 // the search limit used up above frees itself
        await page.click('[data-si-mode="all"]'); await page.waitForTimeout(300);
        await page.fill("#siQuery", "https://www.testbrandco.com/");
        await page.click("#siRun");
        await page.waitForSelector('#siBody tr:has-text("Velvet Lip Cream")', { timeout: 10000 });
        ok(await page.isHidden("#siSite") && !(await page.isDisabled("#siRun")), `${w}: a website's products land in the results and the box is free again`);
        await page.locator('#siBody tr:has-text("Velvet Lip Cream") [data-si-pick]').check();
        ok(/Batch: \d+ product/.test(await page.textContent("#siBatchWords")), `${w}: a website product can be ticked`);
        asked.length = 0;
        await page.fill("#siQuery", "https://www.testbrandco.com/products/velvet-lip?variant=110"); await page.click("#siRun");
        await page.waitForSelector('#siResultsTitle:has-text("read from the website")', { timeout: 10000 });
        ok(asked.join() === "pages" && await page.locator("#siBody tr.si-product").count() === 1, `${w}: one product's page reads that product only (${asked})`);
        await page.click('[data-si-mode="product"]'); await page.waitForTimeout(700);
        ok(await page.evaluate(() => { const n = document.querySelector('[data-si-mode="product"]'), s = getComputedStyle(n); return s.borderTopWidth === "0px" && s.boxShadow === "none" && getComputedStyle(n.parentElement).borderTopWidth === "0px"; }), `${w}: the chosen mode has no outline of its own`);
        await shot(page, "#siPanel .si-row", `modes-${width}`);
        await page.fill("#siQuery", "4800000000000"); await page.click("#siRun"); await page.waitForTimeout(200);
        ok(/Barcodes are not searched here/.test(await page.textContent("#siNote")), `${w}: a barcode is turned away`);
        // Stop takes the scan block away (nothing read yet, and with products already read)
        await page.unroute("**/api/official-page");
        let answered = 0;
        await page.route("**/api/official-page", (route) => {
            const body = route.request().postDataJSON(), urls = Array.from({ length: 12 }, (_, i) => `https://www.testbrandco.com/products/p${i}`);
            if (body.mode === "discover") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, host: "www.testbrandco.com", products: urls, sitemaps: 1, listingPages: 0, robotsBlocked: 0 }) });
            if (answered-- > 0) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: body.urls.map((u, i) => ({ ok: true, url: u, name: `Stop Test ${i}`, brand: "TestBrandCo", category: "Lipstick", ingredientsText: "Mica", imageUrl: "", shades: [] })) }) });
            // otherwise never answered: the scan waits until Stop
        });
        await page.click('[data-si-mode="all"]');
        for (const read of [0, 1]) {
            answered = read;
            await page.fill("#siQuery", "https://www.testbrandco.com/"); await page.click("#siRun");
            await page.waitForSelector('#siSite [data-site="stop"]', { state: "visible", timeout: 8000 });
            if (read) await page.waitForSelector('#siSite [data-stat="read"]:text-is("6")', { timeout: 8000 });
            else await page.waitForTimeout(500);
            await page.click('#siSite [data-site="stop"]'); await page.waitForTimeout(400);
            ok(await page.isHidden("#siSite") && !(await page.isDisabled("#siRun")), `${w}: Stop hides the scan block (${read ? "6 read" : "none read"})`);
            if (read) ok(await page.locator('#siBody tr:has-text("Stop Test")').count() === 6, `${w}: what was read before Stop stays listed`);
            else ok(/Stopped\. No product was read\./.test(await page.textContent("#siNote")), `${w}: Stop with nothing read says so`);
        }
        const bad = errors.filter((e) => !/Failed to load resource/.test(e));
        ok(bad.length === 0, `${w}: no page errors (${bad.join(" | ")})`);
        await page.close();

        const cur = await openPage(browser, "cur", { width, height });
        await cur.settle(2000);
        await cur.page.fill("#curSiQuery", "glyc");
        await cur.page.click("#curSiRun");
        await cur.page.waitForSelector("#curSiBody [data-cs-view]", { timeout: 8000 });
        await cur.page.click("#curSiBody [data-cs-view]");
        ok(/INCI name/.test(await cur.page.textContent("#curSiBody .si-detail")), `${w}: curator View shows the content`);
        await cur.page.locator("#curSiBody [data-cs-pick]").nth(0).check();
        await cur.page.locator("#curSiBody [data-cs-pick]").nth(1).check();
        ok(/Batch: 2 ingredients/.test(await cur.page.textContent("#curSiBatchWords")), `${w}: curator ticks several`);
        ok((await overlaps(cur.page, "#curSiPanel")).length === 0, `${w}: curator nothing overlaps (${await overlaps(cur.page, "#curSiPanel")})`);
        ok(await noSideways(cur.page), `${w}: curator no sideways scroll`);
        ok(await fits(cur.page, "#curSiPanel"), `${w}: curator results fit their box`);
        await shot(cur.page, "#curSiPanel", `cur-${width}`);
        const curBad = cur.errors.filter((e) => !/Failed to load resource/.test(e));
        ok(curBad.length === 0, `${w}: curator no page errors (${curBad.join(" | ")})`);
        // the ingredient form: long help lines sit behind an i
        await cur.page.setViewportSize({ width, height });
        await cur.page.click("#addIngredientBtn");
        await cur.page.waitForSelector("#addIngredientModal #ingredientNameInput", { state: "visible", timeout: 4000 });
        await cur.page.waitForTimeout(600);
        ok(await cur.page.evaluate(() => ["ingredientNameHint", "ingredientQuickHint", "ingredientClassHint", "ingredientAliasesHint", "ingredientSourcesHint"].every((id) => document.getElementById(id).getBoundingClientRect().width <= 1)), `${w}: the long help lines are not on screen`);
        ok(await cur.page.locator('#secUsers .info-badge').count() === 3, `${w}: INCI name, Fill from the name and classification have an i`);
        await cur.page.click('[aria-label="About Fill from the name"]');
        ok(await cur.page.getByText("Nothing is saved until you press Save.").last().isVisible(), `${w}: the i shows the words`);
        const near = await cur.page.evaluate(() => { const l = document.querySelector('label[for="ingredientNameInput"]').getBoundingClientRect(), b = document.querySelector('[aria-label="About INCI name"]').getBoundingClientRect(); return b.left - l.right; });
        ok(near >= 0 && near < 24, `${w}: the i is beside its label (${near}px)`);
        await cur.page.keyboard.press("Escape");
        if (process.env.SHOTS) await cur.page.screenshot({ path: `${process.env.SHOTS}/form-${width}.png` });
        await cur.page.close();
    }
} finally { await browser.close(); }
console.log(`searchImport: ${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
