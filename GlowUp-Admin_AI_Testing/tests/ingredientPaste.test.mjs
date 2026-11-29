// node tests/ingredientPaste.test.mjs  -  the pasted-label reader of the Add Product form (_Shared/ingredientPaste.js)
import { splitIngredientList, joinIngredientList, nameVariants, isKnownName } from "../_Shared/ingredientPaste.js";

let checks = 0, failed = 0;
const same = (a, b, label) => { checks++; const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { failed++; console.log("FAIL", label, "\n  got     ", JSON.stringify(a), "\n  expected", JSON.stringify(b)); } };
const names = (t) => splitIngredientList(t).names;

same(names("Dimethicone, Isododecane, Mica, Parfum"), ["Dimethicone", "Isododecane", "Mica", "Parfum"], "a plain list");
same(names("Ingredients: Aqua, Glycerin."), ["Aqua", "Glycerin"], "heading and full stop removed");
same(names("INGREDIENTS : Aqua; Glycerin"), ["Aqua", "Glycerin"], "heading with a space before the colon, semicolons");
same(names("Aqua, 1,2-Hexanediol, Talc"), ["Aqua", "1,2-Hexanediol", "Talc"], "1,2-Hexanediol stays one name");
same(names("Mica (CI 77019, CI 77891), Talc"), ["Mica (CI 77019, CI 77891)", "Talc"], "a comma inside brackets stays");
same(names("Talc, Mica. May contain: CI 77491, CI 77492."), ["Talc", "Mica", "CI 77491", "CI 77492"], "May contain colours kept");
same(names("Talc, Mica [+/-: CI 77491, CI 77492, CI 77499]"), ["Talc", "Mica", "CI 77491", "CI 77492", "CI 77499"], "+/- bracket list kept");
same(names("Talc, Mica (+/-) CI 77491"), ["Talc", "Mica", "CI 77491"], "(+/-) marker");
same(names("Aqua\nGlycerin\n\nTalc"), ["Aqua", "Glycerin", "Talc"], "one per line");
same(names("• Aqua\n• Glycerin"), ["Aqua", "Glycerin"], "bullets");
same(names("Aqua*, Glycerin†, Shea Butter*\n*Organic ingredient"), ["Aqua", "Glycerin", "Shea Butter"], "footnote marks and the footnote line");
same(splitIngredientList("Aqua*, Glycerin\n*Organic ingredient").skipped, ["*Organic ingredient"], "the footnote is shown as skipped");
same(names("Aqua, aqua, AQUA, Glycerin"), ["Aqua", "Glycerin"], "repeats kept once, first spelling");
same(names("Aqua/Water/Eau, Glycerin"), ["Aqua/Water/Eau", "Glycerin"], "slash names stay as printed");
same(names("Aqua, Please refer to the product packaging for the most up to date list"), ["Aqua"], "a sentence is not an ingredient");
same(splitIngredientList("Aqua, Please refer to the product packaging for the most up to date list").skipped.length, 1, "...and it is shown as skipped");
same(names("Composition: Talc, Mica, and, Silica"), ["Talc", "Mica", "Silica"], "a lone 'and' dropped");
same(names("Vitamin E (Tocopherol, Tocopheryl Acetate, Talc"), ["Vitamin E (Tocopherol)", "Tocopheryl Acetate", "Talc"], "an unclosed bracket does not swallow the list");
same(names("Talc), Mica"), ["Talc", "Mica"], "a stray ) is dropped");
same(names(""), [], "empty");
same(names("Ingrédients: Aqua, Glycérine"), ["Aqua", "Glycérine"], "French heading");

// idempotent: what the box shows reads back to the same list
for (const t of ["Ingredients: Aqua, 1,2-Hexanediol, Mica (CI 77019, CI 77891). May contain: CI 77491.", "Talc\nMica\nSilica"]) {
    const once = names(t);
    same(names(joinIngredientList(once)), once, "join then split gives the same list: " + t.slice(0, 30));
}

same(nameVariants("Aqua/Water/Eau"), ["Aqua/Water/Eau", "Aqua", "Water", "Eau"], "slash variants");
same(nameVariants("Water (Aqua)"), ["Water (Aqua)", "Water", "Aqua"], "bracket variants");
same(nameVariants("Mica (CI 77019)"), ["Mica (CI 77019)", "Mica"], "a CI number in brackets is not another name");
const key = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");
const library = new Set(["water", "glycerin"]);
same(isKnownName("Aqua/Water/Eau", (k) => library.has(k), key), true, "known through one slash part");
same(isKnownName("Parfum", (k) => library.has(k), key), false, "unknown name");

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
