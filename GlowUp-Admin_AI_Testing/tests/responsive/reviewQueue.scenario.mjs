// Curator Review queue (3 December 2026): By product / By ingredient, its search, Fill missing details and Cancel.
// `node reviewQueue.scenario.mjs` (SHOTS=<folder> also saves a picture of the panel).
import fs from "node:fs";
import path from "node:path";
import { launch, openPage, SITE } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const browser = await launch();
try {
    for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]]) {
        const w = `${width}px`;
        const { page, ctx, errors, settle, url } = await openPage(browser, "cur", { width, height, go: false });
        await ctx.addInitScript(() => {
            window.__SEED.ingredientClassifications = { ...window.__SEED.ingredientClassifications, colorant: { name: "Colorant / Pigment" } };
            window.__SEED.ingredients = { ...window.__SEED.ingredients, waitiron: { name: "Zzqirox Iron Oxide", aliases: [], classificationId: "", purpose: "typed by admin", description: "", riskLevel: "", sources: [], source: "ai", reviewed: false, detailsAutoChecked: true } };
            window.__SEED.products = { ...window.__SEED.products,
                rq1: { name: "Queue Lipstick", brandName: "QueueCo", ingredients: ["Zzqirox Iron Oxide", "Glycerin Zzq Wax", "Qqqnothing"], status: "Active", reviewed: true },
                rq2: { name: "Queue Palette", brandName: "QueueCo", ingredients: ["Zzqirox Iron Oxide"], status: "Active", reviewed: true } };
        });
        // this made-up host counts as the test copy, where saving is off: here it counts as live, so the button writes to the mock store
        await ctx.route("**/_Shared/classificationRules.js", (route) => route.fulfill({ status: 200, contentType: "text/javascript",
            body: fs.readFileSync(path.join(SITE, "_Shared/classificationRules.js"), "utf8").replace("!LIVE_HOSTS.includes(String(hostname || \"\").toLowerCase())", "false") }));
        await page.goto(url, { waitUntil: "load" });
        await settle(3000);
        const panel = page.locator("#curQueuePanel");
        await panel.scrollIntoViewIfNeeded();
        await page.fill("#cqSearch", "QueueCo");
        ok(await page.locator("#cqBody tr").count() === 2, `${w}: search by brand finds the two products`);
        await page.click('[data-cq-by="ingredient"]');
        const first = await page.textContent("#cqBody tr:first-child");
        ok(/Zzqirox Iron Oxide/.test(first) && /2 products/.test(first) && /Waiting for review/.test(first) && /Empty: classification, definition/.test(first), `${w}: By ingredient puts the one in most products first (${first.replace(/\s+/g, " ")})`);
        await page.fill("#cqSearch", "qqqnothing");
        ok(await page.locator("#cqBody tr").count() === 1, `${w}: search finds one ingredient`);
        await page.fill("#cqSearch", "zzzzzz");
        ok(/Nothing matches this search/.test(await page.textContent("#cqBody")), `${w}: an empty search says so`);
        await page.fill("#cqSearch", "QueueCo");
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${w}: no sideways scroll`);
        ok(await page.evaluate(() => [...document.querySelectorAll("#curQueuePanel .si-tabs .chip-btn")].every((b) => b.offsetHeight <= 60) && [...document.querySelectorAll("#curQueuePanel .si-tabs")].every((t) => t.offsetHeight <= 120)), `${w}: the filter buttons keep their height`);
        ok(await page.evaluate(() => { const b = document.querySelector("#curQueuePanel .table-container"); return b.scrollWidth <= b.clientWidth + 1; }), `${w}: the table fits its box`);
        if (process.env.SHOTS) await panel.screenshot({ path: `${process.env.SHOTS}/queue-${width}.png` });
        ok(/Fill missing details \(\d+\)/.test(await page.textContent("#cqFill")), `${w}: the button says how many`);
        await page.click("#cqFill");
        await page.waitForFunction(() => /looked up/.test(document.getElementById("cqFillSay").textContent), null, { timeout: 60000 });
        await settle(1500);
        const report = await page.textContent("#cqFillReport");
        ok(/Still needs you \(\d+\)/.test(report) && /Qqqnothing: (no source knows|still empty)/.test(report), `${w}: the report names what is left (${report.slice(0, 200)})`);
        const iron = await page.evaluate(() => window.__STORE.get("ingredients/waitiron"));
        ok(iron.purpose === "typed by admin" && !iron.riskLevel && iron.reviewed === false, `${w}: typed text kept, no risk level, still waiting`);
        ok(!!iron.classificationId && !!iron.description, `${w}: empty boxes a rule knows are filled (${iron.classificationId})`);
        ok(await page.isHidden("#cqFillCancel"), `${w}: Cancel goes away at the end`);
        if (process.env.SHOTS) await panel.screenshot({ path: `${process.env.SHOTS}/queue-after-${width}.png` });
        // Cancel: pressed at once (both presses in one go, so the quick mock cannot finish first)
        if (await page.isEnabled("#cqFill")) {
            await page.evaluate(() => { document.getElementById("cqFill").click(); document.getElementById("cqFillCancel").click(); });
            await page.waitForFunction(() => /^Stopped\./.test(document.getElementById("cqFillSay").textContent), null, { timeout: 30000 });
            ok(await page.isHidden("#cqFillCancel"), `${w}: Cancel stops the run`);
        } else ok(false, `${w}: nothing left to test Cancel with`);
        const bad = errors.filter((e) => !/Failed to load resource|Fill missing|automatic|ERR_/.test(e));
        ok(bad.length === 0, `${w}: no page errors (${bad.join(" | ")})`);
        await page.close();
    }
} finally { await browser.close(); }
console.log(`reviewQueue: ${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
