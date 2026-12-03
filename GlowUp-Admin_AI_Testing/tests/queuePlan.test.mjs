import assert from "node:assert/strict";
import { byIngredient, addedOf, emptyBoxes, emptyPatch } from "../_Admin_Ingredient_Curator/queuePlan.js";

const key = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, "");
const rows = [
    { p: { name: "Cult Lipstick", brand: "Detail" }, parts: [{ name: "Iron Oxides", state: "waiting" }, { name: "Mica", state: "ok" }, { name: "Odd Wax", state: "missing" }] },
    { p: { name: "Blush Palette", brand: "Detail" }, parts: [{ name: "IRON OXIDES", state: "waiting" }, { name: "iron oxides", state: "waiting" }] }
];
const list = byIngredient(rows, key);
assert.deepEqual(list.map((r) => [r.name, r.state, r.products.length]), [["Iron Oxides", "waiting", 2], ["Odd Wax", "missing", 1]]);
assert.deepEqual(addedOf({ entry: null, products: [{ addedBy: "late", addedAt: 20 }, { addedBy: "none", addedAt: 0 }, { addedBy: "early", addedAt: 10 }] }), { addedBy: "early", addedAt: 10 });
assert.deepEqual(addedOf({ entry: { addedAt: 5 }, products: [{ addedBy: "x", addedAt: 1 }] }), { addedBy: "", addedAt: 5 });

const empty = { classificationId: "", purpose: "", description: "", aliases: [], chemicalDescription: "", sources: [], sourceLinks: {} };
assert.deepEqual(emptyBoxes(empty), ["classification", "purpose", "definition", "also known as"]);
const k = { aliasList: ["Rust"], chemical: "iron", guess: { id: "colorant", name: "Colorant / Pigment" }, job: "Colorant", page: "https://p/1" };
const tools = { aliases: (n, t, a) => a, definition: (n, kind) => `${n} is a ${kind}.` };
const patch = emptyPatch({ ...empty, name: "Iron Oxides", purpose: "typed by admin" }, k, tools);
assert.equal(patch.purpose, undefined, "typed text is kept");
assert.equal(patch.classificationId, "colorant");
assert.equal(patch.description, "Iron Oxides is a Colorant.");
assert.deepEqual(patch.sources, ["PubChem | https://p/1"]);
assert.equal("riskLevel" in patch || "reviewed" in patch, false);
assert.deepEqual(emptyPatch({ ...empty, name: "X" }, { aliasList: [], chemical: "", guess: null, job: "", page: "" }, tools), {});
console.log("queuePlan: passed");
