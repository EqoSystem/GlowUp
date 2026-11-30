// Builds _Shared/data/inciNames.json: the list of official INCI ingredient names (with each one's EU CosIng substance id)
// that the INCI parser (_Shared/inciNames.js) checks a pasted ingredient list against (30 Nov 2026, owner QA).
//
// Source (data, never run; download it into its own folder first):
//   curl -L -o <dir>/beautee.csv https://raw.githubusercontent.com/beauteeru/cosmetic-ingredients-dataset/main/ingredients.csv
//   node tools/buildInciNames.mjs <dir>/beautee.csv
// BEAUTEE "Cosmetic Ingredients Dataset (Lite)", MIT licence: INCI name, CosIng substance id, CAS, EC, PubChem id (28,353 names
// on 30 Nov 2026). Only the name and the CosIng id are kept, one "name|id" per line, so the file stays small.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseCsv, recordsOf } from "./csvTools.mjs";

const [file] = process.argv.slice(2);
if (!file) { console.error("Give the BEAUTEE ingredients.csv"); process.exit(1); }
const { records } = recordsOf(parseCsv(readFileSync(file, "utf8")));
const seen = new Set(), lines = [];
records.forEach((r) => {
    const name = String(r.name || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (name.length < 2 || name.length > 160 || name.includes("|") || name.includes("\n")) return;
    if (seen.has(name)) return;
    seen.add(name);
    const id = /^\d{1,8}$/.test(String(r.substanceid || "")) ? r.substanceid : "";
    lines.push(id ? `${name}|${id}` : name);
});
lines.sort();
const out = {
    credits: ["Cosmetic Ingredients Dataset (Lite), BEAUTEE. MIT licence. https://github.com/beauteeru/cosmetic-ingredients-dataset (INCI names with EU CosIng ids)"],
    builtAt: new Date().toISOString().slice(0, 10),
    count: lines.length,
    names: lines.join("\n")
};
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "_Shared", "data", "inciNames.json");
writeFileSync(target, JSON.stringify(out));
console.log(`${lines.length} INCI names written to ${target} (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
