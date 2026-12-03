// What the "Review product details" panel of Quick fill shows for one product page: one row per value, always as readable
// text, with its state and whether it starts ticked. Pure functions only (no page, no network): reviewPanel.js paints them.
//
//   state "verified"     the form holds the same value already and a person typed or checked it
//         "review"       read from a page or estimated: a person still has to compare it with the pack
//         "unavailable"  the page did not give it (nothing to tick)
// A row starts ticked only when the form is empty there AND the value is not doubtful (unofficial site, incomplete list,
// estimated colour). A value the form already has is never ticked by itself.
import { planFill, VERIFIED, TYPED } from "./capture.js";

const MIN_LIST = 4;
// text only: an object or a missing value never reaches the screen as "[object Object]", "undefined" or "null"
export const readable = (value) => (typeof value === "string" || typeof value === "number"
    ? String(value).replace(/\s+/g, " ").trim().replace(/^(undefined|null|\[object Object\])$/i, "") : "");
export const shadeText = (s) => [readable(s && s.code), readable(s && s.name)]
    .filter((part, at, all) => part && !(at === 0 && all[1].startsWith(part))).join(" ") || "Unnamed shade";
const hexOf = (s) => { const h = readable(s && s.hex).toUpperCase(); return /^#[0-9A-F]{6}$/.test(h) ? h : ""; };

/**
 * candidate: the Quick fill candidate (shades: [{ name, code, hex, from }]). form: readForm(). origins: the form's fieldOrigins.
 * identify(name): the INCI check, or null. official: the page is on the brand's saved website.
 * -> { rows, plan, uncoloured: [{ name, code }] }
 */
export function buildReview({ candidate, form, origins = {}, identify = null, official = false, warnings = [] }) {
    const c = candidate || {};
    const plan = planFill({ ...c, shades: [] }, { ...form, shades: [] });
    const rows = [];
    const sure = (key) => !!origins[key] && (origins[key].state === VERIFIED || origins[key].state === TYPED);

    const field = (key, section, label, doubt = "") => {
        const p = plan.find((r) => r.key === key);
        const text = readable(p.proposed), current = readable(p.current);
        const state = !text ? "unavailable" : p.kind === "same" && sure(key) ? "verified" : "review";
        rows.push({ id: key, key, section, label, text, current, state, note: text ? doubt : "",
            selectable: !!text && p.kind !== "same", ticked: !!text && p.kind === "new" && !doubt });
    };
    const unofficial = official ? "" : "The page is not on the brand's saved website.";
    field("name", "product", "Product name", unofficial);
    field("brand", "product", "Brand", unofficial);
    field("cosmeticType", "product", "Product category (cosmetic type)");
    const shown = (id, section, label, value, note) => {
        const text = readable(value);
        rows.push({ id, key: "", section, label, text, current: "", state: text ? "review" : "unavailable", note: text ? note : "", selectable: false, ticked: false });
    };
    shown("pageCategory", "product", "Category as the page names it", c.category, "For reference only.");
    shown("description", "product", "Product description", c.description, "For reference only: it is not filled into the form.");

    const names = (Array.isArray(c.ingredients) ? c.ingredients : []).map(readable).filter(Boolean);
    const unknown = identify ? names.filter((n) => { const hit = identify(n); return hit && hit.state === "none"; }) : [];
    const short = names.length > 0 && names.length < MIN_LIST;
    field("ingredients", "ingredients", "Ingredient list",
        short ? `Only ${names.length} name${names.length === 1 ? "" : "s"} read: the list looks incomplete.`
            : unknown.length ? `${unknown.length} name${unknown.length === 1 ? " is" : "s are"} not recognised.` : unofficial);
    Object.assign(rows[rows.length - 1], {
        list: names, unknown,
        completeness: !names.length ? "No ingredient list was read from the page." : short ? "Looks incomplete."
            : `${names.length} names read. Completeness cannot be known from the page: compare it with the pack.`
    });

    const shades = Array.isArray(c.shades) ? c.shades : [];
    const have = new Set((form.shades || []).map((h) => String(h).toUpperCase()));
    const coloured = shades.filter((s) => hexOf(s) && !have.has(hexOf(s)));
    const shadeRow = (id, label, list, doubt) => {
        if (!list.length) return;
        rows.push({ id, key: "shades", section: "extra", label, state: "review", note: doubt, current: have.size ? `${have.size} shade${have.size === 1 ? "" : "s"} in the form (these are added to them)` : "",
            text: list.map((s) => `${shadeText(s)} ${hexOf(s)}`).join(", "),
            shades: list.map((s) => ({ name: readable(s.name), code: readable(s.code), hex: hexOf(s), label: shadeText(s), from: readable(s.from) })),
            selectable: true, ticked: !have.size && !doubt });
    };
    shadeRow("shadesPage", "Shade colours from the page", coloured.filter((s) => !s.from), "");
    shadeRow("shadesGuess", "Shade colours from other sources", coloured.filter((s) => s.from), "Not from the brand's page: seller swatches or AI estimates, not measured colours.");
    const uncoloured = shades.filter((s) => !hexOf(s)).map((s) => ({ name: readable(s.name), code: readable(s.code) })).filter((s) => s.name);
    if (!shades.length) shown("shades", "extra", "Shades", "", "");

    field("imageUrl", "extra", "Product photo link");
    field("barcode", "extra", "Barcode");
    field("fdaNumber", "extra", "FDA registration number");

    const notes = warnings.map(readable).filter(Boolean);
    if (uncoloured.length) notes.push(`No colour for: ${uncoloured.map((s) => s.name).join(", ")}. Pick ${uncoloured.length === 1 ? "it" : "them"} under Shades.`);
    return { rows, plan, uncoloured, warnings: notes };
}

/** The ticked rows, split into the parts the form takes: the plan (for capture.js) and the shades. */
export function chosen(review, ticked) {
    const ids = new Set(ticked);
    const rows = review.rows.filter((r) => r.selectable && ids.has(r.id));
    const keys = new Set(rows.map((r) => r.key));
    return {
        plan: review.plan.map((p) => ({ ...p, apply: p.key !== "shades" && keys.has(p.key) })),
        shades: rows.filter((r) => r.key === "shades").flatMap((r) => r.shades)
    };
}
