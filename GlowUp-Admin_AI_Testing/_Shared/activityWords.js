// The activity log in plain words (3 Dec 2026, owner: "too technical"). No document ids and no field names as stored.
const MOST_NAMED = 12;
const KINDS = { brands: ["brand", "brands"], products: ["product", "products"], ingredients: ["ingredient", "ingredients"],
    ingredientClassifications: ["classification", "classifications"], archive: ["archive entry", "archive entries"], lists: ["list", "lists"],
    pending_products: ["photo review", "photo reviews"] };
const PAGES = { adminBrandInventory: "Brand & Product Inventory", adminIngredientCurator: "Ingredient Curator", adminDashboard: "Dashboard",
    adminUserManagement: "User Management", adminAdminManagement: "Admin Management" };
const DONE = { set: "Saved", update: "Updated", delete: "Deleted" };
const FIELDS = { recommendable: "recommended status", status: "status", reviewState: "review status", reviewed: "review status", ingredients: "ingredients",
    shades: "shades", sources: "sources", name: "name", brandName: "brand", classificationId: "classification", riskLevel: "risk level", purpose: "purpose" };

const kindOf = (item, count) => (KINDS[item.collection] || ["entry", "entries"])[count === 1 ? 0 : 1];
const binned = (item) => Array.isArray(item.fields) && item.fields.includes("binned");
const verbOf = (item) => (binned(item) ? "Recycle bin:" : DONE[item.action] || "Changed");
// only when every changed field has a plain word and there are few of them; otherwise the line stays short
function aboutOf(item) {
    const fields = item.action === "update" && !binned(item) && Array.isArray(item.fields) ? item.fields : [];
    const words = [...new Set(fields.map((f) => FIELDS[f]))];
    return words.length && words.length <= 3 && words.every(Boolean) ? ` (${words.join(", ")})` : "";
}

/** The closed row: what was done, and on which page. */
export function headline(record) {
    const items = Array.isArray(record.items) ? record.items : [];
    const count = Number(record.count) || items.length;
    const same = items.length > 0 && items.every((i) => i.collection === items[0].collection && verbOf(i) === verbOf(items[0]));
    const what = same ? `${verbOf(items[0])} ${count} ${kindOf(items[0], count)}` : `${count} ${count === 1 ? "change" : "changes"}`;
    const page = String(record.page || "").replace(/\.html$/, "");
    return page ? `${what} · ${PAGES[page] || page}` : what;
}

/** The opened row: named entries one by one; entries without a recorded name are counted together. */
export function lines(record) {
    const out = [], groups = new Map();
    for (const item of Array.isArray(record.items) ? record.items : []) {
        if (item.name) { out.push({ text: `${verbOf(item)} ${kindOf(item, 1)} "${item.name}"${aboutOf(item)}` }); continue; }
        const key = `${item.collection}|${verbOf(item)}|${aboutOf(item)}`;
        const group = groups.get(key);
        if (group) group.count++;
        else { const made = { item, count: 1 }; groups.set(key, made); out.push(made); }
    }
    const text = out.map((o) => o.text || `${verbOf(o.item)} ${o.count} ${kindOf(o.item, o.count)}${aboutOf(o.item)}`);
    return text.length > MOST_NAMED ? [...text.slice(0, MOST_NAMED), `and ${text.length - MOST_NAMED} more`] : text;
}
