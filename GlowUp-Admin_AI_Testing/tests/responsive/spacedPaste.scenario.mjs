// 4 Dec 2026 (owner QA): Maybelline US prints its ingredient list with only spaces between the names. Pasted into the Add
// Product form (mock database), the box gets one name per comma, read with the official INCI names (_Shared/data/inciNames.json).
// Run: node tests/responsive/spacedPaste.scenario.mjs
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const LABEL = "G853331 INGREDIENTS: AQUA / WATER / EAU CYCLOHEXASILOXANE NYLON-12 ISODODECANE ALCOHOL DENAT. CYCLOPENTASILOXANE PEG-10 DIMETHICONE GLYCERIN [+/- MAY CONTAIN / PEUT CONTENIR CI 77891 / TITANIUM DIOXIDE CI 77491, CI 77492 ] F.I.L. D166390/3";
const EXPECT = "AQUA / WATER / EAU, CYCLOHEXASILOXANE, NYLON-12, ISODODECANE, ALCOHOL DENAT, CYCLOPENTASILOXANE, PEG-10 DIMETHICONE, GLYCERIN, May contain: CI 77891 / TITANIUM DIOXIDE, CI 77491, CI 77492";

const browser = await launch();
try {
    const { page, errors, settle } = await openPage(browser, "inv", { width: 1280, height: 860 });
    await settle(500);
    await page.evaluate(() => document.getElementById("addMenuBtn").click());
    await page.waitForTimeout(200);
    await page.locator(".menu-item, [role=menuitem]").filter({ hasText: "Product" }).first().click();
    await page.waitForSelector("#productForm", { state: "visible" });

    // clicking into the box starts loading the INCI names; the paste comes once the file has arrived
    const loaded = page.waitForResponse((r) => r.url().includes("inciNames.json"), { timeout: 8000 }).catch(() => null);
    await page.focus("#productIngredientsInput");
    ok(!!(await loaded), "the INCI names load when the box is clicked into");
    await page.waitForTimeout(300);

    await page.evaluate((text) => {
        const box = document.getElementById("productIngredientsInput");
        const data = new DataTransfer(); data.setData("text/plain", text);
        box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, LABEL);
    await page.waitForTimeout(200);
    const box = await page.inputValue("#productIngredientsInput");
    ok(box === EXPECT, `a list with only spaces is split into names: got "${box}"`);

    // a two-word name pasted on its own is still left to the browser
    await page.evaluate(() => {
        const b = document.getElementById("productIngredientsInput");
        b.setSelectionRange(b.value.length, b.value.length);
        const data = new DataTransfer(); data.setData("text/plain", "TITANIUM DIOXIDE");
        const e = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
        b.dispatchEvent(e); window.__notPrevented = !e.defaultPrevented;
    });
    ok(await page.evaluate(() => window.__notPrevented), "one name pasted on its own is left to the browser");
    ok(errors.length === 0, "no page errors: " + errors.join(" | "));
} finally {
    await browser.close();
}
console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
