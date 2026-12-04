// Add Ingredient: the User-Friendly Definition comes from a real source or stays empty (owner, 4 Dec 2026).
// The answers below are shortened copies of real PubChem replies seen on 4 Dec 2026. Run: node tests/ingredientDefinition.test.mjs
import { definitionFromPubchem, casFromPubchem } from "../_Shared/smartAdd.js";

let checks = 0, failed = 0;
const check = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

const glycerol = { InformationList: { Information: [
    { CID: 753, Title: "Glycerol" },
    { CID: 753, Description: "Glycerol is a triol with a structure of propane substituted at positions 1, 2 and 3 by hydroxy groups. It has a role as a geroprotector, an osmolyte, a detergent, a solvent, a mouse metabolite.", DescriptionSourceName: "ChEBI", DescriptionURL: "https://www.ebi.ac.uk/chebi/searchId.do?chebiId=CHEBI:17754" }
] } };
const def = definitionFromPubchem(glycerol, 753);
check(def && def.text === "Glycerol is a triol with a structure of propane substituted at positions 1, 2 and 3 by hydroxy groups.", "only the first sentence (the lab roles are left out)");
check(def && def.url.startsWith("https://www.ebi.ac.uk/chebi/"), "the ChEBI page is the source");
check(definitionFromPubchem(glycerol, 999) === null, "a text of another compound is never used");
check(definitionFromPubchem(glycerol, 0) === null, "no compound found: nothing");

// titanium dioxide: the first text is a California law notice, then ChEBI's definition
const tio2 = { InformationList: { Information: [
    { CID: 26042, Title: "Titanium dioxide" },
    { CID: 26042, Description: "Titanium dioxide (airborne, unbound particles of respirable size) can cause cancer according to California Labor Code.", DescriptionSourceName: "California Office of Environmental Health Hazard Assessment (OEHHA)", DescriptionURL: "https://oehha.ca.gov/" },
    { CID: 26042, Description: "Titanium dioxide is a titanium oxide with the formula TiO2. A naturally occurring oxide sourced from ilmenite, rutile and anatase, it has a wide range of applications.", DescriptionSourceName: "ChEBI", DescriptionURL: "https://www.ebi.ac.uk/chebi/searchId.do?chebiId=CHEBI:32234" }
] } };
const t = definitionFromPubchem(tio2, 26042);
check(t && t.text === "Titanium dioxide is a titanium oxide with the formula TiO2.", "a law or hazard notice is skipped; the ChEBI definition is used");

// Bacillus: PubChem has no compound, so nothing is made up
const notFound = { Fault: { Code: "PUGREST.NotFound", Message: "No CID found" } };
check(definitionFromPubchem(notFound, 0) === null && definitionFromPubchem(null, 0) === null, "no PubChem answer: the box stays empty");
check(definitionFromPubchem({ InformationList: { Information: [{ CID: 5, Description: "Something only one source says about it here.", DescriptionSourceName: "Some Vendor" }] } }, 5) === null, "only definition sources count");

// CAS numbers from the synonyms, to match CosIng's
const syn = { InformationList: { Information: [{ CID: 753, Synonym: ["glycerol", "glycerin", "56-81-5", "Glycerine", "1,2,3-Propanetriol", "EC 200-289-5"] }] } };
const cas = casFromPubchem(syn);
check(cas.length === 1 && cas[0] === "56-81-5", "the CAS number is read; other names and EC numbers are not");
check(casFromPubchem(notFound).length === 0, "no synonyms: no CAS");

console.log(failed ? `${failed} FAILED  (checks made: ${checks})` : `ALL PASSED  (checks made: ${checks})`);
process.exit(failed ? 1 : 0);
