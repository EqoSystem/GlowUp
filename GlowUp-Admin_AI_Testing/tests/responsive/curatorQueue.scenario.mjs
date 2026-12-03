// Ingredient Curator Review queue (4 Dec 2026): no Source column, remove one entry, clear the queue; nothing is deleted.
import fs from "node:fs";
import { launch, openPage } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
const browser = await launch();
try {
    for (const width of [1440, 390]) {
        const { page, ctx, errors, settle } = await openPage(browser, "cur", { width, height: 900, go: false });
        // the test host counts as the test copy, where saving is off: switch it on here (the database is the in-page mock)
        await ctx.route("**/_Shared/adminClassifications.js", (route) => route.fulfill({ status: 200, contentType: "text/javascript",
            body: fs.readFileSync(new URL("../../_Shared/adminClassifications.js", import.meta.url), "utf8").replace(/export const TEST_MODE = [^;]+;/, "export const TEST_MODE = false;") }));
        // two products with names the Curator does not have
        await page.addInitScript(() => { for (const n of [1, 2]) window.__SEED.products["q" + n] = { name: "Queue Test Lipstick " + n, brandName: "Sample Brand", ingredients: ["Dimethicone", "Made Up Wax " + n], sources: ["Page | https://example.com/p"], status: "Pending", reviewed: false, source: "scan" }; });
        await page.goto("http://glowup.test/_Admin_Ingredient_Curator/adminIngredientCurator.html");
        await settle(2500);
        await page.waitForSelector("#cqBody [data-cq-menu]", { timeout: 8000 });
        const head = await page.$$eval("#cqHead th", (t) => t.map((x) => x.textContent.trim()));
        ok(head.join() === "Product,Ingredient list,Added by,Date and time,Actions", `${width}: columns (${head.join()})`);
        const total = () => page.textContent("#cqAll").then(Number);
        const products = () => page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("products/")).length);
        const before = await total(), kept = await products();
        if (process.env.SHOTS) await page.locator("#curQueuePanel").screenshot({ path: `${process.env.SHOTS}/queue-${width}.png` });
        const id = await page.getAttribute("#cqBody [data-cq-menu]", "data-cq-menu");
        await page.locator("#cqBody [data-cq-menu]").first().click();
        await page.locator("[role=menuitem]").filter({ hasText: "View Product Details" }).click();
        ok(await page.locator(".modal-content .cq-detail").count() > 0, `${width}: details open`);
        await page.locator('[data-act="close"]').click();
        await page.locator("#cqBody [data-cq-menu]").first().click();
        await page.locator("[role=menuitem]").filter({ hasText: "Remove from Review Queue" }).click();
        ok(await total() === before, `${width}: nothing happens before the confirmation`);
        await page.getByRole("button", { name: "Remove from queue" }).click();
        await page.waitForTimeout(600);
        ok(await total() === before - 1, `${width}: one fewer (${before} to ${await total()})`);
        const doc = await page.evaluate((k) => window.__STORE.get("products/" + k), id);
        ok(!!doc && !!doc.curatorQueueSkip && doc.ingredients.length > 0, `${width}: the product and its list stay`);
        await page.locator("#curQueuePanel .panel-menu-btn").click();
        await page.locator("[role=menuitem]").filter({ hasText: "Clear Review Queue" }).click();
        await page.getByRole("button", { name: "Clear Review Queue" }).click();
        await page.waitForTimeout(900);
        ok(await total() === 0, `${width}: queue empty (${await total()})`);
        ok(await products() === kept, `${width}: no product deleted`);
        const real = errors.filter((e) => !/ERR_FAILED|404/.test(e));
        ok(real.length === 0, `${width}: no page errors (${real.slice(0, 2).join(" | ")})`);
        await ctx.close();
    }
} finally { await browser.close(); }
console.log(`checks made: ${checks}`); console.log(failed ? `${failed} FAILED` : "ALL PASSED"); process.exit(failed ? 1 : 0);
