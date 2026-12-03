// Review queue helpers (3 Dec 2026): the By ingredient view, who added a row, and what "Fill missing details" may write.
const RANK = { missing: 0, unknown: 1, waiting: 2 };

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

/** Whose date and name a By ingredient row shows: its entry, or the earliest product that lists a name with no entry. */
export function addedOf(row) {
    const dated = row.products.filter((p) => p.addedAt).sort((a, b) => a.addedAt - b.addedAt);
    const from = row.entry || dated[0] || row.products[0] || {};
    return { addedBy: from.addedBy || "", addedAt: from.addedAt || 0 };
}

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

// Removed from the Review queue (4 Dec 2026): the product keeps a short mark of the ingredient list it had then
// (products/{id}.curatorQueueSkip). Nothing is deleted; a CHANGED list gives another mark, so the product comes back.
export function listSignature(ingredients) {
    const text = (Array.isArray(ingredients) ? ingredients : []).map((x) => String(x).toLowerCase().replace(/\s+/g, " ").trim()).join("|");
    let hash = 2166136261;
    for (let at = 0; at < text.length; at++) { hash ^= text.charCodeAt(at); hash = Math.imul(hash, 16777619); }
    return `${(Array.isArray(ingredients) ? ingredients : []).length}:${(hash >>> 0).toString(36)}`;
}
export const skippedFromQueue = (data) => !!data && !!data.curatorQueueSkip && data.curatorQueueSkip === listSignature(data.ingredients);
