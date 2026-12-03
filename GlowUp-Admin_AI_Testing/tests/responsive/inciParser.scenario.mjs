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
    await page.waitForFunction(() => document.querySelector("#productIngredientPills .ing-pill.unknown"), null, { timeout: 8000 }).catch(() => { });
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
    // QA 2 Dec 2026 (owner): green = in the Curator, no pencil; red = to check, with a pencil; one short summary line
    const has = (name, cls) => pill(name).cls.split(" ").includes(cls);
    ok(has("GLYCERIN", "ok") && has("PHENOXYETANOL", "bad") && has("TRIISOPROPANOLAMINE", "bad"), "green for the Curator, red for the rest");
    ok(await page.locator("#productIngredientPills .ing-pill.ok .ing-pill-edit").count() === 0, "no pencil on a green chip");
    ok(await page.locator("#productIngredientPills .ing-pill.bad").count() === await page.locator("#productIngredientPills .ing-pill.bad .ing-pill-edit").count(), "a pencil on every red chip");
    const hint = await page.textContent("#productIngredientsHint");
    ok(/^9 ingredients, \d+ recognised, \d+ to check$/.test(hint), "no visible summary; the counts are for screen readers only: " + hint);
    if (SHOT) await page.locator("#productIngredientsInput").locator("xpath=ancestor::div[contains(@class,'field')][1]").screenshot({ path: `${SHOT}/inci-parser.png` });

    // Escape in the pencil box cancels the edit and leaves the form open
    const chip = (name) => `#productIngredientPills .ing-pill:has(.ing-pill-name:text-is("${name}"))`;
    await page.click(`${chip("PHENOXYETANOL")} .ing-pill-edit`);
    await page.waitForSelector("#productIngredientPills .ing-pill-input");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    ok(await page.isVisible("#productForm") && await page.locator(chip("PHENOXYETANOL")).count() === 1, "Escape cancels the edit, the form stays open");
    // the pencil offers the official spelling; picking it puts it in the same place
    await page.click(`${chip("PHENOXYETANOL")} .ing-pill-edit`);
    await page.waitForSelector("#productIngredientPills .ing-pop-opt.suggest");
    if (SHOT) await page.locator("#productIngredientPills").screenshot({ path: `${SHOT}/inci-pencil.png` });
    await page.click("#productIngredientPills .ing-pop-opt.suggest");
    await page.waitForTimeout(200);
    const fixed = await page.inputValue("#productIngredientsInput");
    ok(fixed.startsWith("AQUA / WATER / EAU, VP/VA COPOLYMER, PHENOXYETHANOL, GLYCERIN") && fixed.includes("May contain: CI 77266"), "the suggestion replaces the typo in place, May contain kept: " + fixed);
    ok(await page.locator("#productIngredientPills .ing-pill.unknown").count() === 1, "one misspelt name left");
    // typing a name already listed removes the chip instead of listing it twice
    await page.click(`${chip("TRIISOPROPANOLAMINE")} .ing-pill-edit`);
    await page.fill("#productIngredientPills .ing-pill-input", "glycerin");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    const once = await page.inputValue("#productIngredientsInput");
    ok((once.match(/glycerin/gi) || []).length === 1 && !/TRIISOPROPANOLAMINE/.test(once), "no duplicate after an edit: " + once);
    // put it back for the checks below
    await page.evaluate(() => { const b = document.getElementById("productIngredientsInput"); b.value = b.value.replace("GLYCERIN, ", "GLYCERIN, ").replace("PEG/PPG-14/4 DIMETHICONE", "PEG/PPG-14/4 DIMETHICONE, TRIISOPROPANOLAMINE"); b.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.waitForTimeout(150);

    // removing a chip before the May contain part keeps the group right
    await page.click('#productIngredientPills .ing-pill:has(.ing-pill-name:text-is("Glitter Magic Dust")) .ing-pill-x');
    await page.waitForTimeout(200);
    const after = await page.inputValue("#productIngredientsInput");
    ok(after === "AQUA / WATER / EAU, VP/VA COPOLYMER, PHENOXYETHANOL, GLYCERIN, PEG/PPG-14/4 DIMETHICONE, TRIISOPROPANOLAMINE, May contain: CI 77266 (NANO) / BLACK 2, CI 16035 / RED 40", "removing a chip keeps May contain on the colours: " + after);
    ok(await page.locator("#productIngredientPills .ing-pill.unknown").count() === 0, "now all are official INCI names");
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
