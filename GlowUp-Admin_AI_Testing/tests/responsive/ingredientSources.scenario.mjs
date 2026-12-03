// Ingredient Curator Add window: ONE "Find and import" box (owner, 3 Dec 2026; was Manual | Search INCI | From URL on 2 Dec).
// A link imports from that page, anything else searches the INCI list; picking a result fills the INCI name and the
// classification; picking another result replaces the automatic classification but keeps one the admin chose; "Fill from
// the name" is greyed out with "All boxes are filled." when every box it fills has text, and Enter in the name still fills.
// Runs against this rig's mock Firebase: `node ingredientSources.scenario.mjs`. The CosIng index and PubChem are answered
// by the test (nothing found), so only the INCI list that ships with the site and GlowUp's own rules fill the boxes.
import { launch, openPage } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
// search, wait for the NEW results (not the last search's), and pick the row whose name matches
async function pick(page, typed, row) {
    await page.fill("#inciSearchInput", typed);
    await page.waitForFunction((re) => [...document.querySelectorAll("#inciSearchResults li .inci-name")].some((n) => new RegExp(re, "i").test(n.textContent.trim())), row.source, { timeout: 8000 });
    await page.locator("#inciSearchResults li").filter({ has: page.locator(".inci-name", { hasText: row }) }).first().locator("button").click();
    await page.waitForFunction(() => !document.getElementById("ingredientQuickBtn").textContent.includes("Looking up"), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(300);
}
const browser = await launch();
try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
        const { page, errors, settle } = await openPage(browser, "cur", { width, height });
        await settle(1200);
        // the CosIng index knows two ingredients (their functions are what the classification is chosen from)
        const COSING = {
            ultramarines: { inci: "ULTRAMARINES", page: "https://cosingchecker.com/ingredients/80486-ultramarines/", exact: true, functions: ["COSMETIC COLORANT"], names: [], restriction: "" },
            propanediol: { inci: "PROPANEDIOL", page: "https://cosingchecker.com/ingredients/propanediol/", exact: true, functions: ["HUMECTANT", "SOLVENT"], names: [], restriction: "" }
        };
        await page.route("**/api/source-link", (route) => {
            const hit = COSING[String(route.request().postDataJSON().name || "").toLowerCase()];
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: hit ? [hit] : [] }) });
        });
        await page.route("https://pubchem.ncbi.nlm.nih.gov/**", (route) => route.fulfill({ status: 404, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" }));
        ok(await page.locator("#curSiPanel").count() === 1, `${width}px: the Search and import panel is there (3 Dec 2026)`);
        ok(await page.locator("#importUrlPageBtn").count() === 0, `${width}px: no Import from URL button in the page header`);

        await page.click("#addIngredientBtn");
        await page.waitForSelector("#addIngredientModal #inciSearchInput", { state: "visible", timeout: 4000 });
        ok(await page.locator("#ingFill [data-fill], #ingFill .segmented").count() === 0, `${width}px: no Manual / Search INCI / From URL buttons`);
        ok(await page.getAttribute("#inciSearchInput", "placeholder") === "Ingredient name or page link", `${width}px: the one box asks for a name or a link`);
        ok((await page.textContent("#ingredientFindBtn")).trim() === "Find Ingredient", `${width}px: the button says Find Ingredient`);
        ok(await page.isVisible("#ingredientNameInput") && await page.isVisible("#ingredientClassInput, #ingredientClassInput + .combo-btn, .combo-btn"), `${width}px: INCI name and classification are there without a Manual mode`);
        // the INCI name and classification come right after the find box
        const order = await page.evaluate(() => { const f = document.getElementById("ingFill").getBoundingClientRect(), n = document.getElementById("ingredientNameInput").getBoundingClientRect(); return n.top > f.bottom && n.top - f.bottom < 220; });
        ok(order, `${width}px: the INCI name sits right under the find box`);

        // a link from a site that is not supported is refused with a reason (the link route)
        await page.fill("#inciSearchInput", "https://incidecoder.com/ingredients/niacinamide");
        ok(/Press Find Ingredient/.test(await page.textContent("#inciSearchSay")), `${width}px: a link waits for Find Ingredient`);
        await page.click("#ingredientFindBtn");
        ok(/cannot be imported/.test(await page.textContent("#inciSearchSay")), `${width}px: an unsupported site is refused with a reason`);

        // a name searches the INCI list (the search route)
        await page.fill("#inciSearchInput", "glycer");
        await page.waitForSelector("#inciSearchResults li", { timeout: 6000 });
        const rows = await page.locator("#inciSearchResults li").count();
        ok(rows >= 8, `${width}px: typing lists matching INCI names (${rows})`);
        ok(await page.locator('#inciSearchResults button:has-text("Review/Edit")').count() === rows, `${width}px: every result has Add to (or Open to) Review/Edit`);
        ok(await page.evaluate(() => { const l = document.getElementById("inciSearchResults"); return l.scrollWidth <= l.clientWidth + 1; }), `${width}px: the results do not poke out sideways`);

        // picking a result fills the INCI name and the classification in one go
        await pick(page, "ultramarines", /^Ultramarines$/);
        const first = await page.evaluate(() => ({ name: document.getElementById("ingredientNameInput").value, cls: document.getElementById("ingredientClassInput").value, auto: document.getElementById("ingredientClassInput").dataset.auto || "", purpose: document.getElementById("ingredientPurposeInput").value }));
        ok(/^Ultramarines$/i.test(first.name), `${width}px: the picked INCI name is filled (${first.name})`);
        ok(/colo/.test(first.cls) && first.auto === "1", `${width}px: its classification is filled by itself and marked automatic (${first.cls}, auto=${first.auto})`);
        ok(await page.locator("#inciSearchResults li.picked").count() === 1, `${width}px: the results stay listed, the picked one marked`);

        // another result before saving: the automatic classification (and purpose) of the first one do not stay
        await pick(page, "propanediol", /^Propanediol$/);
        const second = await page.evaluate(() => ({ name: document.getElementById("ingredientNameInput").value, cls: document.getElementById("ingredientClassInput").value, purpose: document.getElementById("ingredientPurposeInput").value }));
        ok(/^Propanediol$/i.test(second.name), `${width}px: the name is the newly picked one (${second.name})`);
        ok(second.cls !== first.cls && second.cls === "solvent", `${width}px: the first result's automatic classification is replaced by the new one's (${first.cls} -> ${second.cls || "Choose a classification"})`);
        ok(first.purpose && second.purpose !== first.purpose, `${width}px: nor is its automatic purpose kept (${first.purpose} -> ${second.purpose})`);

        // a classification the admin chose is kept when another result is picked
        await page.evaluate(() => { const s = document.getElementById("ingredientClassInput"); s.value = "other"; s.dispatchEvent(new Event("change", { bubbles: true })); });
        await pick(page, "ultramarines", /^Ultramarines$/);
        const third = await page.evaluate(() => ({ cls: document.getElementById("ingredientClassInput").value, auto: document.getElementById("ingredientClassInput").dataset.auto || "" }));
        ok(third.cls === "other" && third.auto === "", `${width}px: the admin's own classification is kept (${third.cls}, auto=${third.auto})`);

        // Fill from the name: greyed out with "All boxes are filled." when every box it fills has text, clickable when one is empty
        const state = () => page.evaluate(() => ({ disabled: document.getElementById("ingredientQuickBtn").disabled, full: !document.getElementById("ingredientQuickFull").hidden, visible: !!document.getElementById("ingredientQuickBtn").offsetParent }));
        for (const [id, text] of [["#ingredientAliasesInput", "Iron oxides"], ["#ingredientPurposeInput", "Colourant"], ["#ingredientDescInput", "Gives colour."]]) if (!(await page.inputValue(id))) await page.fill(id, text);
        let s = await state();
        ok(s.disabled && s.full && s.visible, `${width}px: all boxes filled: the button is greyed out, still shown, and says All boxes are filled (${JSON.stringify(s)})`);
        ok(await page.getAttribute("#ingredientQuickBtn", "title") === null && await page.getAttribute("#ingredientQuickBtn", "data-tip") === null, `${width}px: no hover label on the greyed button`);
        const before = await page.textContent("#ingredientQuickStatus");
        await page.fill("#ingredientNameInput", "Ultramarine Blue");
        s = await state();
        ok(s.disabled, `${width}px: changing the name keeps it greyed while the boxes are filled`);
        await page.press("#ingredientNameInput", "Enter");
        await page.waitForTimeout(800);
        const after = await page.textContent("#ingredientQuickStatus");
        ok(after !== before && /Ultramarine Blue|Nothing new|not an INCI|PubChem/.test(after), `${width}px: Enter in the name still runs the fill (${after.slice(0, 80)})`);
        await page.fill("#ingredientDescInput", "");
        s = await state();
        ok(!s.disabled && !s.full, `${width}px: clearing a box makes the button clickable again`);
        ok((await page.textContent("#ingredientQuickStatus")) === after, `${width}px: the last fill's result line stays`);

        // an ingredient already in the Curator opens its own entry, never a second one
        await page.fill("#inciSearchInput", "glycerin");
        await page.waitForFunction(() => [...document.querySelectorAll("#inciSearchResults li")].some((li) => /^Glycerin/i.test(li.textContent) && /Open to Review\/Edit/.test(li.textContent)), null, { timeout: 8000 }).catch(() => {});
        await page.locator("#inciSearchResults li").filter({ hasText: /Open to Review\/Edit/ }).filter({ has: page.locator(".inci-name", { hasText: /^Glycerin$/i }) }).first().locator("button").click();
        await page.waitForTimeout(500);
        ok((await page.textContent("#modalTitle")).trim() === "Edit Ingredient" && /^Glycerin$/i.test(await page.inputValue("#ingredientNameInput")), `${width}px: an ingredient already in the Curator opens its existing entry`);
        for (const hidden of ["#ingredientChemInput", "#ingredientCautionInput", "#ingredientUsesInput", "#allergenTagsChecks", "#highlightTagsChecks"])
            ok(await page.isHidden(hidden), `${width}px: ${hidden} is not in the panel`);
        ok(await page.locator("#addIngredientModal .src-label").count() === 1, `${width}px: one Source link box (Purpose)`);
        ok(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, `${width}px: no page errors (${errors.join(" | ")})`);
        await page.close();
    }
} finally { await browser.close(); }
console.log(`ingredientSources: ${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
