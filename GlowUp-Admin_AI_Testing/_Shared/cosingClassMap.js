// EU cosmetic ingredient FUNCTIONS -> GlowUp classification (30 Nov 2026, owner QA: "resolve every Needs classification").
// The functions are the official ones of the EU Inventory of cosmetic ingredients (Commission Decision 96/335/EC as amended
// by 2006/257/EC; the same function names are used by CosIng). Bulk copy: NORMAN Suspect List Exchange S13 EUCOSMETICS,
// https://zenodo.org/records/3959386 (CC BY 4.0). PubChem shows the same list on a compound page ("Use Classification").
//
// One ingredient often has several functions (talc: absorbent, bulking, opacifying ...). GlowUp shows ONE classification, so
// the first function in PRIORITY wins: the job that matters most in make-up first (colour, UV, preserving), then the
// formula-building jobs, then the skin-feel jobs. The Purpose line lists every function, so nothing is hidden.
// No function here says anything about safety. A function with no GlowUp class (e.g. "abrasive") gives no class by itself.

// US spellings (some sources) -> the EU spelling of the table
const SPELLING = { stabilizing: "stabilising", "emulsion stabilizing": "emulsion stabilising", plasticizer: "plasticiser", "light stabilizer": "light stabiliser", moisturizing: "moisturising", colorant: "cosmetic colorant" };

/**
 * Clean one function as a source prints it: "Hair condi- tioning" (2006 inventory) -> "hair conditioning";
 * "SKIN CONDITIONING - EMOLLIENT" (current CosIng: a sub-type) -> "emollient"; "SKIN CONDITIONING - MISCELLANEOUS" -> "skin conditioning".
 */
export function cleanFunction(text) {
    let f = String(text || "").toLowerCase().replace(/(\w)- (\w)/g, "$1$2").replace(/\s+/g, " ").trim();
    const sub = /^(.+?) - (.+)$/.exec(f);
    if (sub) f = sub[2] === "miscellaneous" ? sub[1] : sub[2];
    return SPELLING[f] || f;
}

/** "Film  forming/hair conditioning", "EMOLLIENT; EMULSIFYING" or ["SKIN CONDITIONING - EMOLLIENT"] -> clean names, no repeats. */
export const splitFunctions = (text) => Array.from(new Set((Array.isArray(text) ? text : [text]).join("/").split(/[\/;,]/).map(cleanFunction).filter(Boolean)));

// [EU function, GlowUp classification id, plain words for the Purpose line]. Order = PRIORITY.
export const FUNCTION_TABLE = [
    ["cosmetic colorant", "colorant-pigment", "gives colour"],
    ["uv filter", "uv-filter", "filters UV light"],
    ["uv absorber", "uv-filter", "absorbs UV light to protect the product"],
    ["preservative", "preservative", "keeps the product from spoiling"],
    ["pearlescent", "shimmer-light-reflector", "adds a pearly shine"],
    ["antioxidant", "antioxidant", "stops the formula from going off in air"],
    ["chelating", "chelating-agent", "binds metals so the formula stays stable"],
    ["buffering", "ph-adjuster", "keeps the pH (acidity) steady"],
    ["emulsifying", "emulsifier", "helps oil and water mix"],
    ["emulsion stabilising", "emulsion-stabiliser", "keeps oil and water from separating"],
    ["stabilising", "emulsion-stabiliser", "keeps the formula stable"],
    ["film forming", "film-former", "forms a thin film on skin"],
    ["hair fixing", "film-former", "forms a holding film"],
    ["absorbent", "mattifier-absorbent", "absorbs oil and moisture"],
    ["viscosity controlling", "thickener", "thickens or thins the texture"],
    ["gel forming", "thickener", "turns liquid into a gel"],
    ["bulking", "filler-bulking-agent", "adds bulk to powders"],
    ["anticaking", "filler-bulking-agent", "keeps powders from clumping"],
    ["binding", "binder", "holds powders together"],
    ["opacifying", "opacifier", "makes the product less see-through"],
    ["solvent", "solvent", "dissolves other ingredients"],
    ["humectant", "humectant", "draws water into the skin"],
    ["emollient", "emollient", "softens and smooths the skin"],
    ["occlusive", "emollient", "forms a layer that keeps water in the skin"],
    ["refatting", "emollient", "puts back the skin's oils"],
    ["smoothing", "slip-agent-smoothing-agent", "smooths the surface"],
    ["skin conditioning", "skin-conditioning-agent", "keeps skin in good condition"],
    ["moisturising", "skin-conditioning-agent", "helps keep skin moisturised"],
    ["skin protecting", "skin-conditioning-agent", "helps protect the skin"],
    ["soothing", "skin-conditioning-agent", "helps soothe the skin"],
    ["tonic", "skin-conditioning-agent", "refreshes the skin"],
    ["hair conditioning", "skin-conditioning-agent", "conditions hair"],
    ["masking", "fragrance", "covers the smell of other ingredients"],
    ["perfuming", "fragrance", "adds scent"],
    ["fragrance", "fragrance", "adds scent"]
];

// Functions with no GlowUp class: they still go into the Purpose line, in plain words.
const OTHER_WORDS = {
    "surfactant": "lowers surface tension so it spreads and cleans", "cleansing": "cleans", "foaming": "makes foam",
    "foam boosting": "boosts foam", "antistatic": "reduces static", "astringent": "tightens the skin", "abrasive": "polishes away dead skin",
    "antimicrobial": "slows the growth of microbes", "deodorant": "reduces body odour", "hydrotrope": "helps other ingredients dissolve",
    "plasticiser": "keeps films flexible", "propellant": "pushes the product out of a spray", "denaturant": "makes alcohol undrinkable",
    "reducing": "a reducing agent in the formula", "oxidising": "an oxidising agent in the formula", "antifoaming": "stops foam",
    "keratolytic": "loosens dead skin", "anticorrosive": "protects the packaging from corrosion", "refreshing": "gives a fresh feel",
    "detangling": "detangles hair", "nail conditioning": "conditions nails", "skin protectant": "helps protect the skin",
    "hair dyeing": "colours hair", "light stabiliser": "protects the product from light", "bleaching": "lightens", "tanning": "darkens the skin", "firming": "gives a firmer feel", "flavouring": "adds flavour", "flavoring": "adds flavour"
};

const byFunction = new Map(FUNCTION_TABLE.map((row, i) => [row[0], { classId: row[1], words: row[2], rank: i }]));

/**
 * The GlowUp classification for a list of EU functions, or "" when none maps.
 * existingIds: the class ids that exist in the database (a missing one is skipped).
 */
export function classForFunctions(functions, existingIds, inciName) {
    const have = existingIds ? new Set(existingIds) : null;
    // CosIng has no "wax" function: a WAX / CERA whose official jobs build the texture is GlowUp's "Wax / Structuring agent"
    if (inciName && /\b(wax|cera)\b/i.test(inciName) && (!have || have.has("wax-structuring-agent"))
        && splitFunctions(functions).some((f) => ["binding", "viscosity controlling", "emulsion stabilising", "film forming", "stabilising"].includes(f))) return "wax-structuring-agent";
    const hits = splitFunctions(functions)
        .map((f) => byFunction.get(f)).filter((x) => x && (!have || have.has(x.classId)))
        .sort((a, b) => a.rank - b.rank);
    return hits.length ? hits[0].classId : "";
}

// CosIng files emollient, humectant and occlusive as sub-types of "skin conditioning", so the plain umbrella allows them too
const UMBRELLA = { "skin-conditioning-agent": ["emollient", "humectant"] };

/** Every GlowUp class any of the functions maps to (an existing class among them is not "wrong"). */
export function classesForFunctions(functions, inciName) {
    const direct = splitFunctions(functions).map((f) => byFunction.get(f)).filter(Boolean).map((x) => x.classId);
    if (classForFunctions(functions, null, inciName) === "wax-structuring-agent") direct.push("wax-structuring-agent");
    return Array.from(new Set(direct.flatMap((id) => [id].concat(UMBRELLA[id] || []))));
}

/** "Emollient; emulsifying" -> "Softens and smooths the skin; helps oil and water mix." (at most `most` characters, whole phrases only). */
export function purposeForFunctions(functions, most = 120) {
    const fs = splitFunctions(functions);
    const ranked = fs.map((f) => ({ f, rank: byFunction.has(f) ? byFunction.get(f).rank : 100, words: byFunction.has(f) ? byFunction.get(f).words : OTHER_WORDS[f] }))
        .filter((x) => x.words).sort((a, b) => a.rank - b.rank);
    const phrases = Array.from(new Set(ranked.map((x) => x.words)));
    let text = "";
    for (const p of phrases) {
        const next = text ? text + "; " + p : p;
        if (next.length + 1 > most) break;
        text = next;
    }
    return text ? text[0].toUpperCase() + text.slice(1) + "." : "";
}
