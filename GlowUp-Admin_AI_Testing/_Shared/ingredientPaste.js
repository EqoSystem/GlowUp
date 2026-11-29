// Reads an ingredient list exactly as an admin copies it from a brand's page or a pack photo, and turns it into one name per
// ingredient (29 Nov 2026, panel revision: "paste the ingredients and the system should read and accept all of it").
// Pure functions only (no page, no network), so tests/ingredientPaste.test.mjs can run them with node.
//
// What a copied label looks like, and what is done with it:
//   "Ingredients: Aqua/Water/Eau, Dimethicone, 1,2-Hexanediol, Mica (CI 77019, CI 77891). May contain [+/-: CI 77491, CI 77492]. *Organic"
//   - headings ("Ingredients:", "Composition:", "INCI:") are removed;
//   - "May contain" / "+/-" lists are kept: those colours are real ingredients of some shades;
//   - a comma between two digits stays inside the name (1,2-Hexanediol), and so does a comma inside ( );
//   - footnotes ("*Organic", "† from natural origin") and the marks that point to them are removed;
//   - a piece longer than 8 words is a sentence, not an ingredient: it is set aside and shown to the admin, never saved.
// The names stay as the label prints them (no renaming): the app matches them to the Curator through names AND aliases.

const MAX_WORDS = 8;
const MAX_LENGTH = 100;
const HEADINGS = /\b(?:full\s+)?(?:ingredients?(?:\s+list)?|ingr[ée]dients?|ingredientes|composition|inci(?:\s+names?)?)\s*[:：]/gi;
const MAY_CONTAIN = /(?:\(\s*)?(?:\+\s*\/\s*-|±|may\s+contain|peut\s+contenir|puede\s+contener|kann\s+enthalten)\s*(?:\)\s*)?[:：]?/gi;
const JUNK = new Set(["and", "or", "contains", "n/a", "na", "none", "etc"]);

/** Splits at depth 0 only: a separator inside ( ) belongs to the name. A comma between two digits is never a separator. */
function splitTop(text) {
    // a ( that is never closed would swallow the rest of the list: then brackets are not counted at all
    const balanced = text.split("(").length === text.split(")").length;
    const parts = [];
    let depth = 0, current = "";
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (balanced && ch === "(") depth++;
        if (balanced && ch === ")") depth = Math.max(0, depth - 1);
        const between = ch === "," && /\d/.test(text[i - 1] || "") && /\d/.test(text[i + 1] || "");
        const sentenceEnd = ch === "." && depth === 0 && /\s/.test(text[i + 1] || " ") && !/\d/.test(text[i - 1] || "");
        if (depth === 0 && ((ch === "," && !between) || ch === ";" || ch === "\n" || sentenceEnd)) { parts.push(current); current = ""; continue; }
        current += ch;
    }
    parts.push(current);
    return parts;
}

function cleanName(raw) {
    let name = String(raw).replace(/\s+/g, " ").trim();
    name = name.replace(/^(?:[-–—•·*]+|\d{1,2}[.)])\s*/, "");      // bullets and list numbers in front
    name = name.replace(/[*†‡°¹²³]+/g, "").trim();                     // footnote marks
    name = name.replace(/[.:]+$/, "").trim();                          // a full stop or colon at the end
    // a ( without its ) is closed ("Vitamin E (Tocopherol" -> "Vitamin E (Tocopherol)"); a stray ) is dropped
    const opens = (name.match(/\(/g) || []).length, closes = (name.match(/\)/g) || []).length;
    if (opens > closes) name = name + ")".repeat(opens - closes);
    if (closes > opens) name = name.replace(/^([^()]*)\)/, "$1").trim();
    return name;
}

/**
 * text: anything pasted. Returns { names, skipped }: names in the label's order, each once (the first spelling wins);
 * skipped = pieces that were not kept because they read like a sentence or a footnote, so the admin can see them.
 */
export function splitIngredientList(text) {
    let source = String(text || "").replace(/\r\n?/g, "\n").replace(/ /g, " ");
    // footnote LINES go first: "*Organic ingredient", "† Natural origin"
    const skipped = [];
    source = source.split("\n").filter((line) => {
        const t = line.trim();
        if (/^[*†‡]\s*\S/.test(t) && !/,/.test(t)) { skipped.push(t); return false; }
        return true;
    }).join("\n");
    source = source.replace(HEADINGS, ",").replace(MAY_CONTAIN, ",").replace(/[[\]{}|•·]/g, ",");
    const names = [], seen = new Set();
    for (const piece of splitTop(source)) {
        const name = cleanName(piece);
        if (name.length < 2 || /^\d+$/.test(name) || JUNK.has(name.toLowerCase())) continue;
        // an inline footnote ("*Certified organic") is a remark, not an ingredient
        if (/^[*†‡]/.test(piece.trim()) && /\b(organic|natural|origin|certified|derived)\b/i.test(name)) { skipped.push(piece.trim()); continue; }
        if (name.split(" ").length > MAX_WORDS || name.length > MAX_LENGTH) { skipped.push(name); continue; }
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        names.push(name);
    }
    return { names, skipped };
}

/** The list as the form box shows it: idempotent, so splitIngredientList(joinIngredientList(x)).names equals x. */
export const joinIngredientList = (names) => names.join(", ");

/**
 * The spellings under which a printed name may be known: the whole name, each part of "Aqua/Water/Eau", and for
 * "Water (Aqua)" the part outside and the part inside the brackets. The caller compares them with its own key function.
 */
export function nameVariants(name) {
    const whole = String(name || "").trim();
    const out = [whole];
    if (whole.includes("/")) whole.split("/").map((p) => p.trim()).filter(Boolean).forEach((p) => out.push(p));
    const bracket = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(whole);
    if (bracket) { out.push(bracket[1].trim()); if (!/^CI\s*\d/i.test(bracket[2]) && !/,/.test(bracket[2])) out.push(bracket[2].trim()); }
    return Array.from(new Set(out.filter((v) => v.length >= 2)));
}

/** known(key) -> boolean, keyOf(text) -> the comparison key. True when any spelling of the name is known. */
export const isKnownName = (name, known, keyOf) => nameVariants(name).some((v) => known(keyOf(v)));
