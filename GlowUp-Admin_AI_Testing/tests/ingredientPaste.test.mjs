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

// ---- INCI parser (30 Nov 2026, owner QA): real labels from the Maybelline Philippines site ----
const MNY = "2056730 - INGREDIENTS: AQUA / WATER / EAU • VP/VA COPOLYMER • ALCOHOL (F.I.L. N70023606/1).G2056968 - INGREDIENTS: AQUA / WATER / EAU • GLYCERIN • PEG/PPG-14/4 DIMETHICONE • TRIISOPROPANOLAMINE ? [+/- MAY CONTAIN: CI 77266 [NANO] / BLACK 2 • CI 16035 / RED 40]. (F.I.L. N70025296/1).";
const mny = splitIngredientList(MNY);
same(mny.names, ["AQUA / WATER / EAU", "VP/VA COPOLYMER", "ALCOHOL", "GLYCERIN", "PEG/PPG-14/4 DIMETHICONE", "TRIISOPROPANOLAMINE", "CI 77266 (NANO) / BLACK 2", "CI 16035 / RED 40"],
    "batch codes, (F.I.L.) codes, [NANO] and a stray ? removed; two statements read as one list, each name once");
same(mny.mayContainFrom, 6, "the May contain part starts at the colours");
same(splitIngredientList("Talc, Mica").mayContainFrom, -1, "no May contain part");
same(splitIngredientList("Talc, Mica. May contain: Talc, CI 77491").mayContainFrom, 2, "a name already in the list stays in the main part");
const boxText = joinIngredientList(mny.names, mny.mayContainFrom);
same(boxText.includes(", May contain: CI 77266"), true, "the box shows the May contain group as the pack does");
same(splitIngredientList(boxText), { names: mny.names, skipped: [], mayContainFrom: 6 }, "box text reads back to the same list and the same May contain place");
same(joinIngredientList(["Talc", "Mica"], 0), "Talc, Mica", "May contain at the very start is not written");
same(nameVariants("CI 77266 (NANO) / BLACK 2").includes("CI 77266"), true, "the nano form is tried as its CI number");
same(nameVariants("CI 77266 (NANO)").includes("NANO"), false, "NANO is never a name of its own");

// 4 Dec 2026 (owner PDF, maybelline.com): a name broken after its hyphen is one name; "May contain" is its own group
{
    const r = splitIngredientList("AQUA / WATER, BIS- PEG/PPG-14/14 DIMETHICONE, GLYCERIN, • +/- MAY CONTAIN CI 77891 / TITANIUM DIOXIDE, CI 77491, MICA");
    same(r.names, ["AQUA / WATER", "BIS-PEG/PPG-14/14 DIMETHICONE", "GLYCERIN", "CI 77891 / TITANIUM DIOXIDE", "CI 77491", "MICA"], "BIS- PEG joined, order kept");
    same(r.mayContainFrom, 3, "May contain starts at the colours");
    same(joinIngredientList(r.names, r.mayContainFrom), "AQUA / WATER, BIS-PEG/PPG-14/14 DIMETHICONE, GLYCERIN, May contain: CI 77891 / TITANIUM DIOXIDE, CI 77491, MICA", "the box shows the May contain group");
    same(names("Aqua - Water, Peg-10 Dimethicone, 1,2-Hexanediol"), ["Aqua - Water", "Peg-10 Dimethicone", "1,2-Hexanediol"], "other hyphens are left as printed");
}

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
