// The INCI parser in the Add Product form (30 Nov 2026, owner QA), in the browser with the mock database: a real label is
// pasted, read (codes and brackets removed), each name identified against the official INCI list, organised (May contain kept
// as its own group) and a misspelt name fixed with one click. SHOT=<folder> saves a screenshot.
// Run: node tests/responsive/inciParser.scenario.mjs
import { launch, openPage } from "./harness.mjs";

const SHOT = process.env.SHOT || "";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

// a Maybelline label as the brand's page prints it, with one typo and one made-up name added
const LABEL = "2056730 - INGREDIENTS: AQUA / WATER / EAU • VP/VA COPOLYMER • PHENOXYETANOL • GLYCERIN • Glitter Magic Dust (F.I.L. N70023606/1).G2056968 - INGREDIENTS: AQUA / WATER / EAU • PEG/PPG-14/4 DIMETHICONE • TRIISOPROPANOLAMINE ? [+/- MAY CONTAIN: CI 77266 [NANO] / BLACK 2 • CI 16035 / RED 40]. (F.I.L. N70025296/1).";

const browser = await launch();
try {
    const { page, ctx, errors, settle } = await openPage(browser, "inv", { width: 1280, height: 860 });
    await ctx.route("https://pubchem.ncbi.nlm.nih.gov/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
    await settle(500);
    await page.evaluate(() => document.getElementById("addMenuBtn").click());
    await page.waitForTimeout(200);
    await page.locator(".menu-item, [role=menuitem]").filter({ hasText: "Product" }).first().click();
    await page.waitForSelector("#productForm", { state: "visible" });

    await page.evaluate((text) => {
        const box = document.getElementById("productIngredientsInput");
        box.focus();
        const data = new DataTransfer(); data.setData("text/plain", text);
        box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, LABEL);
    // the INCI list loads the first time the box is used
    await page.waitForFunction(() => /official INCI names/.test(document.getElementById("productIngredientsHint").textContent), null, { timeout: 8000 }).catch(() => { });
    await page.waitForTimeout(200);

    const box = await page.inputValue("#productIngredientsInput");
    ok(box === "AQUA / WATER / EAU, VP/VA COPOLYMER, PHENOXYETANOL, GLYCERIN, Glitter Magic Dust, PEG/PPG-14/4 DIMETHICONE, TRIISOPROPANOLAMINE, May contain: CI 77266 (NANO) / BLACK 2, CI 16035 / RED 40",
        "read: codes gone, two statements one list, May contain kept as its group: " + box);
    const pills = await page.$$eval("#productIngredientPills .ing-pill", (p) => p.map((x) => ({ name: x.querySelector(".ing-pill-name").textContent, cls: x.className, title: x.title })));
    ok(pills.length === 9, "nine chips: " + pills.length);
    const pill = (name) => pills.find((p) => p.name === name) || { cls: "", title: "" };
    ok(/linked/.test(pill("GLYCERIN").cls) && !/unlinked/.test(pill("GLYCERIN").cls), "GLYCERIN is in the library (seed): linked");
    ok(/linked/.test(pill("AQUA / WATER / EAU").cls) || /inci/.test(pill("AQUA / WATER / EAU").cls), "AQUA / WATER / EAU is identified");
    ok(/inci/.test(pill("TRIISOPROPANOLAMINE").cls) && /Official INCI name/.test(pill("TRIISOPROPANOLAMINE").title) && /CosIng id \d+/.test(pill("TRIISOPROPANOLAMINE").title), "an official name not in the library says so, with its CosIng id: " + pill("TRIISOPROPANOLAMINE").title);
    ok(/unknown/.test(pill("PHENOXYETANOL").cls) && /Did you mean PHENOXYETHANOL/.test(pill("PHENOXYETANOL").title), "the typo is flagged with the right spelling");
    ok(/unknown/.test(pill("Glitter Magic Dust").cls) && !/Did you mean/.test(pill("Glitter Magic Dust").title), "a made-up name is flagged, nothing guessed");
    ok(/maybe/.test(pill("CI 16035 / RED 40").cls) && /some shades/.test(pill("CI 16035 / RED 40").title) && !/maybe/.test(pill("GLYCERIN").cls), "May contain chips are marked, the others are not");
    const hint = await page.textContent("#productIngredientsHint");
    ok(/^Detected 9 · /.test(hint) && /2 under "May contain"/.test(hint), "the summary counts them and the May contain group: " + hint.slice(0, 120));
    ok(/7 official INCI names; 2 not recognised/.test(hint), "the summary says 7 official, 2 not recognised");
    if (SHOT) await page.locator("#productIngredientsInput").locator("xpath=ancestor::div[contains(@class,'field')][1]").screenshot({ path: `${SHOT}/inci-parser.png` });

    // one click puts the official spelling in the same place
    await page.click('#productIngredientsHint [data-inci-fix="PHENOXYETANOL"]');
    await page.waitForTimeout(200);
    const fixed = await page.inputValue("#productIngredientsInput");
    ok(fixed.startsWith("AQUA / WATER / EAU, VP/VA COPOLYMER, PHENOXYETHANOL, GLYCERIN") && fixed.includes("May contain: CI 77266"), "Use replaces the typo in place, May contain kept: " + fixed);
    ok(/1 not recognised/.test(await page.textContent("#productIngredientsHint")), "one left to check");

    // removing a chip before the May contain part keeps the group right
    await page.click('#productIngredientPills .ing-pill:has(.ing-pill-name:text-is("Glitter Magic Dust")) .ing-pill-x');
    await page.waitForTimeout(200);
    const after = await page.inputValue("#productIngredientsInput");
    ok(after === "AQUA / WATER / EAU, VP/VA COPOLYMER, PHENOXYETHANOL, GLYCERIN, PEG/PPG-14/4 DIMETHICONE, TRIISOPROPANOLAMINE, May contain: CI 77266 (NANO) / BLACK 2, CI 16035 / RED 40", "removing a chip keeps May contain on the colours: " + after);
    ok(/All are official INCI names/.test(await page.textContent("#productIngredientsHint")), "now all are official INCI names");
    // a library pick joins the main part, before the colours
    await page.fill("#productIngredientSearch", "Talc");
    await page.waitForTimeout(250);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    const picked = await page.inputValue("#productIngredientsInput");
    ok(/TRIISOPROPANOLAMINE, Talc, May contain: CI 77266/.test(picked), "a picked ingredient goes before May contain: " + picked);
    ok(errors.length === 0, "no page errors: " + errors.join(" | "));
} finally { await browser.close(); }

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
