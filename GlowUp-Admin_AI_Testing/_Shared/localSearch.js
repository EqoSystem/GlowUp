// Search and import (3 December 2026): looks only through lists the page has already loaded. No network, no DOM.

const flat = (text) => String(text || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const joined = (text) => flat(text).replace(/ /g, "");

/** At most `max` calls in any `windowMs`. Returns 0 when the call may run, else the whole seconds to wait. */
export function createRateLimit(max, windowMs, now = Date.now) {
    const times = [];
    return () => {
        const at = now();
        while (times.length && at - times[0] >= windowMs) times.shift();
        if (times.length >= max) return Math.max(1, Math.ceil((windowMs - (at - times[0])) / 1000));
        times.push(at);
        return 0;
    };
}

/** Products whose brand and name hold every typed word, or whose barcode is the typed digits (leading zeros ignored). */
export function matchProducts(all, typed) {
    const words = flat(typed).split(" ").filter(Boolean);
    if (!words.length) return [];
    const code = /^\s*\d{6,14}\s*$/.test(typed) ? String(typed).trim().replace(/^0+/, "") : "";
    return (all || []).filter((c) => {
        if (code) return String(c.barcode || "").replace(/\D/g, "").replace(/^0+/, "") === code;
        const text = flat(`${c.brand} ${c.name}`), tight = text.replace(/ /g, "");
        return words.every((w) => text.includes(w)) || tight.includes(words.join(""));
    });
}

/** The brands whose name holds the typed text, A to Z, each with its products. */
export function groupBrands(all, typed) {
    const want = joined(typed);
    if (want.length < 2) return [];
    const brands = new Map();
    for (const c of all || []) {
        const key = joined(c.brand);
        if (!key || !key.includes(want)) continue;
        if (!brands.has(key)) brands.set(key, { brand: c.brand, products: [] });
        brands.get(key).products.push(c);
    }
    return Array.from(brands.values()).sort((a, b) => a.brand.localeCompare(b.brand));
}

/** INCI names ("name|id" lines) holding the typed text; names that start with it come first. */
export function matchInci(namesText, typed, most = 50) {
    const want = String(typed || "").trim().toLowerCase();
    if (want.length < 2) return [];
    const starts = [], holds = [];
    for (const line of String(namesText || "").split("\n")) {
        const [name, id] = line.split("|");
        const at = name.toLowerCase().indexOf(want);
        if (at < 0) continue;
        (at === 0 ? starts : holds).push({ name, id: id || "" });
        if (starts.length >= most) break;
    }
    return starts.concat(holds).slice(0, most);
}
