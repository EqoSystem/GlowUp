import assert from "node:assert/strict";
import { headline, lines } from "../_Shared/activityWords.js";

const many = { page: "adminBrandInventory.html", count: 167, items: Array.from({ length: 167 }, (_, i) => ({ collection: "products", docId: "p1tHGq" + i, action: "update", fields: ["recommendable"] })) };
assert.equal(headline(many), "Updated 167 products · Brand & Product Inventory");
assert.deepEqual(lines(many), ["Updated 167 products (recommended status)"]);

const mixed = { page: "adminIngredientCurator", count: 3, items: [
    { collection: "ingredients", docId: "a", action: "set", name: "Aqua", fields: ["name", "purpose"] },
    { collection: "brands", docId: "b", action: "delete", fields: [] },
    { collection: "products", docId: "c", action: "update", name: "Lip Tint", fields: ["binned", "binnedAt"] }] };
assert.equal(headline(mixed), "3 changes · Ingredient Curator");
assert.deepEqual(lines(mixed), ['Saved ingredient "Aqua"', "Deleted 1 brand", 'Recycle bin: product "Lip Tint"']);
assert.ok(!lines(many).join(" ").includes("p1tHGq"), "no document ids");

const long = { items: Array.from({ length: 45 }, (_, i) => ({ collection: "products", docId: "x" + i, action: "set", name: "N" + i })) };
assert.equal(lines(long).length, 13);
assert.equal(lines(long)[12], "and 33 more");
assert.equal(headline({ items: [], count: 0 }), "0 changes");
console.log("activityWords: passed");
