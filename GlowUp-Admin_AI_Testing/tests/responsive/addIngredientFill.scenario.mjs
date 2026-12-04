// Add Ingredient (owner, 4 Dec 2026): Purpose, its source link and both skin-type groups are hidden in Add (Edit keeps them),
// with no empty gap; picking a found ingredient fills the boxes by itself; the definition is ChEBI's sentence for the SAME
// compound (via PubChem) or stays empty; a classification only comes from official CosIng functions.
// Runs against this rig's mock Firebase: `node addIngredientFill.scenario.mjs`. CosIng and PubChem are answered by the test.
import { launch, openPage } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const COSING = {
    niacinamide: { inci: "NIACINAMIDE", cas: "98-92-0", page: "https://cosingchecker.com/ingredients/niacinamide/", exact: true, functions: ["SKIN CONDITIONING"], names: [], restriction: "" },
    // the same name, but CosIng's CAS is not PubChem's: the texts may be about different substances
    "niacinamide mismatch": { inci: "NIACINAMIDE MISMATCH", cas: "11-11-1", page: "https://cosingchecker.com/ingredients/x/", exact: true, functions: ["SKIN CONDITIONING"], names: [], restriction: "" }
};
const CHEBI = "Nicotinamide is a pyridinecarboxamide that is pyridine in which the hydrogen at position 3 is replaced by a carboxamide group.";
const PUBCHEM_SYN = { InformationList: { Information: [{ CID: 936, Synonym: ["nicotinamide", "niacinamide", "98-92-0", "Vitamin B3"] }] } };
const PUBCHEM_DESC = { InformationList: { Information: [{ CID: 936, Title: "Nicotinamide" },
    { CID: 936, Description: CHEBI + " It has a role as a mouse metabolite.", DescriptionSourceName: "ChEBI", DescriptionURL: "https://www.ebi.ac.uk/chebi/searchId.do?chebiId=CHEBI:17154" }] } };

async function pick(page, typed, row) {
    await page.fill("#inciSearchInput", typed);
    await page.waitForFunction((re) => [...document.querySelectorAll("#inciSearchResults li .inci-name")].some((n) => new RegExp(re, "i").test(n.textContent.trim())), row.source, { timeout: 8000 });
    await page.locator("#inciSearchResults li").filter({ has: page.locator(".inci-name", { hasText: row }) }).first().locator("button").click();
    await page.waitForFunction(() => !document.getElementById("ingredientQuickBtn").textContent.includes("Looking up"), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
}

const browser = await launch();
try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
        const { page, errors, settle } = await openPage(browser, "cur", { width, height });
        await settle(1200);
        await page.route("**/api/source-link", (route) => {
            const hit = COSING[String(route.request().postDataJSON().name || "").toLowerCase()];
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: hit ? [hit] : [] }) });
        });
        await page.route("https://pubchem.ncbi.nlm.nih.gov/**", (route) => {
            const url = decodeURIComponent(route.request().url()).toLowerCase();
            const known = /\/name\/niacinamide( mismatch)?\//.test(url);
            const body = !known ? null : url.includes("/synonyms/") ? PUBCHEM_SYN : url.includes("/description/") ? PUBCHEM_DESC : null;
            return route.fulfill({ status: body ? 200 : 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body || {}) });
        });

        await page.click("#addIngredientBtn");
        await page.waitForSelector("#addIngredientModal #inciSearchInput", { state: "visible", timeout: 4000 });
        const vis = async (sel) => page.isVisible(sel);
        ok(!(await vis("#ingredientPurposeInput")) && !(await vis("#ingredientPurposeInputSource")), `${width}px: Add has no Purpose and no Purpose source link`);
        ok(!(await vis("#skinTypesFit")) && !(await vis("details.good-fit")), `${width}px: Add has no Caution for / Good for skin types`);
        ok(!(await vis("#ingredientSourceCount")), `${width}px: no "Sources: x of y fields" chip in Add (it counted Purpose's source)`);
        ok(await vis("#ingredientNameInput") && await vis("#ingredientDescInput") && await vis("#ingredientAliasesInput") && await vis("#ingredientSourcesInput"), `${width}px: INCI name, definition, Also known as and Reference links stay`);
        // no empty space where Purpose was: the definition follows the name/classification row like any two rows
        const gap = await page.evaluate(() => {
            const fieldOf = (id) => document.getElementById(id).closest(".field");
            const above = Math.max(fieldOf("ingredientNameInput").getBoundingClientRect().bottom, fieldOf("ingredientClassInput").getBoundingClientRect().bottom);
            const rowGap = parseFloat(getComputedStyle(fieldOf("ingredientDescInput").parentElement).rowGap) || 0;
            return { gap: fieldOf("ingredientDescInput").getBoundingClientRect().top - above, rowGap };
        });
        ok(gap.gap >= 0 && gap.gap <= gap.rowGap + 2, `${width}px: no gap where Purpose was (${Math.round(gap.gap)} px, row gap ${gap.rowGap} px)`);

        // a sourced ingredient: every box fills by itself after picking the result (no second button)
        await pick(page, "niacinamide", /^niacinamide$/i);
        ok(/^niacinamide$/i.test(await page.inputValue("#ingredientNameInput")), `${width}px: picking fills the INCI name`);
        ok(await page.inputValue("#ingredientDescInput") === CHEBI, `${width}px: the definition is ChEBI's first sentence, nothing made up`);
        ok((await page.inputValue("#ingredientSourcesInput")).includes("ChEBI via PubChem | https://www.ebi.ac.uk/chebi/"), `${width}px: the definition's source is under Reference links`);
        ok(/vitamin b3/i.test(await page.inputValue("#ingredientAliasesInput")), `${width}px: Also known as is filled from PubChem`);
        ok(await page.inputValue("#ingredientPurposeInput") !== "", `${width}px: the hidden Purpose is still filled for the app (CosIng functions)`);
        ok(await page.isEditable("#ingredientDescInput") && await page.isEditable("#ingredientAliasesInput"), `${width}px: the filled boxes stay editable`);

        // nothing found anywhere: nothing is made up
        await pick(page, "bacillus", /^bacillus$/i);
        ok(await page.inputValue("#ingredientDescInput") === "", `${width}px: Bacillus (not in PubChem) leaves the definition empty`);
        ok(await page.inputValue("#ingredientClassInput") === "", `${width}px: no classification without official CosIng functions`);
        ok(!(await page.inputValue("#ingredientSourcesInput")).includes("ChEBI"), `${width}px: the last pick's definition source was taken back`);
        ok(/No sourced definition was found/.test(await page.textContent("#ingredientQuickStatus")), `${width}px: the status says to type a definition`);

        // Edit still shows the four (Glycerin is already in the Curator: picking it opens its entry)
        await pick(page, "glycerin", /^glycerin$/i);
        ok((await page.textContent("#modalTitle")).trim() === "Edit Ingredient", `${width}px: an ingredient already in the Curator opens Edit`);
        ok(await vis("#ingredientPurposeInput") && await vis("#skinTypesFit") && await vis("details.good-fit") && await vis("#ingredientSourceCount"), `${width}px: Edit still shows Purpose, both skin-type groups and the sources chip`);

        ok(errors.filter((e) => !/404|ERR_FAILED/.test(e)).length === 0, `${width}px: no page errors ${errors.join("; ")}`);
        await page.context().close();
    }

    {   // the CAS numbers disagree: the PubChem text may be another substance, so the definition stays empty
        const { page, settle } = await openPage(browser, "cur", { width: 1100, height: 800 });
        await settle(800);
        await page.route("**/api/source-link", (route) => {
            const hit = COSING[String(route.request().postDataJSON().name || "").toLowerCase()];
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: hit ? [hit] : [] }) });
        });
        await page.route("https://pubchem.ncbi.nlm.nih.gov/**", (route) => {
            const url = decodeURIComponent(route.request().url()).toLowerCase();
            const body = url.includes("/synonyms/") ? PUBCHEM_SYN : url.includes("/description/") ? PUBCHEM_DESC : null;
            return route.fulfill({ status: body ? 200 : 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body || {}) });
        });
        await page.click("#addIngredientBtn");
        await page.waitForSelector("#ingredientNameInput", { state: "visible" });
        await page.fill("#ingredientNameInput", "Niacinamide Mismatch");
        await page.click("#ingredientQuickBtn");
        await page.waitForFunction(() => !document.getElementById("ingredientQuickBtn").textContent.includes("Looking up"), null, { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(400);
        ok(await page.inputValue("#ingredientDescInput") === "", "CosIng and PubChem CAS differ: no definition is taken");
        await page.context().close();
    }
} finally { await browser.close(); }
console.log(failed ? `${failed} FAILED  (checks made: ${checks})` : `ALL PASSED  (checks made: ${checks})`);
process.exit(failed ? 1 : 0);
