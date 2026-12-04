// "Fill from the brand's page" in the Add Product form (29 Nov 2026, panel revision), in the browser with the mock database.
// The server function (api/official-page.js) is answered by the test: its own checks are in tests/officialPage.test.mjs.
// Run: node tests/responsive/officialPage.scenario.mjs
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const LINK = "https://www.maybelline.example/products/velvet-lip-tint";
const ANSWER = {
    found: true, url: LINK, title: "Velvet Lip Tint | Maybelline", host: "maybelline.example",
    name: "Velvet Lip Tint", brand: "Maybelline New York", cosmeticType: "Lipstick",
    ingredientsText: "Aqua, Dimethicone, 1,2-Hexanediol, Mica (CI 77019), Glycerin. May contain: CI 15850.",
    shades: [{ name: "101 Rosewood", code: "101", hex: "#A0525C", swatch: "" }, { name: "Cherry Pop", code: "", hex: "#CC3333", swatch: "" },
        { name: "Nude Beige", code: "", hex: "", swatch: "https://www.maybelline.example/swatch-nude.png" },
        { name: "Plum Night", code: "", hex: "", swatch: "" }],
    dropped: { name: false, ingredients: false, shades: 0 }
};

const browser = await launch();
try {
    const { page, ctx, errors, settle } = await openPage(browser, "inv", { width: 1280, height: 860 });
    // the browser's eyedropper, answered by the test: it "picks" #5A1E3C on the screen
    await page.addInitScript(() => { window.EyeDropper = class { open() { return Promise.resolve({ sRGBHex: "#5a1e3c" }); } }; });
    await page.reload(); await settle(500);
    const asked = [], swatchAsks = [];
    let reply = { status: 200, body: ANSWER };
    // a real swatch picture, drawn in this browser: a #C4A08C disc on a see-through background
    const swatchData = await page.evaluate(() => {
        const c = document.createElement("canvas"); c.width = 24; c.height = 24;
        const g = c.getContext("2d"); g.fillStyle = "#C4A08C"; g.beginPath(); g.arc(12, 12, 10, 0, Math.PI * 2); g.fill();
        return c.toDataURL("image/png");
    });
    await ctx.route("**/api/official-page", async (route) => {
        const body = route.request().postDataJSON();
        if (Array.isArray(body.swatches)) {
            swatchAsks.push(body.swatches);
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ images: body.swatches.filter((u) => u.endsWith("swatch-nude.png")).map((url) => ({ url, data: swatchData })) }) });
        }
        asked.push({ body, auth: route.request().headers().authorization || "" });
        return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
    });

    await page.evaluate(() => document.getElementById("addMenuBtn").click());
    await page.waitForTimeout(200);
    await page.locator(".menu-item, [role=menuitem]").filter({ hasText: "Product" }).first().click();
    await page.waitForSelector("#productForm", { state: "visible" });
    await page.selectOption("#productBrandInput", "maybelline");

    ok((await page.getAttribute("#productQuickInput", "maxlength")) === "700", "a long product link fits in the box");
    await page.fill("#productQuickInput", LINK);
    await page.click("#productQuickFind");
    await page.waitForFunction(() => document.getElementById("productNameInput").value !== "", null, { timeout: 8000 }).catch(() => {});

    ok(asked.length === 1 && asked[0].body.url === LINK, "the link is sent to the page reader once");
    ok(/^Bearer /.test(asked[0] ? asked[0].auth : ""), "with the admin's sign-in");
    ok(await page.inputValue("#productNameInput") === "Velvet Lip Tint", "the name is filled");
    ok(await page.inputValue("#productTypeInput") === "Lipstick", "the cosmetic type is filled");
    const box = await page.inputValue("#productIngredientsInput");
    // 4 Dec 2026 (owner PDF): the colours under "May contain" keep their own group, and the chips are matched with no extra button
    ok(box === "Aqua, Dimethicone, 1,2-Hexanediol, Mica (CI 77019), Glycerin, May contain: CI 15850", `the ingredients are read with the label reader: "${box}"`);
    const pills = await page.evaluate(() => Array.from(document.querySelectorAll("#productForm .ing-pill")).map((p) => p.className));
    ok(pills.length === 6, "every ingredient gets a chip by itself (" + pills.length + ")");
    ok(pills.filter((c) => /\bmaybe\b/.test(c)).length === 1, "only CI 15850 is marked May contain");
    ok(pills.every((c) => /\b(linked|unlinked)\b/.test(c)), "each chip is matched (in the Curator) or not, with no button pressed");
    ok(await page.isVisible("#productIngredientsRaw"), "the statement as printed on the page is kept");
    await page.waitForFunction(() => /still needs a colour/.test(document.getElementById("productQuickStatus").textContent), null, { timeout: 8000 }).catch(() => {});
    const hexes = () => page.evaluate(() => Array.from(document.querySelectorAll("#productShadeEditor .shade-item:not(.shade-new) .shade-hex")).map((i) => i.value.toUpperCase()));
    ok(swatchAsks.length === 1 && swatchAsks[0].length === 1 && swatchAsks[0][0].endsWith("swatch-nude.png"), "only the swatch picture of the shade without a colour code is asked for");
    ok(JSON.stringify(await hexes()) === JSON.stringify(["#A0525C", "#CC3333", "#C4A08C"]), "page colours and the swatch picture's colour, in the page's order: " + JSON.stringify(await hexes()));
    const status = await page.textContent("#productQuickStatus");
    ok(/3 shades added \(Needs review\), 1 of them from the page's swatch pictures/.test(status), "the status says where the colours came from: " + status);
    ok(/1 still needs a colour/.test(status), "the shade with no colour at all is named");
    ok(!/Reading the colours/.test(status), "the 'reading' line is replaced by the result");

    // that shade is a chip: one click, the eyedropper picks, and it is added with its name
    const chip = page.locator("#productShadeEditor [data-pick-name]");
    ok(await chip.count() === 1 && /Plum Night/.test(await chip.first().textContent()), "a chip for Plum Night");
    ok(await page.locator("#pickScreenBtn").count() === 1, "a Pick from screen button next to + Shade");
    const chipBox = await chip.first().boundingBox();
    ok(chipBox && chipBox.height < 60, "the chip label stays on one line");
    await chip.first().click();
    await page.waitForTimeout(200);
    ok(JSON.stringify(await hexes()) === JSON.stringify(["#A0525C", "#CC3333", "#C4A08C", "#5A1E3C"]), "the picked colour is added: " + JSON.stringify(await hexes()));
    ok(await page.locator("#productShadeEditor [data-pick-name]").count() === 0, "the chip is gone once picked");
    ok(/Plum Night: #5A1E3C added/.test(await page.textContent("#productShadeEditor")), "it says which shade got which colour");
    ok(/No official website is saved for Maybelline New York/.test(status), "the admin is told no official website is saved for the brand");
    ok(/the brand's page \(maybelline\.example\)/.test(await page.textContent("#productQuickResults")), "the result says where it came from");

    // a page the reader could not use: its message is shown and nothing changes
    reply = { status: 200, body: { found: false, why: "blocked", message: "The brand's website refused automatic reading. Copy the ingredient list from the page and paste it in the Ingredients box." } };
    await page.fill("#productQuickInput", "https://www.maybelline.example/products/other");
    await page.click("#productQuickFind");
    await page.waitForFunction(() => /refused automatic reading/.test(document.getElementById("productQuickStatus").textContent), null, { timeout: 5000 }).catch(() => {});
    ok(/refused automatic reading/.test(await page.textContent("#productQuickStatus")), "a refused page says why");
    ok(/^No ingredient list found\. Please provide the ingredient list manually\./.test(await page.textContent("#productQuickStatus")), "and asks for the list in the owner's words");
    ok(!/paste it in the Ingredients box/.test(await page.textContent("#productQuickStatus")), "the request is not said twice");
    ok(await page.inputValue("#productNameInput") === "Velvet Lip Tint", "the form keeps what it had");

    reply = { status: 429, body: { error: "wait" } };
    await page.click("#productQuickFind");
    await page.waitForFunction(() => /Six pages a minute/.test(document.getElementById("productQuickStatus").textContent), null, { timeout: 5000 }).catch(() => {});
    ok(/Six pages a minute/.test(await page.textContent("#productQuickStatus")), "the per-minute limit is explained");

    // a product page with no ingredient list: the owner's words, and nothing is made up
    await page.evaluate(() => { for (const id of ["productNameInput", "productIngredientsInput"]) { const n = document.getElementById(id); n.value = ""; n.dispatchEvent(new Event("input", { bubbles: true })); } });
    reply = { status: 200, body: { ...ANSWER, url: LINK + "-blush", name: "Cheek Glow", ingredientsText: "", shades: [] } };
    await page.fill("#productQuickInput", LINK + "-blush");
    await page.click("#productQuickFind");
    await page.waitForFunction(() => /No ingredient list found/.test(document.getElementById("productQuickStatus").textContent), null, { timeout: 5000 }).catch(() => {});
    const noList = await page.textContent("#productQuickStatus");
    ok(/^No ingredient list found\. Please provide the ingredient list manually\./.test(noList), "a page with no list says so: " + noList);
    ok(!/Still missing: the ingredient list/.test(noList), "the missing list is not said twice");
    ok(await page.inputValue("#productIngredientsInput") === "", "no list is made up");
    ok(await page.inputValue("#productNameInput") === "Cheek Glow", "the rest of the page still fills the form");

    // a name still goes to the old look-up, not to the page reader
    const before = asked.length;
    await page.fill("#productQuickInput", "Superstay Matte Ink");
    await page.click("#productQuickFind");
    await page.waitForTimeout(400);
    ok(asked.length === before, "a typed name is not sent to the page reader");
    // the browser logs the 429 this test sent on purpose; anything else is a fault
    const real = errors.filter((e) => !/status of 429/.test(e));
    ok(real.length === 0, "no page errors: " + real.join(" | "));
    await ctx.close();
} finally { await browser.close(); }

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
