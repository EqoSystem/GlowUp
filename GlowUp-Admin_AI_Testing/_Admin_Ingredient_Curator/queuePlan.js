// Review queue helpers (3 Dec 2026): the By ingredient view, its search, and what "Fill missing details" may write.
const RANK = { missing: 0, unknown: 1, waiting: 2 };
const words = (typed) => String(typed || "").toLowerCase().split(/\s+/).filter(Boolean);
const holds = (text, typed) => { const low = text.toLowerCase(); return words(typed).every((w) => low.includes(w)); };

/** One row per ingredient that needs the admin, the one in most products first. */
export function byIngredient(rows, keyOf) {
    const map = new Map();
    for (const row of rows) {
        for (const part of row.parts) {
            if (part.state === "ok") continue;
            const key = keyOf(part.name);
            if (!key) continue;
            let found = map.get(key);
            if (!found) { found = { name: part.name, state: part.state, entry: part.entry || null, products: [] }; map.set(key, found); }
            if (!found.products.includes(row.p)) found.products.push(row.p);
        }
    }
    return [...map.values()].sort((a, b) => b.products.length - a.products.length || RANK[a.state] - RANK[b.state] || a.name.localeCompare(b.name));
}

export const findProducts = (rows, typed) => rows.filter((r) => holds([r.p.name, r.p.brand, ...r.parts.map((x) => x.name)].join(" "), typed));
export const findIngredients = (list, typed) => list.filter((r) => holds([r.name, ...r.products.map((p) => `${p.name} ${p.brand}`)].join(" "), typed));

/** The boxes of the form that are still empty. */
export function emptyBoxes(item) {
    return [["classification", !item.classificationId], ["purpose", !item.purpose], ["definition", !item.description], ["also known as", !(item.aliases || []).length]]
        .filter(([, empty]) => empty).map(([word]) => word);
}

/** What the look-up may add to an entry: empty boxes only. Never the risk level, never the review state. */
export function emptyPatch(item, k, { aliases, definition }) {
    const patch = {}, links = item.sourceLinks || {};
    if ((item.aliases || []).length <= 1 && k.aliasList.length) {
        const next = aliases(item.name, item.techName, k.aliasList);
        if (next.join("|") !== (item.aliases || []).join("|")) { patch.aliases = next; if (k.page && !links.aliases) patch.aliasesSourceUrl = k.page; }
    }
    if (!item.chemicalDescription && k.chemical) { patch.chemicalDescription = k.chemical; if (k.page && !links.chemicalDescription) patch.chemicalSourceUrl = k.page; }
    if (!item.classificationId && k.guess) patch.classificationId = k.guess.id;
    if (!item.purpose && k.job) patch.purpose = k.job;
    if (!item.description && k.guess) { const text = definition(item.name, k.guess.name.split("/")[0].trim()); if (text) patch.description = text; }
    if (Object.keys(patch).length && k.page && !(item.sources || []).some((s) => /pubchem/i.test(s))) patch.sources = (item.sources || []).concat("PubChem | " + k.page).slice(0, 10);
    return patch;
}
