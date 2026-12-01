// Ingredient Curator: Import from URL and Search INCI database (owner, 2 Dec 2026). Run: node tests/ingredientSources.test.mjs
import { readFileSync } from "fs";
import { parseSourceUrl, searchInci, nameOfCosingId } from "../_Admin_Ingredient_Curator/ingredientSources.js";
import { buildIndex } from "../_Shared/inciNames.js";

let checks = 0, failed = 0;
const check = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

// ---- links ----
const cos = parseSourceUrl("https://ec.europa.eu/growth/tools-databases/cosing/details/56441");
check(cos.site === "cosing" && cos.cosingId === "56441", "an official CosIng page gives its id");
check(!!parseSourceUrl("https://ec.europa.eu/growth/tools-databases/cosing/").error, "the CosIng search page itself is refused with a reason");
const pc = parseSourceUrl("https://pubchem.ncbi.nlm.nih.gov/compound/936");
check(pc.site === "pubchem" && pc.cid === "936", "a PubChem compound number");
const pcName = parseSourceUrl("https://pubchem.ncbi.nlm.nih.gov/compound/Niacinamide");
check(pcName.site === "pubchem" && pcName.name === "Niacinamide", "a PubChem name page");
const cm = parseSourceUrl("https://cosmileeurope.eu/inci/detail/9384/sodium-hyaluronate/");
check(cm.site === "cosmile" && cm.name === "sodium hyaluronate", "COSMILE: the name in the address");
check(parseSourceUrl("https://cosmileeurope.eu/de/inci/inhaltsstoff/9443/niacinamide/").name === "niacinamide", "COSMILE in another language (address format seen 2 Dec 2026)");
const cc = parseSourceUrl("https://cosingchecker.com/ingredients/glycerin");
check(cc.site === "cosingchecker" && cc.name === "glycerin", "CosIng Checker: the name in the address");
check(/cannot be imported/.test(parseSourceUrl("https://incidecoder.com/ingredients/niacinamide").error || ""), "another site is refused, and says which sites work");
check(/https/.test(parseSourceUrl("http://pubchem.ncbi.nlm.nih.gov/compound/936").error || ""), "http is refused");
check(!!parseSourceUrl("niacinamide").error, "a word that is not a link is refused");

// ---- the INCI list ----
const data = JSON.parse(readFileSync(new URL("../_Shared/data/inciNames.json", import.meta.url), "utf8"));
const index = buildIndex(data.names);
const nia = searchInci(index, "niacinamide", () => false, 30);
check(nia.results[0] && nia.results[0].inci === "NIACINAMIDE", "the exact name comes first");
const known = searchInci(index, "Niacinamide", (n) => n.toLowerCase() === "niacinamide", 30);
check(known.results[0].inCurator === true, "a name the Curator has is marked");
const many = searchInci(index, "glycer", () => false, 5);
check(many.results.length === 5 && many.total > 5, "the list is capped and says how many match");
check(searchInci(index, "Hotdog", () => false, 30).results.length === 0, "a word that is no ingredient finds nothing");
check(searchInci(index, "a", () => false, 30).results.length === 0, "one letter is not a search");
const id = nia.results[0].cosingId;
check(!!id && nameOfCosingId(index, id) === "NIACINAMIDE", "a CosIng id gives its INCI name back");

console.log(failed ? `${failed} FAILED  (checks made: ${checks})` : `ALL PASSED  (checks made: ${checks})`);
process.exit(failed ? 1 : 0);
