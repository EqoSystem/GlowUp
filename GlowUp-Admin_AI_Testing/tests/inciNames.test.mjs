// node tests/inciNames.test.mjs  -  the INCI parser's "identify" step (_Shared/inciNames.js) against the shipped list of
// official INCI names (_Shared/data/inciNames.json, BEAUTEE, built by tools/buildInciNames.mjs). No network.
import { readFileSync } from "node:fs";
import { buildIndex, identify, suggest, isInciName, inciOptions } from "../_Shared/inciNames.js";
import { splitIngredientList } from "../_Shared/ingredientPaste.js";

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

// a small list first: the rules
const small = buildIndex("water|92472\nglycerin|33960\nphenoxyethanol|35910\nci 77266|53011\ndimethicone crosspolymer|55559\nfragrance|76219\nci 77491|33040");
ok(small.size === 7, "seven names");
ok(identify(small, "GLYCERIN").state === "inci" && identify(small, "GLYCERIN").cosingId === "33960", "a name in any case, with its CosIng id");
ok(identify(small, "Aqua").inci === "AQUA" && identify(small, "Aqua").cosingId === "92472", "AQUA is shown as printed (the EU name), with water's id");
ok(identify(small, "AQUA / WATER / EAU").state === "inci", "a slash name through one of its parts");
ok(identify(small, "Parfum").state === "inci", "PARFUM is the label word for fragrance");
ok(identify(small, "Iron Oxides").state === "inci", "IRON OXIDES is the colour CI 77491");
ok(identify(small, "CI 77266 (NANO) / BLACK 2").inci === "CI 77266", "a nano colour through its CI number");
ok(identify(small, "Water (Aqua)").state === "inci", "a bracket name");
ok(identify(small, "PHENOXYETANOL").suggestion === "PHENOXYETHANOL", "one letter missing: the official spelling is suggested");
ok(identify(small, "DIMETHICONE CROSPOLYMER").suggestion === "DIMETHICONE CROSSPOLYMER", "a typo in a two-word name");
ok(identify(small, "Glitter magic dust").state === "none" && identify(small, "Glitter magic dust").suggestion === "", "a made-up name: not recognised, no guess");
ok(suggest(small, "Glyc") === "", "a short word gets no suggestion");
ok(suggest(buildIndex("abcdefg\nabcdefh"), "abcdefx") === "", "two equally near names: no suggestion (it would be a guess)");

// the real list: the ingredient list in the owner's QA screenshot (30 Nov 2026) is all official INCI names
const data = JSON.parse(readFileSync(new URL("../_Shared/data/inciNames.json", import.meta.url), "utf8"));
ok(data.count > 25000 && /BEAUTEE/.test(data.credits[0]), `the shipped list (${data.count} names) with its credit`);
const index = buildIndex(data.names);
const owner = "CYCLOPENTASILOXANE, AQUA / WATER, ETHYLHEXYL METHOXYCINNAMATE, DIMETHICONE CROSSPOLYMER, GLYCERIN, ISOTRIDECYL ISONONANOATE, PEG-9 POLYDIMETHYLSILOXYETHYL DIMETHICONE, DISTEARDIMONIUM HECTORITE, PHENOXYETHANOL, PEG-10 DIMETHICONE, HYDROLYZED WHEAT PROTEIN/PVP CROSSPOLYMER, DISODIUM STEAROYL GLUTAMATE, CHLORPHENESIN, METHYLPARABEN, LYCIUM BARBARUM FRUIT EXTRACT, ACRYLATES COPOLYMER, POTASSIUM SORBATE, ETHYLPARABEN, TOCOPHEROL, ASCORBYL PALMITATE, PANTHENOL, PEG-9, ALUMINUM HYDROXIDE, CITRIC ACID, SODIUM PCA, UREA, TREHALOSE";
const names = splitIngredientList(owner).names;
const missed = names.filter((n) => identify(index, n).state !== "inci");
ok(names.length === 27 && missed.length === 0, "all 27 names of the owner's list are official INCI names: missed " + JSON.stringify(missed));
const mny = splitIngredientList("2056730 - INGREDIENTS: AQUA / WATER / EAU • VP/VA COPOLYMER • GLYCERIN • PEG/PPG-14/4 DIMETHICONE • TRIISOPROPANOLAMINE ? [+/- MAY CONTAIN: CI 77266 [NANO] / BLACK 2 • CI 16035 / RED 40]. (F.I.L. N70025296/1).").names;
ok(mny.every((n) => identify(index, n).state === "inci"), "a Maybelline label is all official names: " + JSON.stringify(mny.filter((n) => identify(index, n).state !== "inci")));
ok(identify(index, "PHENOXYETANOL").suggestion === "PHENOXYETHANOL", "a typo against the real list");
const t = Date.now();
for (let i = 0; i < 20; i++) names.forEach((n) => identify(index, n));
ok(Date.now() - t < 1500, `fast enough to run on every keystroke (${Date.now() - t} ms for 540 names)`);

// ---- 4 Dec 2026 (owner QA): Maybelline US prints its list with only spaces between the names (Fit Me Matte + Poreless) ----
const SPACES = "Full Ingredient List: G853331 INGREDIENTS: AQUA / WATER / EAU CYCLOHEXASILOXANE NYLON-12 ISODODECANE ALCOHOL DENAT. CYCLOPENTASILOXANE PEG-10 DIMETHICONE CETYL PEG/PPG-10/1 DIMETHICONE PEG-20 POLYGLYCERYL-4 ISOSTEARATE DISTEARDIMONIUM HECTORITE PHENOXYETHANOL MAGNESIUM SULFATE DISODIUM STEAROYL GLUTAMATE HDI/TRIMETHYLOL HEXYLLACTONE CROSSPOLYMER TITANIUM DIOXIDE METHYLPARABEN ACRYLATES COPOLYMER TOCOPHEROL BUTYLPARABEN ALUMINUM HYDROXIDE ALUMINA SILICA GLYCERIN [+/- MAY CONTAIN / PEUT CONTENIR CI 77891 / TITANIUM DIOXIDE CI 77491, CI 77492, CI 77499 / IRON OXIDES ] F.I.L. D166390/3";
const opts = inciOptions(index);
const spaced = splitIngredientList(SPACES, opts);
ok(spaced.names.length === 28, `28 names from a list with no commas (got ${spaced.names.length})`);
ok(spaced.names[0] === "AQUA / WATER / EAU" && spaced.names[4] === "ALCOHOL DENAT" && spaced.names[7] === "CETYL PEG/PPG-10/1 DIMETHICONE"
    && spaced.names[14] === "HDI/TRIMETHYLOL HEXYLLACTONE CROSSPOLYMER" && spaced.names[23] === "GLYCERIN", "multi-word names kept whole, in the printed order");
ok(spaced.mayContainFrom === 24 && spaced.names[24] === "CI 77891 / TITANIUM DIOXIDE" && spaced.names[27] === "CI 77499 / IRON OXIDES", "the May contain colours, each with its other name");
ok(!spaced.names.some((n) => /G853331|D166390|F\.I\.L/.test(n)), "batch code and formula code are not ingredients");
ok(splitIngredientList(SPACES).names.length < 10, "without the INCI list loaded, commas only (as before)");
// nothing changes for a list that has commas, a mixed-case name, or a sentence
const commas = splitIngredientList(owner, opts).names;
ok(commas.length === 27 && commas.includes("PEG-9 POLYDIMETHYLSILOXYETHYL DIMETHICONE"), "a comma list reads the same as before");
ok(splitIngredientList("Water (Aqua), Mica, Titanium Dioxide", opts).names.join("|") === "Water (Aqua)|Mica|Titanium Dioxide", "mixed-case names are never split by spaces");
ok(splitIngredientList("This foundation gives a smooth matte finish that lasts all day long for oily skin", opts).names.length === 0, "a sentence is not cut into names");
ok(isInciName(index, "alcohol denat.") && !isInciName(index, "AQUA / WATER CYCLOHEXASILOXANE"), "isInciName: one whole name only");

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
