// Ingredient Curator: Manual entry | Search INCI database | Import from URL in the Add window (owner, 2 Dec 2026).
// Runs against this rig's mock Firebase: `node ingredientSources.scenario.mjs`. Outside calls are blocked here, so the live
// look-ups (CosIng index, PubChem) are not part of it; the INCI list ships with the site and is read from it.
import { launch, openPage } from "./harness.mjs";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
const browser = await launch();
try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
        const { page, errors, settle } = await openPage(browser, "cur", { width, height });
        await settle(1200);
        ok(await page.locator("#curSiPanel").count() === 0, `${width}px: no Search and import panel`);
        await page.click("#importUrlPageBtn");
        await page.waitForSelector("#addIngredientModal #importUrlInput", { state: "visible", timeout: 4000 });
        ok(await page.isVisible('#ingFill [data-fill="url"][aria-pressed="true"]'), `${width}px: Import from URL opens the Add window on that tab`);
        await page.fill("#importUrlInput", "https://incidecoder.com/ingredients/niacinamide");
        await page.click("#importUrlBtn");
        ok(/cannot be imported/.test(await page.textContent("#importUrlSay")), `${width}px: an unsupported site is refused with a reason`);
        await page.click('#ingFill [data-fill="search"]');
        await page.fill("#inciSearchInput", "glycer");
        await page.waitForSelector("#inciSearchResults li", { timeout: 6000 });
        const rows = await page.locator("#inciSearchResults li").count();
        ok(rows >= 8, `${width}px: typing lists matching INCI names (${rows})`);
        ok(await page.locator('#inciSearchResults button:has-text("Review/Edit")').count() === rows, `${width}px: every result has Add to (or Open to) Review/Edit`);
        ok(await page.evaluate(() => { const l = document.getElementById("inciSearchResults"); return l.scrollWidth <= l.clientWidth + 1; }), `${width}px: the results do not poke out sideways`);
        await page.click('#ingFill [data-fill="manual"]');
        ok(await page.isHidden("#inciSearchInput") && await page.isVisible("#ingredientNameInput"), `${width}px: Manual entry shows only the form`);
        for (const hidden of ["#ingredientChemInput", "#ingredientCautionInput", "#ingredientUsesInput", "#allergenTagsChecks", "#highlightTagsChecks"])
            ok(await page.isHidden(hidden), `${width}px: ${hidden} is not in the panel`);
        ok(await page.locator("#addIngredientModal .src-label").count() === 1, `${width}px: one Source link box (Purpose)`);
        ok(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, `${width}px: no page errors (${errors.join(" | ")})`);
        await page.close();
    }
} finally { await browser.close(); }
console.log(`ingredientSources: ${checks} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
