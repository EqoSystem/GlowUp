// The INCI parser's "identify" step (30 Nov 2026, owner QA: "read, identify, parse and organise a pasted ingredient list").
// Every name the label reader (ingredientPaste.js) splits out is checked against the official INCI names in
// data/inciNames.json (BEAUTEE dataset, MIT, built by tools/buildInciNames.mjs: 28,280 names with their EU CosIng ids).
// No network and no AI: the list ships with the website and is read once, when the ingredient box is first used.
//
//   identify(index, name) -> { state: "inci", inci, cosingId, matched } | { state: "none", suggestion }
//     "inci": the name, or one of its spellings ("AQUA / WATER / EAU" -> each part, "Water (Aqua)" -> outside and
//             inside, "CI 77266 (NANO)" -> "CI 77266"), is an official INCI name. Letters and digits are compared, so
//             "PEG/PPG-14/4 DIMETHICONE" and "peg/ppg-14/4 dimethicone" are the same name.
//     "none": it is not; suggestion = the one official name one or two letters away (a typo such as "PHENOXYETANOL"), or "".
// A label's own words for a few names are known here (EU labels print AQUA and PARFUM where the list says water and fragrance).
import { nameVariants } from "./ingredientPaste.js";

const flat = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");

// label words -> the list's name. Only plain equivalents of the same substance (no guesses about a colour or a blend)
const LABEL_WORDS = {
    aqua: "water", eau: "water", agua: "water", wasser: "water",
    parfum: "fragrance", perfume: "fragrance",
    ironoxides: "ci 77491", ironoxide: "ci 77491"
};

/** text = the "names" of inciNames.json ("name|id" lines). Returns the index identify() and suggest() read. */
export function buildIndex(text) {
    const byKey = new Map(), byLength = new Map();
    String(text || "").split("\n").forEach((line) => {
        const [name, id] = line.split("|");
        const key = flat(name);
        if (!key || byKey.has(key)) return;
        byKey.set(key, { name, id: id || "" });
        if (!byLength.has(key.length)) byLength.set(key.length, []);
        byLength.get(key.length).push(key);
    });
    return { byKey, byLength, size: byKey.size };
}

function lookup(index, spelling) {
    const key = flat(spelling);
    if (!key) return null;
    const direct = index.byKey.get(key);
    if (direct) return direct;
    const word = LABEL_WORDS[key];
    const same = word ? index.byKey.get(flat(word)) : null;
    // the label's own word is shown (AQUA is the EU INCI name; the list files it as water), with the list entry's CosIng id
    return same ? { name: String(spelling).trim().toLowerCase(), id: same.id } : null;
}

// how many letters differ (insert, remove, change), giving up above 2
function distance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    let prev = Array.from({ length: b.length + 1 }, (v, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const row = [i];
        let best = row[0];
        for (let j = 1; j <= b.length; j++) {
            row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (row[j] < best) best = row[j];
        }
        if (best > 2) return 3;
        prev = row;
    }
    return prev[b.length];
}

/** The official name one or two letters away from a misspelt one, when exactly one is nearest; else "". */
export function suggest(index, name) {
    const key = flat(name);
    if (key.length < 6) return "";
    let best = 3, found = [];
    for (let len = key.length - 2; len <= key.length + 2; len++) {
        for (const other of index.byLength.get(len) || []) {
            if (other[0] !== key[0] && other[1] !== key[1]) continue;          // a typo rarely changes the start
            const d = distance(key, other);
            if (d < best) { best = d; found = [other]; } else if (d === best) found.push(other);
        }
    }
    return best <= 2 && found.length === 1 ? index.byKey.get(found[0]).name.toUpperCase() : "";
}

// official INCI names the BEAUTEE list is missing (CosIng lists "ALCOHOL DENAT." itself)
const EXTRA_NAMES = new Set(["alcoholdenat"]);

/** true when phrase, exactly as written, is one official INCI name (no partial spellings): the label reader uses it to
 *  split a list printed with only spaces between the names (ingredientPaste.js splitIngredientList, options.known). */
export function isInciName(index, phrase) {
    return !!index && (EXTRA_NAMES.has(flat(phrase)) || !!lookup(index, phrase));
}

/** The options splitIngredientList takes once the list is loaded ({} before: it then reads commas only). */
export const inciOptions = (index) => (index ? { known: (phrase) => isInciName(index, phrase) } : {});

export function identify(index, name) {
    for (const spelling of nameVariants(name)) {
        const hit = lookup(index, spelling);
        if (hit) return { state: "inci", inci: hit.name.toUpperCase(), cosingId: hit.id, matched: spelling };
    }
    return { state: "none", suggestion: suggest(index, name) };
}

// ---- in the browser: the list is read once, when it is first needed ----
let loading = null;
export function loadInciIndex() {
    if (!loading) {
        loading = fetch(new URL("./data/inciNames.json", import.meta.url).href, { credentials: "omit" })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => (data && data.names ? buildIndex(data.names) : null))
            .catch(() => null);
    }
    return loading;
}
