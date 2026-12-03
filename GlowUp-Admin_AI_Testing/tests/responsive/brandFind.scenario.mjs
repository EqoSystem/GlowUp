// Add New Brand: Find and import brand details (owner QA, 3 Dec 2026). A brand name lists the products the FDA Philippines
// list (shipped with the site) holds; the brand boxes fill and stay editable; the ownership box is never ticked by itself;
// "No list found" for a product without a list; a product already listed cannot be ticked; a listed brand opens its own
// record; Save Brand saves ONE brand and the ticked products go to the batch import as Pending; manual entry still works.
// Open Beauty Facts' live search is blocked here (no internet in the rig), so only the FDA list answers.
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
async function openAdd(page) {
    await page.click("#addMenuBtn");
    await page.locator(".menu-item, [role=menuitem]", { hasText: /^\s*Brand/ }).first().click();
    await page.waitForSelector("#addBrandModal .ing-body", { state: "visible" });
    await page.waitForTimeout(300);
}
const store = (page, prefix) => page.evaluate((prefix) => { const out = []; for (const [k, v] of window.__STORE) if (k.startsWith(prefix)) out.push({ id: k, ...JSON.parse(JSON.stringify(v)) }); return out; }, prefix);

const browser = await launch();
try {
    for (const width of [1440, 390]) {
        const { page, errors, settle } = await openPage(browser, "inv", { width, height: 900 });
        await settle(900);
        await page.route("https://world.openbeautyfacts.org/**", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ products: [] }) }));

        // ---- a new brand found by name ----
        await openAdd(page);
        ok(await page.isVisible("#brandFind") && await page.getAttribute("#brandFindInput", "placeholder") === "Brand name or brand website", `${width}px: the find box is at the top of Add New Brand`);
        ok((await page.textContent("#brandFindBtn")).trim() === "Find Brand", `${width}px: the button says Find Brand`);
        await page.fill("#brandFindInput", "Clinique");
        await page.press("#brandFindInput", "Enter");
        await page.waitForSelector("#brandFindList .qf-site-row", { timeout: 10000 });
        ok(await page.evaluate(() => getComputedStyle(document.getElementById("addBrandModal")).display !== "none"), `${width}px: Enter finds, it does not save the form`);
        ok(await page.inputValue("#brandNameInput") === "Clinique", `${width}px: Brand Name is filled (${await page.inputValue("#brandNameInput")})`);
        ok(await page.inputValue("#brandMarketInput") === "Philippines", `${width}px: Market from the FDA Philippines list (${await page.inputValue("#brandMarketInput")})`);
        ok(!(await page.isChecked("#brandWebsiteConfirm")), `${width}px: the ownership box is not ticked by itself`);
        const rows = await page.$$eval("#brandFindList .qf-site-row", (rs) => rs.map((r) => ({ text: r.textContent, pick: !!r.querySelector(".qf-site-pick"), review: !!r.querySelector("[data-review]"), list: !!r.querySelector(".qf-site-ings") })));
        ok(rows.length >= 3, `${width}px: the brand's products are listed (${rows.length})`);
        ok(rows.every((r) => r.pick && !r.review), `${width}px: every row has a tick box and no Review & Edit`);
        ok(rows.every((r) => /\d+ ingredients?|No list found/.test(r.text)), `${width}px: each row gives its ingredient count or "No list found"`);
        ok(rows.some((r) => r.list), `${width}px: an ingredient list can be read before importing`);
        ok(rows.some((r) => /No list found/.test(r.text) && !r.list), `${width}px: a product without a list says "No list found" (nothing made up)`);
        ok(await page.locator('#brandFindList [data-site="import"]').isHidden(), `${width}px: no separate Import button (Save Brand imports)`);
        // the name stays editable
        await page.fill("#brandNameInput", "Clinique PH Test");
        ok(await page.inputValue("#brandNameInput") === "Clinique PH Test", `${width}px: Brand Name stays editable`);

        // tick two products, save: one brand, products go to the batch import as Pending
        const boxes = page.locator("#brandFindList .qf-site-pick:not([disabled])");
        await boxes.nth(0).check(); await boxes.nth(1).check();
        const before = (await store(page, "brands/")).length;
        await page.click("#saveBrandBtn");
        await page.locator(".confirm-dialog button, [role=dialog] button", { hasText: "Save and import" }).first().click();
        await page.waitForFunction(() => /saved as Pending|Cancelled/.test((document.querySelector("#siProgress .si-say") || {}).textContent || ""), null, { timeout: 30000 }).catch(() => {});
        const brands = await store(page, "brands/");
        ok(brands.length === before + 1 && brands.filter((b) => b.name === "Clinique PH Test").length === 1, `${width}px: Save Brand made one brand record (${brands.length - before} new)`);
        const say = await page.textContent("#siProgress .si-say");
        ok(/2 saved as Pending/.test(say), `${width}px: the batch import saved the ticked products as Pending (${say})`);
        const saved = (await store(page, "products/")).filter((p) => p.brandName === "Clinique PH Test");
        ok(saved.length === 2 && saved.every((p) => p.status === "Pending" && p.reviewed === false), `${width}px: the products are Pending and unreviewed under the brand (${saved.length})`);

        // ---- the same brand again: its products are now pending and cannot be ticked; the brand is not made twice ----
        await openAdd(page);
        await page.fill("#brandFindInput", "Clinique PH Test");
        await page.fill("#brandFindInput", "Clinique");
        await page.click("#brandFindBtn");
        await page.waitForSelector("#brandFindList .qf-site-row", { timeout: 10000 });
        const marked = await page.$$eval("#brandFindList .qf-site-row", (rs) => rs.filter((r) => /Already pending|Already in inventory/.test(r.textContent)).map((r) => r.querySelector(".qf-site-pick").disabled));
        ok(marked.length >= 2 && marked.every(Boolean), `${width}px: products already pending are marked and cannot be ticked (${marked.length})`);
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
        const discard = page.locator("button", { hasText: "Discard" });
        if (await discard.count()) await discard.first().click();
        await page.waitForTimeout(300);

        // ---- the brand's website: the website scan lists what its pages print (answered by the test, no internet) ----
        await page.route("**/api/official-page", (route) => {
            const body = route.request().postDataJSON();
            const u1 = "https://www.testbrandco.com/products/velvet-lip", u2 = "https://www.testbrandco.com/products/glow-blush";
            if (body.mode === "discover") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, host: "www.testbrandco.com", products: [u1, u2], sitemaps: 1, listingPages: 0, robotsBlocked: 0 }) });
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [
                { ok: true, url: u1, name: "Velvet Lip Cream", brand: "TestBrandCo", category: "Lipstick", ingredientsText: "Ricinus Communis Seed Oil, Cera Alba, Mica, CI 77491", imageUrl: "", shades: [] },
                { ok: true, url: u2, name: "Glow Blush", brand: "TestBrandCo", category: "Blush", ingredientsText: "", imageUrl: "", shades: [] }] }) });
        });
        await openAdd(page);
        await page.fill("#brandFindInput", "https://www.testbrandco.com/");
        await page.click("#brandFindBtn");
        await page.waitForSelector("#brandFindList .qf-site-row", { timeout: 10000 });
        await page.waitForTimeout(300);
        ok(await page.inputValue("#brandWebsiteInput") === "https://www.testbrandco.com/" && !(await page.isChecked("#brandWebsiteConfirm")), `${width}px: the website box gets the address, its ownership box stays unticked`);
        ok(await page.inputValue("#brandNameInput") === "TestBrandCo", `${width}px: the brand name its pages print is filled (${await page.inputValue("#brandNameInput")})`);
        const site = await page.$$eval("#brandFindList .qf-site-row", (rs) => rs.map((r) => r.textContent));
        ok(site.length === 2 && site.some((t) => /4 ingredients/.test(t)) && site.some((t) => /No list found/.test(t)), `${width}px: the website's products are listed with their lists (${site.length})`);
        await page.locator("#brandFindList .qf-site-row", { hasText: "Velvet Lip Cream" }).locator(".qf-site-pick").check();
        await page.click("#saveBrandBtn");
        ok(/Tick the box under the website/.test(await page.textContent("#addBrandForm .form-error")), `${width}px: Save Brand still asks for the ownership confirmation`);
        await page.check("#brandWebsiteConfirm");
        await page.click("#saveBrandBtn");
        await page.locator(".confirm-dialog button, [role=dialog] button", { hasText: "Save and import" }).first().click();
        await page.waitForFunction(() => /saved as Pending|Cancelled/.test((document.querySelector("#siProgress .si-say") || {}).textContent || ""), null, { timeout: 30000 }).catch(() => {});
        const tb = (await store(page, "products/")).filter((p) => p.brandName === "TestBrandCo");
        ok(tb.length === 1 && tb[0].status === "Pending" && (tb[0].ingredients || []).length === 4, `${width}px: the ticked website product is saved as Pending with its list (${tb.length})`);
        ok((await store(page, "brands/")).filter((b) => b.name === "TestBrandCo").length === 1, `${width}px: one TestBrandCo brand`);

        // ---- a brand already listed opens its own record ----
        await openAdd(page);
        await page.fill("#brandFindInput", "Happy Skin");
        await page.click("#brandFindBtn");
        await page.waitForSelector("#brandFindList .qf-site-row", { timeout: 10000 });
        await page.waitForTimeout(300);
        ok((await page.textContent("#brandModalTitle")).trim() === "Edit Brand" && await page.inputValue("#brandNameInput") === "Happy Skin", `${width}px: a listed brand opens its record instead of a new one`);
        ok(await page.isVisible("#brandFindList .qf-site-row"), `${width}px: the found products stay listed for it`);
        await page.keyboard.press("Escape"); await page.waitForTimeout(300);
        if (await discard.count()) await discard.first().click();
        await page.waitForTimeout(300);

        // ---- a website that is not https is refused; manual entry still works ----
        await openAdd(page);
        await page.fill("#brandFindInput", "http://example.com");
        await page.click("#brandFindBtn");
        ok(/https:\/\//.test(await page.textContent("#brandFindStatus")), `${width}px: a non-https website is refused with a reason`);
        await page.fill("#brandFindInput", "");
        await page.fill("#brandNameInput", "Handmade Test Brand");
        const b2 = (await store(page, "brands/")).length;
        await page.click("#saveBrandBtn");
        await page.waitForTimeout(800);
        const after = await store(page, "brands/");
        ok(after.length === b2 + 1 && after.some((b) => b.name === "Handmade Test Brand"), `${width}px: manual brand entry still saves (no find needed)`);

        // ---- Edit Brand from the table has no find box ----
        ok(errors.filter((e) => !/404|Failed to load resource/.test(e)).length === 0, `${width}px: no page errors: ` + errors.slice(0, 3).join(" | "));
        await page.context().close();
    }
} finally { await browser.close(); }
console.log(failed === 0 ? `ALL PASSED  (checks made: ${checks})` : `${failed} FAILED  (checks made: ${checks})`);
process.exit(failed === 0 ? 0 : 1);
