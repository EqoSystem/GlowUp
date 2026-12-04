// Redesign plan (27 Nov 2026): Search and import panel, Review queue (imports, app scans, user reports), Product review, User report,
// and the Curator's result counts. Runs against the mock Firebase of this rig: `node redesign.scenario.mjs`.
import { launch, openPage } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
const browser = await launch();
try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
        const { page, errors, settle } = await openPage(browser, "inv", { width, height });
        await settle(1200);
        ok(await page.isVisible("#siPanel") && await page.locator("#siQuery, #siRun, [data-si-mode]").count() === 5, `${width}px: the Search and import panel is back (3 Dec 2026; its own checks are in searchImport.scenario.mjs)`);
        ok(await page.locator("[data-si-tab], #siPhone, #siMany, #rqNext").count() === 0, `${width}px: one search box; no barcode list window, no "Review next item"`);
        ok(await page.isHidden("#batchLookupBtn"), `${width}px: the separate Batch Lookup button is gone from the table`);
        await page.waitForSelector("#rqBody tr[data-rq]", { timeout: 8000 });
        const queue = await page.textContent("#rqBody");
        ok(/User report: new product/.test(queue) && /Sample Brand, Sample Lip Tint/.test(queue), `${width}px: the user report waits in the Review queue`);
        ok(/No list found/.test(queue), `${width}px: a product without a list says so`);
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${width}px: no sideways scroll`);

        ok(await page.locator('#rqBody tr:has-text("No list found") [data-rq-open]').count() > 0 && await page.locator('#rqBody tr:has-text("No list found") [data-rq-add]').count() > 0, `${width}px: a row without a list has Review and Add the list`);
        ok(/an app scan|no ingredient list|none had its list|had no ingredient list|was saved/.test(await page.textContent("#rqBody .rq-why")), `${width}px: the row says why there is no list`);
        // the user report
        await page.click('#rqBody [data-rq-open^="report:"]');
        await page.waitForSelector(".review-window", { timeout: 4000 });
        const report = await page.textContent(".review-window");
        ok(!/4800000000000|Barcode/.test(report) && /Aqua, Dimethicone, Parfum/.test(report) && /Not verified/.test(report), `${width}px: the report shows no barcode, the ingredient text and "Not verified"`);
        ok(await page.locator(".review-window >> text=Search and import this").count() === 1, `${width}px: the report offers Search and import this`);
        const waiting = await page.locator("#rqBody tr[data-rq]").count();
        await page.locator(".review-window >> text=Close report").click();
        await page.waitForTimeout(300);
        ok(await page.locator(".review-window").count() === 0 && await page.locator("#rqBody tr[data-rq]").count() === waiting && await page.locator('#rqBody [data-rq-open^="report:"]').count() > 0, `${width}px: Close report only closes the window`);
        await page.click('#rqBody [data-rq-open^="report:"]');
        await page.keyboard.press("Escape");
        await page.waitForTimeout(200);
        ok(await page.locator(".review-window").count() === 0, `${width}px: Escape returns to the queue`);

        // a product review
        await page.click('#rqBody [data-rq-open^="product:"]');
        await page.waitForSelector(".review-window .rv-table", { timeout: 4000 });
        const review = await page.textContent(".review-window");
        ok(/All \d+/.test(review) && /Flagged \d+/.test(review) && /No rule matched \d+/.test(review) && /Not identified \d+/.test(review), `${width}px: the review filters by the three results`);
        ok(/Approve all/.test(review) && /Save for later/.test(review) && /Send to Recycle Bin/.test(review), `${width}px: the review has its three actions`);
        ok(!/\bSafe\b/.test(await page.textContent(".review-window .rv-table")), `${width}px: no ingredient is called safe`);
        await page.click('.review-window [data-rv="later"]');
        await page.waitForTimeout(400);
        ok(await page.locator(".review-window").count() === 0, `${width}px: Save for later returns to the queue`);
        ok(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, `${width}px: no page errors (outside calls are blocked in this rig) (${errors.join(" | ")})`);
        await page.close();
    }

    {   // remove one entry, then clear the queue: nothing is deleted
        const { page, errors, settle } = await openPage(browser, "inv", { width: 1440, height: 900 });
        await settle(1200);
        await page.waitForSelector("#rqBody [data-rq-remove]", { timeout: 8000 });
        const head = await page.$$eval("#rqPanel thead th", (t) => t.map((x) => x.textContent.trim()).join());
        ok(head === "Product,Ingredients,Submitted by,Action", `queue columns (${head})`);
        const count = () => page.textContent("#rqCount").then((t) => Number(t) || 0);
        const docs = () => page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => /^(products|supportReports)\//.test(k)).length);
        const before = await count(), kept = await docs();
        if (process.env.SHOTS) await page.locator("#rqPanel").screenshot({ path: `${process.env.SHOTS}/rq.png` });
        await page.locator("#rqBody [data-rq-remove]").first().click();
        await page.getByRole("button", { name: "Cancel", exact: true }).click();
        ok(await count() === before, "Cancel removes nothing");
        await page.locator("#rqBody [data-rq-remove]").first().click();
        await page.locator('.modal-content').getByRole("button", { name: "Remove from queue" }).click();
        await page.waitForTimeout(700);
        ok(await count() === before - 1, `one fewer (${before} to ${await count()})`);
        await page.locator("#rqPanel .panel-menu-btn").click();
        await page.locator("[role=menuitem]").filter({ hasText: "Clear Review Queue" }).click();
        await page.getByRole("button", { name: "Clear Review Queue" }).click();
        await page.waitForTimeout(900);
        ok(await count() === 0, `queue empty (${await count()})`);
        ok(await docs() === kept, "no product or report was deleted");
        ok(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, `queue actions: no page errors (${errors.join(" | ")})`);
        await page.close();
    }

    for (const width of [390]) {
        const dash = await openPage(browser, "dash", { width, height: 844 });
        await dash.settle(1200);
        ok(await dash.page.locator('[data-panel="numbers"] .assist').count() === 0, "dashboard: no strip under the numbers");
        ok(dash.errors.length === 0, `dashboard: no page errors (${dash.errors.join(" | ")})`);
        await dash.page.close();
    }
    const { page, errors, settle } = await openPage(browser, "cur", { width: 1440, height: 900 });
    await settle(1200);
    const stats = await page.textContent("#curatorStats");
    ok(/Flagged/.test(stats) && /No rule matched/.test(stats) && /Not identified/.test(stats), "curator: counts by result");
    ok(await page.evaluate(() => !document.getElementById("conditionsLabel") && document.getElementById("conditionsFit").parentElement.hidden), "curator: the chronic skin condition group is gone from the form");
    await page.click('#curatorStats [data-risk="r:flagged"]');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.getElementById("ingredientRiskFilter").value === "r:flagged"), "curator: a result count filters the list");
    ok(await page.locator("#chooseIngredientFileBtn").count() === 0 && await page.locator("#curSiPanel, #curSiRun").count() === 2, "curator: the Search and import panel is back (3 Dec 2026)");
    ok(await page.locator("#curSiMany").count() === 0, "curator: no Add ingredient list button");
    await page.waitForSelector("#cqBody .cq-ing", { timeout: 6000 }).catch(() => {});
    ok(await page.locator(".cq-table thead th").count() === 5 && !/Source/.test(await page.textContent(".cq-table thead")) && /Added by/.test(await page.textContent(".cq-table thead")) && /Product/.test(await page.textContent(".cq-table thead")) , "curator: the Review queue has no Source column");
    const chip = page.locator("#cqBody .cq-ing.missing, #cqBody .cq-ing.waiting, #cqBody .cq-ing.unknown").first();
    if (await chip.count()) { await chip.click(); await page.waitForTimeout(400); ok(await page.isVisible("#addIngredientModal"), "curator: an ingredient in the queue opens its form"); }
    ok(errors.length === 0, `curator: no page errors (${errors.join(" | ")})`);
} finally { await browser.close(); }
console.log(`redesign: ${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
