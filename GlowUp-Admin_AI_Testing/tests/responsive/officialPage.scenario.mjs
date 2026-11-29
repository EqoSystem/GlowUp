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
        { name: "Nude Beige", code: "", hex: "", swatch: "https://www.maybelline.example/swatch-nude.png" }],
    dropped: { name: false, ingredients: false, shades: 0 }
};

const browser = await launch();
try {
    const { page, ctx, errors, settle } = await openPage(browser, "inv", { width: 1280, height: 860 });
    const asked = [];
    let reply = { status: 200, body: ANSWER };
    await ctx.route("**/api/official-page", async (route) => {
        asked.push({ body: route.request().postDataJSON(), auth: route.request().headers().authorization || "" });
        return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
    });
    await settle(500);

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
    ok(box === "Aqua, Dimethicone, 1,2-Hexanediol, Mica (CI 77019), Glycerin, CI 15850", `the ingredients are read with the label reader: "${box}"`);
    ok(await page.isVisible("#productIngredientsRaw"), "the statement as printed on the page is kept");
    const shades = await page.evaluate(() => Array.from(document.querySelectorAll("#productShadeEditor input[type=color], #productShadeEditor [data-hex]")).length);
    ok(shades >= 2, `the two shades with a colour on the page are in the editor (${shades})`);
    const status = await page.textContent("#productQuickStatus");
    ok(/2 shades added with the page's own colours/.test(status), "the status says the shades came from the page: " + status);
    ok(/1 shade on the page has no colour code/.test(status), "the shade without a colour is named");
    ok(/No official website is saved for Maybelline New York/.test(status), "the admin is told no official website is saved for the brand");
    ok(/the brand's page \(maybelline\.example\)/.test(await page.textContent("#productQuickResults")), "the result says where it came from");

    // a page the reader could not use: its message is shown and nothing changes
    reply = { status: 200, body: { found: false, why: "blocked", message: "The brand's website refused automatic reading. Copy the ingredient list from the page and paste it in the Ingredients box." } };
    await page.fill("#productQuickInput", "https://www.maybelline.example/products/other");
    await page.click("#productQuickFind");
    await page.waitForFunction(() => /refused automatic reading/.test(document.getElementById("productQuickStatus").textContent), null, { timeout: 5000 }).catch(() => {});
    ok(/refused automatic reading/.test(await page.textContent("#productQuickStatus")), "a refused page says what to do instead");
    ok(await page.inputValue("#productNameInput") === "Velvet Lip Tint", "the form keeps what it had");

    reply = { status: 429, body: { error: "wait" } };
    await page.click("#productQuickFind");
    await page.waitForFunction(() => /Six pages a minute/.test(document.getElementById("productQuickStatus").textContent), null, { timeout: 5000 }).catch(() => {});
    ok(/Six pages a minute/.test(await page.textContent("#productQuickStatus")), "the per-minute limit is explained");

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
