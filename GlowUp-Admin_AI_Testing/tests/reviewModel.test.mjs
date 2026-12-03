// The Quick fill review panel's rows (_Shared/reviewModel.js). Run: node tests/reviewModel.test.mjs
import { buildReview, chosen } from "../_Shared/reviewModel.js";
let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
const candidate = { name: "Super Stay", brand: "Maybelline", cosmeticType: "", ingredients: ["Aqua", "Glycerin", "Mica", "Talc"], imageUrl: "", description: undefined, origins: ["page"],
    shades: [{ name: "110", code: "110", hex: "#FADCBA" }, { name: "Nude", hex: "#C4A08C", from: "estimate" }, { name: "Plum", hex: "" }] };
const form = { name: "", brand: "Maybelline New York", cosmeticType: "", imageUrl: "", barcode: "", fdaNumber: "", ingredients: [], shades: ["#111111"] };
const review = buildReview({ candidate, form, official: true });
const row = (id) => review.rows.find((r) => r.id === id);
ok(!/\[object|undefined|null/.test(JSON.stringify(review.rows.map((r) => [r.text, r.current, r.note]))), "no object, undefined or null in any text");
ok(row("shadesPage").text === "110 #FADCBA", "shades read as text: " + row("shadesPage").text);
ok(!row("shadesPage").ticked && !row("shadesGuess").ticked, "shades are not ticked when the form has shades");
ok(row("name").ticked && !row("brand").ticked, "empty is ticked, a different value is not");
ok(row("description").state === "unavailable" && row("barcode").state === "unavailable" && !row("barcode").selectable, "missing values are unavailable");
ok(review.uncoloured.length === 1 && review.uncoloured[0].name === "Plum", "the shade with no colour is kept apart");
const fresh = buildReview({ candidate, form: { ...form, shades: [] }, official: true });
ok(fresh.rows.find((r) => r.id === "shadesPage").ticked && !fresh.rows.find((r) => r.id === "shadesGuess").ticked, "an estimate is never ticked by itself");
ok(!buildReview({ candidate, form, official: false }).rows.find((r) => r.id === "name").ticked, "an unofficial site is not ticked");
ok(!buildReview({ candidate: { ...candidate, ingredients: ["Aqua"] }, form, official: true }).rows.find((r) => r.id === "ingredients").ticked, "a short list is not ticked");
const picked = chosen(review, ["name", "shadesGuess"]);
ok(picked.plan.filter((r) => r.apply).map((r) => r.key).join() === "name" && picked.shades.length === 1 && picked.shades[0].hex === "#C4A08C", "only the ticked rows are taken");
console.log(`checks made: ${checks}`); console.log(failed ? `${failed} FAILED` : "ALL PASSED"); process.exit(failed ? 1 : 0);
