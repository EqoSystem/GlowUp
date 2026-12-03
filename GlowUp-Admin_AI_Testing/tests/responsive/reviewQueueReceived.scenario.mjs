// Review queue "Received" (owner QA, 3 Dec 2026): every row shows when it arrived, from its saved time, in Philippine time
// ("3 Dec 2026, 8:36 AM"), or "Not recorded"; newest first; on a phone the time sits under the product name instead.
import { launch, openPage } from "./harness.mjs";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
const WHEN = /^\d{1,2} [A-Z][a-z]{2} \d{4}, \d{1,2}:\d{2} (AM|PM)$/;

const browser = await launch();
try {
    for (const width of [1440, 390]) {
        const { page, errors, settle } = await openPage(browser, "inv", { width, height: 900 });
        await settle(900);

        // the formatter: Philippine time whatever the computer's zone, and nothing made up for a missing time
        const fmt = await page.evaluate(async () => {
            const m = await import(new URL("../_Shared/adminCommon.js", location.href).href);
            return { known: m.formatManila(Date.UTC(2026, 11, 3, 0, 36) / 1000), none: m.formatManila(0), bad: m.formatManila(null) };
        });
        ok(fmt.known === "3 Dec 2026, 8:36 AM", `${width}px: 00:36 UTC shows as 8:36 AM Philippine time (${fmt.known})`);
        ok(fmt.none === "" && fmt.bad === "", `${width}px: no saved time gives no date`);

        const head = await page.$$eval("#rqPanel thead th", (ths) => ths.map((t) => t.textContent.trim()));
        ok(head[0] === "Product" && head[1] === "Received", `${width}px: Received is beside Product (${head.slice(0, 3).join(", ")})`);

        const rows = await page.$$eval("#rqBody tr[data-rq]", (trs) => trs.map((tr) => {
            const cell = tr.querySelector("td.rq-when"), line = tr.querySelector(".rq-when-line");
            return { cell: cell ? cell.textContent.trim() : null, cellShown: !!cell && getComputedStyle(cell).display !== "none",
                line: line ? line.textContent.trim() : null, lineShown: !!line && getComputedStyle(line).display !== "none", cols: tr.children.length };
        }));
        ok(rows.length > 0, `${width}px: the queue has rows (${rows.length})`);
        ok(rows.every((r) => r.cols === 8), `${width}px: every row has 8 cells`);
        ok(rows.every((r) => WHEN.test(r.cell) || r.cell === "Not recorded"), `${width}px: every row has a date or "Not recorded": ` + rows.map((r) => r.cell).join(" | "));
        ok(rows.every((r) => r.line === "Received " + r.cell), `${width}px: the phone line says the same time`);
        if (width > 640) ok(rows.every((r) => r.cellShown && !r.lineShown), `${width}px: wide screen uses the column`);
        else ok(rows.every((r) => !r.cellShown && r.lineShown), `${width}px: phone shows the time under the name, no column`);

        await settle(900);
        const by = await page.$$eval("#rqBody tr[data-rq]", (trs) => trs.map((tr) => { const cell = tr.querySelector("td.rq-by"), line = tr.querySelector(".rq-by-line"); return { cell: cell.textContent.trim(), line: line.textContent.trim(), cellShown: getComputedStyle(cell).display !== "none", lineShown: getComputedStyle(line).display !== "none" }; }));
        ok(head[2] === "Added by", `${width}px: Added by is after Received (${head.slice(0, 4).join(", ")})`);
        ok(by.every((r) => r.cell && !/@/.test(r.cell) && r.line.startsWith("Added by")), `${width}px: every row says who, no e-mail: ` + by.map((r) => r.cell).join(" | "));
        ok(by.every((r) => width > 640 ? r.cellShown && !r.lineShown : !r.cellShown && r.lineShown), `${width}px: column on wide, line on phone`);
        if (process.env.SHOTS) await page.locator("#rqPanel").screenshot({ path: `${process.env.SHOTS}/inv-queue-${width}.png` });

        // newest first: read the saved times back from the page's own data, in the order shown
        const order = await page.$$eval("#rqBody tr[data-rq]", (trs) => trs.map((tr) => tr.dataset.rq));
        const times = await page.evaluate((keys) => keys.map((k) => {
            const [kind, id] = k.split(":");
            const v = window.__STORE.get((kind === "report" ? "supportReports/" : "products/") + id) || {};
            if (kind === "report") return Number(v.createdAtUnix) || 0;
            const c = v.createdAt; return c && typeof c.toMillis === "function" ? Math.floor(c.toMillis() / 1000) : c && c.seconds ? c.seconds : Number(v.addedAtUnix) || 0;
        }), order);
        ok(times.every((t, i) => i === 0 || times[i - 1] >= t), `${width}px: newest first (${times.join(", ")})`);
        ok(order.some((k) => k.startsWith("report:")), `${width}px: the user report is listed with its time`);

        // nothing overlaps or is cut: the table fits its container width, or scrolls inside it as before
        const fits = await page.$eval("#rqPanel .table-container", (box) => box.scrollWidth <= box.clientWidth + 1 || getComputedStyle(box).overflowX !== "visible");
        ok(fits, `${width}px: the table stays inside its box`);
        ok(errors.length === 0, `${width}px: no page errors: ` + errors.slice(0, 3).join(" | "));
        await page.context().close();
    }
} finally { await browser.close(); }
console.log(failed === 0 ? `ALL PASSED  (checks made: ${checks})` : `${failed} FAILED  (checks made: ${checks})`);
process.exit(failed === 0 ? 0 : 1);
