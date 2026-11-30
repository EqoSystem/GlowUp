import { startingList } from "../_Shared/classificationRules.js";
import { FUNCTION_TABLE, cleanFunction, splitFunctions, classForFunctions, classesForFunctions, purposeForFunctions } from "../_Shared/cosingClassMap.js";

let checks = 0, failed = 0;
const check = (ok, what) => { checks++; if (!ok) { failed++; console.log("FAILED: " + what); } };
const equal = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), `${what} (got ${JSON.stringify(a)})`);

const ids = startingList().map((c) => c.id);
FUNCTION_TABLE.forEach(([fn, id]) => check(ids.includes(id), `"${fn}" points at a starting classification (${id})`));

equal(cleanFunction("Hair condi- tioning"), "hair conditioning", "a line-break hyphen of the PDF is removed");
equal(splitFunctions("Film  forming/hair conditioning"), ["film forming", "hair conditioning"], "the inventory's / list is split and cleaned");
equal(splitFunctions("EMOLLIENT; EMULSIFYING"), ["emollient", "emulsifying"], "a ; list (PubChem) is split too");

equal(splitFunctions(["SKIN CONDITIONING", "SKIN CONDITIONING - EMOLLIENT"]), ["skin conditioning", "emollient"], "current CosIng sub-types: the sub-type is the function");
equal(splitFunctions(["SKIN CONDITIONING - MISCELLANEOUS", "COLORANT", "EMULSION STABILIZING"]), ["skin conditioning", "cosmetic colorant", "emulsion stabilising"], "miscellaneous, colorant and US spelling");
equal(classForFunctions(["SKIN CONDITIONING", "SKIN CONDITIONING - EMOLLIENT"], ids), "emollient", "dicaprylyl carbonate (CosIng) is an emollient");
equal(classForFunctions(["SKIN CONDITIONING - OCCLUSIVE"], ids), "emollient", "occlusive counts as emollient");
equal(classForFunctions("Absorbent/bulking/opacifying/skin protecting", ids), "mattifier-absorbent", "talc: absorbent beats bulking and opacifying");
equal(classForFunctions("Emollient/emulsifying", ids), "emulsifier", "a formula-building job beats a skin-feel job");
equal(classForFunctions("Cosmetic colorant/opacifying", ids), "colorant-pigment", "colour wins");
equal(classForFunctions("abrasive", ids), "", "a function with no GlowUp class gives no class");
equal(classForFunctions("emollient", ["other"]), "", "a class missing from the database is never written");

equal(classForFunctions("binding/emulsion stabilising/viscosity controlling", ids, "MICROCRYSTALLINE WAX"), "wax-structuring-agent", "a wax that builds texture is a structuring agent");
equal(classForFunctions("emollient", ids, "CERA ALBA"), "emollient", "a wax with only a skin-feel job keeps that class");
check(classesForFunctions("binding/film forming", "CANDELILLA WAX").includes("wax-structuring-agent"), "an existing Wax class on a wax is not 'wrong'");
equal(classesForFunctions("emollient/emulsifying").sort(), ["emollient", "emulsifier"], "every class the functions allow");

equal(purposeForFunctions("Emollient/emulsifying"), "Helps oil and water mix; softens and smooths the skin.", "purpose in plain words, most important job first");
check(purposeForFunctions("Absorbent/bulking/opacifying/skin protecting/emollient/binding/anticaking/smoothing").length <= 120, "purpose fits 120 characters");
equal(purposeForFunctions("unknown thing"), "", "nothing known = empty purpose");

console.log(`${checks - failed} of ${checks} checks passed`);
if (failed) process.exit(1);
