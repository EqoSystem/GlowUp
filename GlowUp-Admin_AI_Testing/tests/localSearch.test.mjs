// node tests/localSearch.test.mjs
import assert from "node:assert/strict";
import { createRateLimit, matchProducts, groupBrands, matchInci } from "../_Shared/localSearch.js";

let t = 0;
const limit = createRateLimit(20, 10000, () => t);
for (let i = 0; i < 20; i++) assert.equal(limit(), 0);
assert.equal(limit(), 10);
t = 4000; assert.equal(limit(), 6);
t = 10000; assert.equal(limit(), 0);

const all = [
    { brand: "Careline", name: "Matte Lip Tint", barcode: "0480123" },
    { brand: "careline", name: "Brow Pencil", barcode: "" },
    { brand: "Absidy", name: "Loose Powder", barcode: "" }
];
assert.deepEqual(matchProducts(all, "tint careline").map((c) => c.name), ["Matte Lip Tint"]);
assert.deepEqual(matchProducts(all, "480123"), []);                    // barcodes are not searched here
assert.deepEqual(matchProducts(all, "  "), []);
assert.deepEqual(groupBrands(all, "care").map((b) => [b.brand, b.products.length]), [["Careline", 2]]);
assert.deepEqual(groupBrands(all, "powder"), []);

const names = "glycerin|1\nbutylene glycol|2\nglycol stearate|3\nwater|4";
assert.deepEqual(matchInci(names, "glyc").map((n) => n.name), ["glycerin", "glycol stearate", "butylene glycol"]);
assert.deepEqual(matchInci(names, "g"), []);
assert.equal(matchInci(names, "glyc", 1).length, 1);
console.log("localSearch: all passed");
