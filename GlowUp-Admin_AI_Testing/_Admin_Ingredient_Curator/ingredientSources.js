// Ingredient Curator, three ways to add or complete an entry (owner, 2 Dec 2026):
//   1. Import from URL: a credible INCI page's link is read for the ingredient it names; the entry is then filled by the
//      Curator's own look-up (EU CosIng index through CosIng Checker, PubChem, GlowUp's rules), and the link is kept as a reference.
//   2. Search INCI database: the 28,280 official INCI names that ship with the website (BEAUTEE dataset, EU CosIng ids), and the
//      CosIng index for other names; "Add to Review/Edit" puts the name in the form and runs the same look-up.
//   3. Manual entry: the form as before.
// Nothing is saved until the admin presses Save; every filled box stays editable. No page is scraped: a link only tells WHICH
// ingredient it is about (an id or the name in the address), and the values come from sources whose programmatic use is allowed.
// The pure parts (searchInci, parseSourceUrl) are tested in tests/ingredientSources.test.mjs.

const flat = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
const words = (t) => String(t || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** The site a supported link belongs to, as shown to the admin. */
export const SITES = {
    cosing: "EU CosIng (European Commission)",
    cosingchecker: "CosIng Checker (index of EU CosIng)",
    pubchem: "PubChem (NIH)",
    cosmile: "COSMILE Europe"
};

/**
 * Which ingredient a pasted link is about.
 *   { site, name }        the name is in the address (COSMILE, CosIng Checker, a PubChem name page)
 *   { site, cosingId }    an official CosIng entry (its id; the name is looked up in the INCI list)
 *   { site, cid }         a PubChem compound number (the name is asked from PubChem)
 *   { error }             not a link, not https, or a site whose pages cannot be read for this
 */
export function parseSourceUrl(text) {
    let url;
    try { url = new URL(String(text || "").trim()); } catch (error) { return { error: "Paste the whole web address, starting with https://" }; }
    if (url.protocol !== "https:") return { error: "Only https:// links can be imported." };
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = decodeURIComponent(url.pathname).replace(/\/+$/, "");
    const nameFrom = (slug) => String(slug || "").replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
    if (host === "ec.europa.eu" && /\/cosing\//i.test(path)) {
        const id = (path.match(/\/details\/(\d+)/i) || [])[1] || url.searchParams.get("id") || "";
        return /^\d+$/.test(id) ? { site: "cosing", cosingId: id, url: url.href } : { error: "Open the ingredient's own CosIng page (its address ends in /details/ and a number), then copy that link." };
    }
    if (host === "cosingchecker.com") {
        const slug = (path.match(/\/(?:ingredients?|inci)\/([^/]+)$/i) || [])[1] || "";
        return slug && !/^\d+$/.test(slug) ? { site: "cosingchecker", name: nameFrom(slug), url: url.href } : { error: "Open the ingredient's own CosIng Checker page, then copy that link." };
    }
    if (host === "pubchem.ncbi.nlm.nih.gov") {
        const part = (path.match(/\/compound\/([^/]+)$/i) || [])[1] || "";
        if (/^\d+$/.test(part)) return { site: "pubchem", cid: part, url: url.href };
        return part ? { site: "pubchem", name: nameFrom(part), url: url.href } : { error: "Open the compound's PubChem page (its address has /compound/), then copy that link." };
    }
    if (host === "cosmileeurope.eu" || host.endsWith(".cosmileeurope.eu")) {
        // https://cosmileeurope.eu/inci/detail/9443/niacinamide/ (and /de/inci/inhaltsstoff/9443/niacinamide/): the last part is the name
        const slug = (path.match(/\/inci\/[^/]+\/\d+\/([^/]+)$/i) || [])[1] || "";
        return slug ? { site: "cosmile", name: nameFrom(slug), url: url.href } : { error: "Open the ingredient's own COSMILE page (its address has /inci/detail/), then copy that link." };
    }
    return { error: `Links from ${host} cannot be imported. Use a page from EU CosIng, CosIng Checker, PubChem or COSMILE Europe, or fill the entry by hand.` };
}

/**
 * Matches for a typed name in the INCI list (index from inciNames.js buildIndex). Ranked: exact, starts with it, a word starts with
 * it, contains it; shorter names first. `known(name)` says whether the Curator already has the name. At most `max`.
 */
export function searchInci(index, typed, known = () => false, max = 30) {
    const q = flat(typed);
    if (!index || q.length < 2) return { results: [], total: 0 };
    const qWords = words(typed);
    const hits = [];
    for (const [key, entry] of index.byKey) {
        let rank = -1;
        if (key === q) rank = 0;
        else if (key.startsWith(q)) rank = 1;
        else if (qWords.length && words(entry.name).some((w) => w.startsWith(qWords[0])) && key.includes(q)) rank = 2;
        else if (key.includes(q)) rank = 3;
        if (rank >= 0) hits.push({ rank, name: entry.name, id: entry.id });
    }
    hits.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name));
    return { total: hits.length, results: hits.slice(0, max).map((h) => ({ inci: h.name.toUpperCase(), cosingId: h.id, inCurator: !!known(h.name) })) };
}

/** The INCI name of a CosIng id (the list keeps the id beside each name). */
export function nameOfCosingId(index, id) {
    if (!index || !id) return "";
    for (const entry of index.byKey.values()) if (entry.id === String(id)) return entry.name.toUpperCase();
    return "";
}
