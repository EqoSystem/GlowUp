// Phase 4 (29 Nov 2026, panel revision: "ingredients should come from an API"), in the browser with the mock database:
// a NEW ingredient fills itself from PubChem and the EU CosIng index when the admin leaves the name box; an everyday name is
// matched to the official INCI name through PubChem's other names; the same ingredient already in the library is flagged.
// PubChem and the CosIng index (api/source-link.js) are answered by the test. Run: node tests/responsive/cosingFill.scenario.mjs
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const GLYCERIN = { inci: "GLYCERIN", cas: "56-81-5", ec: "200-289-5", ref: "34040", statement: "", page: "https://cosingchecker.com/ingredients/34040-glycerin/", exact: true,
    functions: ["DENATURANT", "HUMECTANT", "ORAL CARE", "SKIN CONDITIONING"], names: ["Glycerine", "Glycerol", "Glycyl Alcohol"], restriction: "" };

const browser = await launch();
try {
    const { page, errors, settle } = await openPage(browser, "cur", { width: 1100, height: 800 });
    await settle(400);
    const asked = [];
    await page.route("**/api/source-link", (route) => {
        const body = route.request().postDataJSON();
        asked.push(body.name);
        const results = String(body.name).toLowerCase() === "glycerin" ? [GLYCERIN] : [];
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results, attribution: "Data: CosIng Checker (CC BY 4.0)" }) });
    });
    await page.route("https://pubchem.ncbi.nlm.nih.gov/rest/**", (route) => {
        const url = route.request().url();
        if (/Glycerine\/synonyms/i.test(url)) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
            body: JSON.stringify({ InformationList: { Information: [{ CID: 753, Synonym: ["glycerine", "glycerin", "glycerol", "1,2,3-propanetriol"] }] } }) });
        return route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" });
    });

    // the duplicates line shows ONLY when there are duplicates: none in the clean library
    ok(!/more than one entry/.test(await page.textContent("body")), "no duplicates line for a clean library");

    await page.click("#addIngredientBtn");
    await page.waitForSelector("#addIngredientForm", { state: "visible" });
    await page.fill("#ingredientNameInput", "Glycerine");
    await page.focus("#ingredientDescInput");                                   // leaving the name box for another box
    await page.waitForFunction(() => /EU CosIng: GLYCERIN/.test(document.getElementById("ingredientQuickStatus").textContent), null, { timeout: 8000 }).catch(() => {});
    const status = await page.textContent("#ingredientQuickStatus");
    ok(/EU CosIng: GLYCERIN \(found through "glycerin"\)/.test(status), "the official INCI name is found through PubChem's other name: " + status);
    ok(asked[0] === "Glycerine" && asked.includes("glycerin"), "the typed name is asked first, then PubChem's: " + JSON.stringify(asked));
    const aliases = await page.inputValue("#ingredientAliasesInput");
    ok(/^Glycerin, /.test(aliases) && /Glycerol/.test(aliases) && !/^Glycerine|, Glycerine,/.test(aliases), "Also known as: the INCI name first, CosIng's names, not the typed one: " + aliases);
    ok(await page.inputValue("#ingredientPurposeInput") === "Humectant, skin conditioning", "Purpose from the CosIng functions (denaturant and oral care left out)");
    ok(await page.isVisible("#ingredientNameClash") && /Already in the library: "Glycerin"/.test(await page.textContent("#ingredientNameClash")), "the Glycerin already in the library is flagged");
    const use = page.locator("#ingredientQuickStatus .qf-use-inci");
    ok(await use.count() === 1 && (await use.textContent()) === "Use Glycerin", "a button offers the official name");

    await use.click();
    ok(await page.inputValue("#ingredientNameInput") === "Glycerin", "the official name becomes the name");
    ok(/^Glycerine, /.test(await page.inputValue("#ingredientAliasesInput")), "what was typed is kept first under Also known as");
    const before = asked.length;
    await page.focus("#ingredientDescInput");
    await page.waitForTimeout(300);
    ok(asked.length === before, "leaving the box again does not ask again for the same name");

    // a name the index does not know
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const discard = page.locator("button", { hasText: "Discard" });
    if (await discard.count()) { await discard.first().click(); await page.waitForTimeout(200); }
    await page.click("#addIngredientBtn");
    await page.waitForSelector("#addIngredientForm", { state: "visible" });
    await page.fill("#ingredientNameInput", "Zzznotreal");
    await page.focus("#ingredientDescInput");
    await page.waitForFunction(() => /not an INCI name/.test(document.getElementById("ingredientQuickStatus").textContent), null, { timeout: 8000 }).catch(() => {});
    ok(/"Zzznotreal" is not an INCI name in the EU CosIng index/.test(await page.textContent("#ingredientQuickStatus")), "an unknown name is reported, nothing guessed");
    ok(await page.inputValue("#ingredientPurposeInput") === "" || !/Humectant/.test(await page.inputValue("#ingredientPurposeInput")), "no CosIng purpose for an unknown name");
    ok(await page.locator("#ingredientQuickStatus .qf-use-inci").count() === 0, "no official name to offer");
    const real = errors.filter((e) => !/status of 404/.test(e));              // PubChem's "no such name" is a 404 the browser logs
    ok(real.length === 0, "no page errors: " + real.join(" | "));

    // ...and it does show once the library holds the same ingredient twice
    const second = await openPage(browser, "cur", { width: 1100, height: 800, go: false });
    await second.ctx.addInitScript(() => {
        const seed = window.__SEED;
        if (seed && seed.ingredients) seed.ingredients.dupGlycerin = { ...seed.ingredients[Object.keys(seed.ingredients).find((k) => seed.ingredients[k].name === "Glycerin")], name: "Glycerin" };
    });
    await second.page.goto(second.url, { waitUntil: "load" });
    await second.page.waitForTimeout(1200);
    const body = await second.page.textContent("body");
    ok(/1 ingredient has more than one entry/.test(body), "the duplicates line appears when an ingredient is there twice");
    ok(await second.page.locator("button", { hasText: "Clean up" }).count() >= 1, "with its Clean up button");
    await second.ctx.close();
} finally { await browser.close(); }

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
