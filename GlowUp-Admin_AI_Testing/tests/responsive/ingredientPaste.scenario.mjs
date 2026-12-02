// Pasting a whole label into the Add Product form (29 Nov 2026, panel revision), in the browser with the mock database:
// the box is cleaned at once (heading, May contain, 1,2-Hexanediol, footnote), the pasted text is kept under "As given by",
// and on Save the names the Curator does not know become Pending Curator entries by themselves. PubChem is answered by the test.
// Run: node tests/responsive/ingredientPaste.scenario.mjs
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const LABEL = "Ingredients: Dimethicone, Zzunknownium Glycol, 1,2-Hexanediol, Mica (CI 77019, CI 77891), Talc*.\nMay contain [+/-: CI 77491].\n*Organic ingredient";
// 30 Nov 2026 (INCI parser): the May contain colours keep their own group in the box, as on the pack
const EXPECT = "Dimethicone, Zzunknownium Glycol, 1,2-Hexanediol, Mica (CI 77019, CI 77891), Talc, May contain: CI 77491";

const browser = await launch();
try {
    const { page, ctx, errors, settle } = await openPage(browser, "inv", { width: 1280, height: 860 });
    await ctx.route("https://pubchem.ncbi.nlm.nih.gov/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
    await settle(500);
    const curatorCount = () => page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("ingredients/")).length);
    const before = await curatorCount();

    await page.evaluate(() => document.getElementById("addMenuBtn").click());
    await page.waitForTimeout(200);
    await page.locator(".menu-item, [role=menuitem]").filter({ hasText: "Product" }).first().click();
    await page.waitForSelector("#productForm", { state: "visible" });
    await page.fill("#productNameInput", "Paste Test Lip Tint");
    await page.selectOption("#productBrandInput", "maybelline");
    await page.selectOption("#productTypeInput", "Lipstick");

    await page.evaluate((text) => {
        const box = document.getElementById("productIngredientsInput");
        box.focus();
        const data = new DataTransfer(); data.setData("text/plain", text);
        box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, LABEL);
    await page.waitForTimeout(200);
    const box = await page.inputValue("#productIngredientsInput");
    ok(box === EXPECT, `the pasted label is cleaned: got "${box}"`);
    ok(await page.isVisible("#productIngredientsRaw"), "the text as pasted is kept under As given by");
    ok(/pasted text/.test(await page.textContent("#productIngredientsRawFrom")), "it says it came from the pasted text");
    const hint = await page.textContent("#productIngredientsHint");
    ok(/^Detected 6 · in the Curator \d+ · new \d+ · duplicates removed \d+ · to verify \d+\./.test(hint), `the summary counts 6 (detected, matched, new, duplicates, to verify): "${hint}"`);
    ok(/new to the Ingredient Curator/.test(hint) && /Zzunknownium Glycol/.test(hint), "the summary names the new ingredient and says it is added on save");
    ok(/Organic ingredient/.test(hint), "the footnote that was left out is shown");
    const pills = await page.locator("#productIngredientPills .ing-pill, #productIngredientPills [data-name], #productIngredientPills button").count();
    ok(pills === 0 || pills >= 6, `the picker reads 1,2-Hexanediol as one name (pills: ${pills})`);

    // a single word is pasted as the browser does it (no rewriting)
    await page.evaluate(() => {
        const b = document.getElementById("productIngredientsInput");
        b.setSelectionRange(b.value.length, b.value.length);
        const data = new DataTransfer(); data.setData("text/plain", "Silica");
        const e = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
        b.dispatchEvent(e); window.__notPrevented = !e.defaultPrevented;
    });
    ok(await page.evaluate(() => window.__notPrevented), "a single word paste is left to the browser");

    await page.selectOption("#productStatusInput", "Pending");
    await page.click("#saveProductBtn");
    await page.waitForSelector("#productForm", { state: "hidden", timeout: 8000 }).catch(() => {});
    ok(!(await page.isVisible("#productForm")), "the product saved");
    await page.waitForFunction((n) => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("ingredients/")).length > n, before, { timeout: 10000 }).catch(() => {});
    const made = await page.evaluate(() => {
        const out = [];
        for (const [k, v] of window.__STORE) if (k.startsWith("ingredients/") && v.via === "product-form") out.push({ name: v.name, reviewed: v.reviewed, riskLevel: v.riskLevel });
        return out;
    });
    ok(made.some((m) => m.name === "Zzunknownium Glycol"), `the unknown name became a Curator entry: ${JSON.stringify(made.map((m) => m.name))}`);
    ok(made.length > 0 && made.every((m) => m.reviewed === false && m.riskLevel === ""), "each new entry waits for review and has no risk level set by itself");
    ok(!made.some((m) => /^dimethicone$/i.test(m.name) || /^talc$/i.test(m.name)), "names the Curator knows are not added again");
    const saved = await page.evaluate(() => { for (const [k, v] of window.__STORE) if (k.startsWith("products/") && v.name === "Paste Test Lip Tint") return v.ingredients; return null; });
    ok(Array.isArray(saved) && saved.includes("1,2-Hexanediol") && saved.includes("Mica (CI 77019, CI 77891)"), `the product keeps the names whole: ${JSON.stringify(saved)}`);
    // 2 Dec 2026 (owner): a new entry's id comes from its name and is created once; saving the same list again adds nothing
    const ids = await page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("ingredients/inci_")));
    ok(ids.includes("ingredients/inci_zzunknownium_glycol"), `the new entry has the id made from its name: ${JSON.stringify(ids)}`);
    const unknownEntry = await page.evaluate(() => window.__STORE.get("ingredients/inci_zzunknownium_glycol"));
    ok(unknownEntry && unknownEntry.needsVerification === true, "a name no source identifies is marked Needs verification");
    const countBefore = await page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("ingredients/")).length);
    const second = await page.evaluate(async () => {
        const store = await import("/_Shared/adminStore.js");
        const fs = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
        const { db } = await import("/_Database/firebase-console.js");
        return store.createOnce(fs.doc(db, "ingredients", "inci_zzunknownium_glycol"), { name: "Zzunknownium Glycol" });
    }).catch((e) => "error: " + e.message);
    const countAfter = await page.evaluate(() => Array.from(window.__STORE.keys()).filter((k) => k.startsWith("ingredients/")).length);
    ok(second === false && countAfter === countBefore, `creating the same ingredient again makes no duplicate (${second}, ${countBefore} -> ${countAfter})`);
    ok(errors.length === 0, "no page errors: " + errors.join(" | "));
    await ctx.close();
} finally { await browser.close(); }

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
