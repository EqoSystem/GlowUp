// "Fill from Open Beauty Facts?" pop-up layout (owner PDF, 4 Dec 2026): headings and field names on one line, the pop-up
// inside the screen at every width, the table scrolls sideways inside the pop-up (never the page), buttons reachable.
// Open Beauty Facts is answered by the test (no real network). SHOT=<folder> saves a screenshot per width.
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const LIST = "Aqua / Water, Cyclopentasiloxane, Dimethicone, Isododecane, Alcohol Denat., Peg-10 Dimethicone, Nylon-12, Silica, "
    + "Butylene Glycol, Disteardimonium Hectorite, Phenoxyethanol, Sodium Chloride, Tocopherol, Glycerin, Aluminum Hydroxide, "
    + "Hdi/Trimethylol Hexyllactone Crosspolymer, Dipentaerythrityl Tetrahydroxystearate/Tetraisostearate, CI 77891, CI 77491";
const OFF_PRODUCT = { status: 1, product: { code: "4800000000017", product_name: "Super Stay Lumi-Matte Foundation", brands: "Testbrand Cosmetics",
    ingredients_text_en: LIST, categories_tags: ["en:foundations"], image_front_url: "https://images.openbeautyfacts.org/x.jpg" } };

async function answerNetwork(ctx) {
    await ctx.route("https://world.openbeautyfacts.org/**", (route) => {
        const url = route.request().url();
        if (url.includes("/api/v2/product/4800000000017")) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(OFF_PRODUCT), headers: { "access-control-allow-origin": "*" } });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ products: [] }), headers: { "access-control-allow-origin": "*" } });
    });
}

const SIZES = process.env.ONE ? [["wide", 1920, 1080]] : [["wide", 1920, 1080], ["laptop", 1280, 800], ["small-laptop", 1024, 700], ["tablet", 768, 1000], ["zoom200", 640, 400], ["phone", 390, 800]];
const shot = process.env.SHOT || "";
const browser = await launch();
try {
    for (const [label, width, height] of SIZES) {
        const { page, ctx, errors, settle } = await openPage(browser, "inv", { width, height, touch: label === "phone" });
        await answerNetwork(ctx);
        await settle(500);
        await page.evaluate(() => document.getElementById("addMenuBtn").click());
        await page.waitForTimeout(200);
        await page.locator(".menu-item, [role=menuitem]").filter({ hasText: "Product" }).first().click();
        await page.waitForSelector("#productForm", { state: "visible" });
        await settle(300);
        // a form that already has values, so every field differs and the comparison window opens
        await page.fill("#productNameInput", "Fit Me Matte Foundation");
        await page.evaluate(() => {
            const set = (id, v) => { const n = document.getElementById(id); n.value = v; n.dispatchEvent(new Event("input", { bubbles: true })); };
            set("productIngredientsInput", "Water, Glycerin, Talc, Dimethicone, Nylon-12, Silica, Mica, Phenoxyethanol, Tocopherol, CI 77491, CI 77492, CI 77499");
            set("productBarcodeInput", "4800000000994");
        });
        await page.fill("#productQuickInput", "4800000000017");
        await page.click("#productQuickFind");
        await page.waitForSelector(".qf-hit [data-fill]", { timeout: 8000 }).catch(() => {});
        if (await page.locator(".qf-hit [data-fill]").count()) await page.locator(".qf-hit [data-fill]").first().click();
        await page.waitForSelector(".qf-compare", { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(400);
        const m = await page.evaluate(() => {
            const box = document.querySelector(".qf-compare");
            if (!box) return null;
            const r = box.getBoundingClientRect();
            const lineOf = (el) => parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3;
            // one line = the text's own height is at most 1.6 lines (a "differs" note under it is a second line on purpose)
            const textLines = (el) => { const range = document.createRange(); const node = el.firstChild; if (!node) return 0; range.selectNodeContents(node); return range.getClientRects().length; };
            const heads = Array.from(box.querySelectorAll("thead th")).filter((th) => th.offsetParent).map((th) => ({ text: th.textContent, lines: textLines(th) }));
            const fields = Array.from(box.querySelectorAll("tbody th[scope=row]")).map((th) => ({ text: th.firstChild.textContent, lines: textLines(th) }));
            const boxes = Array.from(box.querySelectorAll("tbody input[type=checkbox]")).map((cb) => { const c = cb.getBoundingClientRect(), row = cb.closest("tr").querySelector("th").getBoundingClientRect(); return Math.abs(c.top - row.top); });
            const buttons = Array.from(box.querySelectorAll(".modal-actions button")).map((b) => { b.scrollIntoView({ block: "nearest" }); const q = b.getBoundingClientRect(); return q.bottom <= window.innerHeight + 1 && q.top >= -1 && q.right <= window.innerWidth + 1; });
            const wrap = box.querySelector(".qf-table").parentElement;
            return {
                inside: r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= -1 && r.bottom <= window.innerHeight + 1,
                centred: Math.abs((r.left + r.right) / 2 - window.innerWidth / 2) <= 2,
                width: Math.round(r.width), heads, fields, boxes, buttons,
                pageSideways: document.documentElement.scrollWidth > window.innerWidth + 1,
                tableOverflowsBox: wrap.scrollWidth > wrap.clientWidth + 1 && getComputedStyle(wrap).overflowX === "visible",
                scrollsDown: box.scrollHeight <= box.clientHeight + 1 || getComputedStyle(box).overflowY === "auto"
            };
        });
        if (!m) console.log("status:", await page.textContent("#productQuickStatus"));
        ok(!!m, `${label}: the comparison window opens`);
        if (!m) { await ctx.close(); continue; }
        if (shot) { await page.evaluate(() => document.querySelector(".qf-compare").scrollTop = 0); await page.screenshot({ path: `${shot}/obf-${label}.png` }); }
        ok(m.inside, `${label}: the pop-up is inside the screen (${m.width} px wide)`);
        ok(m.centred, `${label}: the pop-up is centred`);
        ok(!m.pageSideways, `${label}: the page does not scroll sideways`);
        ok(!m.tableOverflowsBox, `${label}: the table never pokes out of the pop-up`);
        ok(m.scrollsDown, `${label}: the pop-up scrolls down when it is taller than the screen`);
        ok(m.heads.every((h) => h.lines <= 1), `${label}: column headings on one line (${m.heads.map((h) => h.text + ":" + h.lines).join(", ")})`);
        ok(m.fields.length >= 3 && m.fields.every((f) => f.lines <= 1), `${label}: field names on one line (${m.fields.map((f) => f.text + ":" + f.lines).join(", ")})`);
        ok(m.boxes.every((d) => d <= 12), `${label}: each tick box sits level with its row (${m.boxes.map(Math.round).join(",")})`);
        ok(m.buttons.length === 2 && m.buttons.every(Boolean), `${label}: Cancel and Fill can be reached`);
        // the tick boxes and the buttons still work
        const first = page.locator(".qf-compare tbody input[type=checkbox]").first();
        const was = await first.isChecked();
        await first.click();
        ok((await first.isChecked()) !== was, `${label}: a tick box still toggles`);
        await page.locator('.qf-compare [data-act="ok"]').click();
        ok(!(await page.locator(".qf-compare").count()), `${label}: Fill closes the pop-up`);
        ok(errors.filter((e) => !/Failed to load resource/.test(e)).length === 0, `${label}: no page errors (${errors.join(" | ").slice(0, 200)})`);
        await ctx.close();
    }
} finally {
    await browser.close();
}
console.log(`${checks - failed}/${checks} checks passed`);
process.exit(failed === 0 ? 0 : 1);
