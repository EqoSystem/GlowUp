// The Review window's shades turned into hex codes by themselves (owner's rules, 28 Nov 2026).
// Order of trust, and the label each colour carries:
//   "official"       the hex written next to the shade's name on the brand's own page (read by api/product-list.js)
//   "seller swatch"  the Makeup API's swatch of the best matching product
//   "estimate"       a guess by the AI
// Nothing is a measured colour, and nothing is saved until the admin approves.
import { makeupApiUrl, shadeMatches } from "../_Shared/shadeSources.js";

export const OFFICIAL = "official", SWATCH = "seller swatch", ESTIMATE = "estimate";
const MIN_SCORE = 0.6;                    // below this the Makeup API's product may be another one: its shades are not taken
const MAX_SECONDS = 58;
const key = (name) => String(name || "").toLowerCase().replace(/\s+/g, " ").trim();

async function swatches(product, signal) {
    const url = makeupApiUrl(product.brandName, product.cosmeticType);
    if (!url) return [];
    try {
        const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]), credentials: "omit" });
        const list = response.ok ? await response.json() : [];
        const best = shadeMatches(list, product.name, product.cosmeticType, 1)[0];
        return best && best.score >= MIN_SCORE ? best.shades.filter((s) => s.name) : [];
    } catch (error) { if (signal.aborted) throw error; return []; }
}

const REASONS = { 401: "Sign in again.", 429: "Too many requests: wait a minute.", 503: "The AI key is not set up on the server.", 504: "The web search took too long." };
async function webShades(product, names, all, signal, getToken) {
    const response = await fetch("/api/product-list", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await getToken()) },
        body: JSON.stringify({ mode: "shades", name: product.name, brand: product.brandName, kind: product.cosmeticType, names, all }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(MAX_SECONDS * 1000)])
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) {
        const why = answer.upstream === 429 ? "The AI's free limit is used up: try again later." : REASONS[response.status] || `The shade service failed (${response.status}${answer.upstream ? ", AI " + answer.upstream : ""}).`;
        throw Object.assign(new Error(why), { why });
    }
    return { shades: Array.isArray(answer.shades) ? answer.shades : [], source: answer.source || null };
}

// A product keeps one shade per colour: a second estimate with the same code is moved by one step.
export function ownHex(hex, taken) {
    let value = parseInt(hex.slice(1), 16);
    let out = hex.toUpperCase();
    while (taken.has(out)) { value = (value + 1) % 0x1000000; out = "#" + value.toString(16).padStart(6, "0").toUpperCase(); }
    taken.add(out);
    return out;
}

// rows: [{ name, hex }] as they stand. addAll: also add the product's other shades (when the window opens).
// -> { fill: [{ at, hex, from }], add: [{ name, hex, code, from }], mark: [{ at, from }], source, why }
export async function autoShades({ product, rows, addAll, signal, getToken }) {
    const taken = new Set(rows.map((r) => String(r.hex || "").trim().toUpperCase()).filter(Boolean));
    const have = new Set(rows.map((r) => key(r.name)).filter(Boolean));
    const lacking = rows.map((row, at) => ({ at, name: String(row.name || "").trim() })).filter((w) => w.name && !String(rows[w.at].hex || "").trim());
    const fill = [], add = [], mark = [];
    const known = await swatches(product, signal);
    let web = { shades: [], source: null }, why = "";
    if (addAll || lacking.length) {
        try { web = await webShades(product, lacking.map((w) => w.name), addAll, signal, getToken); }
        catch (error) {
            if (signal.aborted) throw error;
            console.warn("Shade colours could not be looked up:", error);
            why = error.why || "The shade service did not answer.";
        }
    }
    // the best colour known for each shade name
    const best = new Map();
    web.shades.filter((x) => !x.official).forEach((x) => best.set(key(x.name), { name: x.name, hex: x.hex, code: "", from: ESTIMATE }));
    known.forEach((x) => best.set(key(x.name), { name: x.name, hex: x.hex, code: x.code, from: SWATCH }));
    web.shades.filter((x) => x.official).forEach((x) => best.set(key(x.name), { name: x.name, hex: x.hex, code: (best.get(key(x.name)) || {}).code || "", from: OFFICIAL }));

    lacking.forEach((w) => { const hit = best.get(key(w.name)); if (hit) fill.push({ at: w.at, hex: ownHex(hit.hex, taken), from: hit.from }); });
    rows.forEach((row, at) => {
        const hit = best.get(key(row.name));
        if (hit && hit.from === OFFICIAL && String(row.hex || "").trim().toUpperCase() === hit.hex) mark.push({ at, from: OFFICIAL });
    });
    if (addAll) best.forEach((x, name) => {
        if (have.has(name)) return;
        have.add(name);
        add.push({ name: x.name, hex: ownHex(x.hex, taken), code: x.code, from: x.from });
    });
    return { fill, add, mark, source: web.source, why };
}
