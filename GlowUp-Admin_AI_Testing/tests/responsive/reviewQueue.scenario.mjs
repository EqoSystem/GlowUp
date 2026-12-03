// Curator Review queue (3 December 2026): By product / By ingredient, who added each row, Fill missing details and Cancel.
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
            window.__SEED.ingredients = { ...window.__SEED.ingredients, waitiron: { name: "Zzqirox Iron Oxide", aliases: [], classificationId: "", purpose: "typed by admin", description: "", riskLevel: "", sources: [], source: "ai", reviewed: false, detailsAutoChecked: true, addedBy: "adm9" } };
            window.__SEED.admins = { ...window.__SEED.admins, adm9: { name: "Maria Santos", email: "m@glowup.test" } };
            window.__SEED.users = { ...window.__SEED.users, usr9: { firstName: "Ana", lastName: "Reyes", email: "a@glowup.test" } };
            window.__SEED.products = { ...window.__SEED.products,
                rq1: { name: "Queue Lipstick", brandName: "QueueCo", ingredients: ["Zzqirox Iron Oxide", "Glycerin Zzq Wax", "Qqqnothing"], status: "Active", reviewed: true, addedBy: "usr9", addedAtUnix: Date.UTC(2026, 11, 3, 0, 36) / 1000 },
                rq2: { name: "Queue Palette", brandName: "QueueCo", ingredients: ["Zzqirox Iron Oxide"], status: "Active", reviewed: true } };
        });
        // this made-up host counts as the test copy, where saving is off: here it counts as live, so the button writes to the mock store
        await ctx.route("**/_Shared/classificationRules.js", (route) => route.fulfill({ status: 200, contentType: "text/javascript",
            body: fs.readFileSync(path.join(SITE, "_Shared/classificationRules.js"), "utf8").replace("!LIVE_HOSTS.includes(String(hostname || \"\").toLowerCase())", "false") }));
        await page.goto(url, { waitUntil: "load" });
        await settle(3000);
        const panel = page.locator("#curQueuePanel");
        await panel.scrollIntoViewIfNeeded();
        ok(await page.locator("#cqSearch").count() === 0, `${w}: the search box is gone`);
        const rowOf = async (text) => (await page.locator("#cqBody tr", { hasText: text }).first().textContent()).replace(/\s+/g, " ");
        const toRow = async (text) => { for (let i = 0; i < 20 && !(await page.locator("#cqBody tr", { hasText: text }).count()); i++) { await page.locator("#cqPager button", { hasText: /Next|›/ }).last().click(); await settle(200); } };
        await toRow("Queue Lipstick"); await settle(1200);
        const lip = await rowOf("Queue Lipstick");
        ok(/Ana Reyes\s*User/.test(lip) && /3 Dec 2026, 8:36 AM/.test(lip) && !/@/.test(lip), `${w}: who and when, no e-mail (${lip})`);
        await toRow("Queue Palette");
        ok(/Not recorded.*Not recorded/.test(await rowOf("Queue Palette")), `${w}: nothing saved says so`);
        await page.click('[data-cq-by="ingredient"]'); await settle(1200);
        const first = await rowOf("Zzqirox Iron Oxide");
        ok(/2 products/.test(first) && /Waiting for review/.test(first) && /Maria Santos\s*Admin/.test(first), `${w}: By ingredient shows the entry's adder (${first})`);
        const order = await page.evaluate(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(); const a = box('#curQueuePanel [aria-label="Show"]'), v = box('#curQueuePanel [aria-label="View"]'), f = box("#cqFill"), t = box("#curQueuePanel .cq-tools"); const hit = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; return { hit: hit(a, v) || hit(a, f) || hit(v, f), right: Math.abs(t.right - f.right), sameRow: Math.abs((a.top + a.bottom) - (f.top + f.bottom)) < 4 }; });
        ok(!order.hit && order.right < 2, `${w}: no collision, button at the right end (${JSON.stringify(order)})`);
        if (width === 1440) ok(order.sameRow, `${w}: one row on a wide screen`);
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
