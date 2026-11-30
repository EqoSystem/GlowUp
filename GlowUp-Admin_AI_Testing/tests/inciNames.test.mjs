// node tests/inciNames.test.mjs  -  the INCI parser's "identify" step (_Shared/inciNames.js) against the shipped list of
// official INCI names (_Shared/data/inciNames.json, BEAUTEE, built by tools/buildInciNames.mjs). No network.
import { readFileSync } from "node:fs";
import { buildIndex, identify, suggest } from "../_Shared/inciNames.js";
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

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
