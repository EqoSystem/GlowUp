// Resolve the Ingredient Curator's "Needs classification" entries in the LIVE database, from checked sources (30 Nov 2026, owner QA).
// Run by hand from this PC; the Curator page is never involved, so it cannot freeze.
//
//   1. node tools/downloadCatalogue.mjs                       full backup (read-only) -> ../GlowUp-Data_Backup_<date>/
//   2. node tools/classifyIngredients.mjs plan  --backup <dir> --inventory <EU csv>
//        Read-only. Looks every target up (CosIng Checker, the EU 2006 inventory, PubChem), caches the answers in <dir>,
//        writes <dir>/classify-plan.json, <dir>/descriptions-todo.json and <dir>/Ingredient_Classification_Preview.html.
//   3. node tools/classifyIngredients.mjs write --backup <dir> [--limit 25]
//        Needs FIREBASE_SERVICE_ACCOUNT_FILE (path of the key file, kept OUTSIDE the repo). Writes in batches of 25.
//        Before each batch the documents are read again and saved to <dir>/before-writes.json; an entry that changed since
//        the backup is skipped (an admin edited it), and each write only succeeds if the document did not change in between.
//        Resumable: entries already written (write-log.json) are skipped.
//   4. node tools/classifyIngredients.mjs restore --backup <dir>   puts every written field back as it was.
//   5. node tools/classifyIngredients.mjs report  --backup <dir> --out <file.html>
//
// What is written (only empty or automatic boxes; nothing an admin typed is replaced; riskLevel and flags are never touched):
//   classificationId (from the official functions, _Shared/cosingClassMap.js), purpose, chemicalDescription, aliases,
//   description (only when empty, from descriptions.json written by a person/Claude from the facts), the matching
//   *SourceUrl fields, sources[], needsVerification + verificationNote, updatedAt (so phones pick the change up).
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import crypto from "node:crypto";
import { buildIndex, identify } from "../_Shared/inciNames.js";
import { nameVariants } from "../_Shared/ingredientPaste.js";
import { aliasesFromPubchem, descriptionFromPubchem, friendlyStarter } from "../_Shared/smartAdd.js";
import { aliasesWithInci, needsClassification } from "../_Shared/classificationRules.js";
import { classForFunctions, classesForFunctions, purposeForFunctions, splitFunctions } from "../_Shared/cosingClassMap.js";

const PROJECT = "glowup-admin-portal";
const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const API = "https://firestore.googleapis.com/v1/";
const here = path.dirname(fileURLToPath(import.meta.url));
const AGENT = "GlowUpAdmin/1.0 (one-time ingredient classification)";
const EU_DATASET = "EU Inventory of cosmetic ingredients (Decision 96/335/EC as amended by 2006/257/EC), NORMAN S13, CC BY 4.0 | https://zenodo.org/records/3959386";
const EU_DATASET_URL = "https://zenodo.org/records/3959386";
const BATCH = 25;
// --gaps (2 Dec 2026, owner: "complete all existing ingredient records"): also entries that HAVE a classification but miss their
// Purpose or other names. On those, the classification is never changed; only empty boxes are filled, from the same checked sources.
const GAPS = process.argv.includes("--gaps");
const MAX_SOURCES = 10;
// the custom class "Film-Forming Agent" means the same as the starting "Film former": an entry already in it is not "wrong"
const SAME_CLASS = { "film-former": ["mmDxt93dGJBqJyvMwxKe"] };

const args = process.argv.slice(2);
const mode = args[0];
const opt = (name, fallback = "") => { const i = args.indexOf("--" + name); return i > 0 && args[i + 1] ? args[i + 1] : fallback; };
const backup = path.resolve(opt("backup", path.join(here, "..", "..", "GlowUp-Data_Backup_" + new Date().toISOString().slice(0, 10))));
const file = (name) => path.join(backup, name);
const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flat = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "");
const clean = (t) => String(t || "").replace(/\s+/g, " ").trim();
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------------------------------------------------------- sources (cached, polite)
const cachePath = () => file("lookup-cache.json");
let cache = null, cacheDirty = 0;
const saveCache = () => { if (cache) writeFileSync(cachePath(), JSON.stringify(cache), "utf8"); cacheDirty = 0; };
const lastCall = {};
async function getJson(url, host, gapMs) {
    cache = cache || readJson(cachePath(), {});
    if (url in cache) return cache[url];
    for (let attempt = 1; attempt <= 4; attempt++) {
        const wait = (lastCall[host] || 0) + gapMs - Date.now();
        if (wait > 0) await sleep(wait);
        lastCall[host] = Date.now();
        try {
            const r = await fetch(url, { headers: { "User-Agent": AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(25000) });
            if (r.status === 404) { cache[url] = null; break; }
            if (r.status === 429 || r.status === 503) { await sleep(Math.min(120, Number(r.headers.get("retry-after")) || 10 * attempt) * 1000); continue; }
            if (!r.ok) { if (attempt === 4) return undefined; await sleep(2000 * attempt); continue; }
            cache[url] = await r.json();
            break;
        } catch (error) { if (attempt === 4) return undefined; await sleep(2000 * attempt); }
    }
    if (++cacheDirty >= 20) saveCache();
    return cache[url];
}
const pubchem = (pathPart) => getJson("https://pubchem.ncbi.nlm.nih.gov/rest/" + pathPart, "pubchem", 260);   // under 4 a second
const cosingChecker = (name, pageNo = 1) => getJson("https://cosingchecker.com/api/v1/ingredients/?q=" + encodeURIComponent(name) + "&per_page=50" + (pageNo > 1 ? "&page=" + pageNo : ""), "cosing", 1500);

function parseCsv(text) {
    const rows = []; let row = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += c; }
        else if (c === '"') quoted = true;
        else if (c === ",") { row.push(field); field = ""; }
        else if (c === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
        else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows;
}

/** The EU 2006 inventory: flat INCI name -> { inci, cas, chem, functions }. */
function loadInventory(csvPath) {
    const rows = parseCsv(readFileSync(csvPath, "latin1"));
    const head = rows.shift().map((h) => h.trim());
    const col = (name) => head.indexOf(name);
    const [ci, cc, ch, cf] = [col("INCI name"), col("CAS No"), col("Chem/IUPAC Name"), col("Function")];
    if ([ci, cc, ch, cf].some((i) => i < 0)) throw new Error("The inventory file does not have the expected columns.");
    const map = new Map();
    rows.forEach((r) => { const k = flat(r[ci]); if (k && !map.has(k)) map.set(k, { inci: clean(r[ci]), cas: clean(r[cc]), chem: clean(r[ch]), functions: splitFunctions(r[cf]) }); });
    return map;
}

const singleCas = (cas) => { const m = /^\s*(\d{2,7}-\d{2}-\d)\s*$/.exec(String(cas || "")); return m ? m[1] : ""; };
const synonymsOf = (json) => { const i = json && json.InformationList && json.InformationList.Information && json.InformationList.Information[0]; return i && Array.isArray(i.Synonym) ? i.Synonym : []; };

/** The PubChem compound that is really this ingredient: found by CAS and listing the INCI name, or found by name and listing the CAS. */
// A polymer, a mixture or a natural material is not ONE molecule: a PubChem compound page cannot be it (PubChem files
// dimethiconol's CAS under the monomer dimethylsilanediol). CosIng's own text describes these instead.
export const NOT_ONE_MOLECULE = /dimethicon|methicone|siloxane|silsesquioxane|silicate\b|polymer|\bpeg-|\bppg-|eth-\d|polyglyceryl|polysorbate|acrylate|nylon|hydrolyzed|extract|\boil\b|butter|\bwax\b|\bcera\b|juice|ferment|lysate|glycerides|flower water|leaf water|fruit water|\bgum\b|starch|cellulose|protein|peptide|\bmica\b|clay|talc|kaolin|alkanes?\b|isoparaffin|petrolatum|lanolin|\bci \d/i;
const casNumbers = (cas) => Array.from(new Set(String(cas || "").match(/\d{2,7}-\d{2}-\d/g) || []));

/**
 * The PubChem compound that is really this ingredient (30 Nov 2026, made strict): its synonyms must list the INCI name AND one of
 * CosIng's CAS numbers. No CAS number, or a polymer / mixture (NOT_ONE_MOLECULE) = no compound (before, a name search alone was
 * accepted when CosIng gave two CAS numbers or none, and that proves nothing).
 */
async function verifiedCid(inci, cas) {
    const numbers = casNumbers(cas);
    if (!numbers.length || NOT_ONE_MOLECULE.test(inci)) return { cid: 0, synonyms: null };
    const tries = numbers.map((n) => "pug/compound/name/" + encodeURIComponent(n) + "/synonyms/JSON").concat("pug/compound/name/" + encodeURIComponent(inci) + "/synonyms/JSON");
    for (const by of tries) {
        const json = await pubchem(by);
        const list = synonymsOf(json).map(flat);
        if (list.includes(flat(inci)) && numbers.some((n) => list.includes(flat(n)))) return { cid: Number(json.InformationList.Information[0].CID) || 0, synonyms: json };
    }
    return { cid: 0, synonyms: null };
}

/** The CIR ingredient status page PubChem links for exactly this ingredient, or "". */
async function cirPage(cid, inci) {
    const json = await pubchem("pug_view/data/compound/" + cid + "/JSON?heading=Use+Classification");
    const refs = new Map(((json && json.Record && json.Record.Reference) || []).map((r) => [r.ReferenceNumber, r]));
    let found = "";
    const walk = (s) => { (s.Section || []).forEach(walk); (s.Information || []).forEach((i) => {
        const ref = refs.get(i.ReferenceNumber);
        const text = i.Value && i.Value.StringWithMarkup && i.Value.StringWithMarkup[0] ? i.Value.StringWithMarkup[0].String : "";
        if (!found && ref && /Cosmetic Ingredient Review/i.test(ref.SourceName) && flat(text.replace(/^CIR ingredient:\s*/i, "")) === flat(inci) && /^https:\/\/cir-reports\.cir-safety\.org\//.test(ref.URL || "")) found = ref.URL;
    }); };
    if (json && json.Record) walk(json.Record);
    return found;
}

// ---------------------------------------------------------------- plan
const STARTER = /^.{2,90} is an? [a-z /-]+ used in make-up\.$/;
const NOT_ONE_NAME = /may contain|patent|\+\/-|^crosspolymer$|^plant oil$|^\W|\d{5}\/\d/i;

async function plan() {
    const inventoryPath = opt("inventory");
    if (!inventoryPath) throw new Error("Give --inventory <EUCOSMETICS_Decision_96-335-EC_all.csv>.");
    const inventory = loadInventory(inventoryPath);
    const inci = buildIndex(JSON.parse(readFileSync(path.join(here, "..", "_Shared", "data", "inciNames.json"), "utf8")).names);
    const classes = readJson(file("classifications.raw.json"), { documents: [] }).documents.map((d) => ({ id: d.name.split("/").pop(), name: d.fields.name.stringValue }));
    const classIds = classes.map((c) => c.id);
    const className = (id) => (classes.find((c) => c.id === id) || {}).name || "";
    const all = readJson(file("ingredients.json"), null);
    if (!all || !classes.length) throw new Error("Run downloadCatalogue.mjs first and save classifications.raw.json in " + backup);
    const live = all.filter((i) => !i.binned);
    const targets = live.filter((i) => needsClassification(i, classes) || (i.reviewed !== true && (i.detailsAutoChecked || i.via === "product-auto"))
            || (GAPS && (!clean(i.purpose) || (i.aliases || []).length === 0)))
        .slice(0, Number(opt("first", "0")) || Infinity);   // --first N: a short trial
    const drafts = readJson(file("descriptions.json"), {});
    const out = [];
    let n = 0;
    for (const item of targets) {
        n++;
        if (n % 25 === 0) { console.log(`  ${n} of ${targets.length}`); saveCache(); }
        const lacks = needsClassification(item, classes);
        const entry = { id: item["@id"], name: item.name, updated: item["@updated"], scope: lacks ? "needs-classification" : "auto-guessed", before: {}, patch: {}, evidence: {}, result: "" };
        const verify = (why) => {
            if (lacks) { entry.result = "verify"; entry.patch = { needsVerification: true, verificationNote: why.slice(0, 200) }; }
            else entry.result = "unchanged";
            entry.note = why;
            out.push(entry);
        };
        const name = clean(item.name);
        if (NOT_ONE_NAME.test(name) || name.length < 3) { verify("The name is not one ingredient name (it holds extra label text). Fix the name first."); continue; }

        // 1. the official INCI name: the whole name, else each spelling; two different ingredients in one name = not resolvable
        // "Rosmarinus Officinalis (Rosemary) Leaf Extract": the INCI name has no everyday name in the middle
        const noMiddle = clean(name.replace(/\s*\([^()]*\)\s*(?=\S)/g, " "));
        const spellings = nameVariants(name).concat(noMiddle !== name ? [noMiddle] : [], (item.aliases || []).map(clean));
        let hit = identify(inci, name);
        if (hit.state !== "inci" && noMiddle !== name) hit = identify(inci, noMiddle);
        if (hit.state !== "inci") for (const a of item.aliases || []) { hit = identify(inci, a); if (hit.state === "inci") break; }
        if (name.includes("/")) {
            const parts = name.split("/").map((p) => identify(inci, p.trim())).filter((h) => h.state === "inci");
            const ids = new Set(parts.map((p) => p.cosingId));
            if (flat(name) !== flat(hit.inci || "") && ids.size > 1) { verify(`The name holds ${ids.size} different INCI ingredients (${parts.map((p) => p.inci).join(", ")}).`); continue; }
        }
        let inciName = hit.state === "inci" ? hit.inci : "";
        // 2. the official functions: current CosIng (via CosIng Checker), else the EU 2006 inventory
        let fn = null;
        const askName = clean(inciName || name).replace(/\s*\/\s*/g, "/");   // "ACRYLAMIDE/ SODIUM ..." (BEAUTEE spacing) is not found by the index
        // the exact entry: its INCI name, or one of CosIng's own official names (INN, Ph. Eur.: "Butylated Hydroxytoluene" is INCI "BHT");
        // a short name has many partial matches, so up to 3 pages of 50 are read
        const officialNames = (x) => [x.inci_name, x.inn_name, x.ph_eur_name].filter(Boolean).map(flat);
        const wanted = [askName, noMiddle].concat(nameVariants(name)).map(flat);   // the entry's own spellings, never its (older, unchecked) aliases
        const pickHit = (answer) => (answer && Array.isArray(answer.results) ? answer.results.find((x) => x && officialNames(x)[0] === flat(askName)) || answer.results.find((x) => x && officialNames(x).some((k) => wanted.includes(k))) : null);
        let cc = await getJson("https://cosingchecker.com/api/v1/ingredients/?q=" + encodeURIComponent(askName) + "&per_page=10", "cosing", 1500);   // the first answer (cached)
        let ccHit = pickHit(cc);
        if (!ccHit && cc && cc.next) cc = await cosingChecker(askName, 1);
        for (let pageNo = 1; !ccHit && cc && Array.isArray(cc.results); pageNo++) {
            ccHit = cc.results.find((x) => x && officialNames(x)[0] === flat(askName)) || cc.results.find((x) => x && officialNames(x).some((k) => wanted.includes(k)));
            if (ccHit || !cc.next || pageNo >= 3) break;
            cc = await cosingChecker(askName, pageNo + 1);
        }
        const ccFunctions = ccHit ? splitFunctions(Array.isArray(ccHit.functions) ? ccHit.functions : String(ccHit.function || "").split(",")) : [];
        if (ccHit && ccFunctions.length) {
            fn = { source: "cosing", inci: clean(ccHit.inci_name), cas: clean(ccHit.cas_number), chem: clean(ccHit.description), functions: splitFunctions(Array.isArray(ccHit.functions) ? ccHit.functions : String(ccHit.function).split(",")),
                page: ccHit.url ? "https://cosingchecker.com" + ccHit.url : "", ref: clean(ccHit.ref_number) };
        } else {
            const inv = [inciName].concat(spellings).map((s) => inventory.get(flat(s))).find(Boolean);
            if (inv && inv.functions.length) fn = Object.assign({ source: "eu2006", page: "" }, inv);
        }
        if (!fn) { verify(cc === undefined ? "CosIng Checker did not answer and the EU 2006 inventory does not list this name." : "No official cosmetic function found (CosIng, EU 2006 inventory) for this exact name." + (hit.suggestion ? ` Did you mean ${hit.suggestion}?` : "")); continue; }
        inciName = inciName || fn.inci.toUpperCase();
        entry.evidence = { inci: fn.inci, functions: fn.functions, functionSource: fn.source, cas: fn.cas, cosingPage: fn.page, officialText: fn.chem };

        // 3. the class
        const pick = classForFunctions(fn.functions, classIds, fn.inci) || "other";
        const allowed = classesForFunctions(fn.functions, fn.inci).flatMap((id) => [id].concat(SAME_CLASS[id] || []));
        const patch = {};
        if (lacks) { patch.classificationId = pick; entry.result = "classify"; }
        else if (GAPS && (!clean(item.purpose) || (item.aliases || []).length === 0)) { entry.result = "fill"; entry.scope = "gaps"; }
        else if (allowed.length && !allowed.includes(item.classificationId)) { patch.classificationId = pick; entry.result = "correct"; entry.before.classificationId = className(item.classificationId); }
        else entry.result = "confirmed";

        // 4. PubChem: only a compound proven to be this ingredient
        const pc = await verifiedCid(fn.inci, fn.cas);
        const pcPage = pc.cid ? "https://pubchem.ncbi.nlm.nih.gov/compound/" + pc.cid : "";
        entry.evidence.cid = pc.cid;
        const cir = pc.cid ? await cirPage(pc.cid, fn.inci) : "";
        entry.evidence.cir = cir;
        const fieldUrl = pcPage || EU_DATASET_URL;   // the page that shows the function for this ingredient

        if (entry.result !== "confirmed") {
            if (!clean(item.purpose)) { const p = purposeForFunctions(fn.functions); if (p) { patch.purpose = p; patch.purposeSourceUrl = pcPage || fn.page || EU_DATASET_URL; } }
            if (!clean(item.chemicalDescription)) {
                const official = fn.chem && fn.chem.length >= 25 ? fn.chem : "";
                let pcText = "";
                if (!official && pc.cid) pcText = descriptionFromPubchem(await pubchem("pug/compound/cid/" + pc.cid + "/description/JSON")).text;
                const text = official || pcText || fn.chem;
                if (text) { patch.chemicalDescription = text.slice(0, 600); patch.chemicalSourceUrl = official || !pcText ? (fn.page || fieldUrl) : pcPage; }
            }
            if ((item.aliases || []).length <= 1 && pc.synonyms) {
                const found = aliasesFromPubchem(pc.synonyms, name).aliases.filter((a) => flat(a) !== flat(name));
                if (found.length) { patch.aliases = aliasesWithInci(name, item.techName || "", (item.aliases || []).concat(found)).slice(0, 8); patch.aliasesSourceUrl = pcPage; }
            }
            const desc = clean(item.description);
            if (!desc && drafts[entry.id]) { patch.description = clean(drafts[entry.id]).slice(0, 600); patch.definitionSourceUrl = fn.page || fieldUrl; }
            else if (desc && STARTER.test(desc) && patch.classificationId) { const s = friendlyStarter(name, className(patch.classificationId).split("/")[0].trim()); if (s && s !== desc) { patch.description = s; entry.before.description = desc; } }
            if (!desc && !drafts[entry.id]) entry.needsDraft = true;
            const lines = (item.sources || []).map(String);
            const add = (line) => { if (line && !lines.some((l) => l.endsWith(line.split(" | ").pop()))) lines.push(line); };
            add(fn.page ? `CosIng (via CosIng Checker, CC BY 4.0), ref ${fn.ref || "?"} | ${fn.page}` : "");
            add(fn.source === "eu2006" ? EU_DATASET : "");
            add(pcPage ? "PubChem | " + pcPage : "");
            add(cir ? "Cosmetic Ingredient Review (CIR) status report | " + cir : "");
            if (lines.length !== (item.sources || []).length) patch.sources = lines.slice(0, MAX_SOURCES);
            if (item.needsVerification) { patch.needsVerification = false; patch.verificationNote = ""; }
            ["purpose", "chemicalDescription", "aliases", "description", "sources", "classificationId"].forEach((k) => { if (k in patch && !(k in entry.before)) entry.before[k] = item[k] ?? ""; });
        }
        entry.patch = patch;
        entry.newClass = patch.classificationId ? className(patch.classificationId) : className(item.classificationId);
        out.push(entry);
    }
    saveCache();
    writeFileSync(file("classify-plan.json"), JSON.stringify(out, null, 1), "utf8");
    const todo = out.filter((e) => e.needsDraft).map((e) => ({ id: e.id, name: e.name, class: e.newClass, functions: e.evidence.functions, official: e.evidence.officialText, cas: e.evidence.cas, pubchem: e.evidence.cid ? "https://pubchem.ncbi.nlm.nih.gov/compound/" + e.evidence.cid : "" }));
    writeFileSync(file("descriptions-todo.json"), JSON.stringify(todo, null, 1), "utf8");
    const count = (r) => out.filter((e) => e.result === r).length;
    console.log(`Scanned ${live.length} live ingredients (${all.length - live.length} in the Recycle bin); ${targets.length} looked at.`);
    console.log(`classify ${count("classify")}, correct ${count("correct")}, confirmed ${count("confirmed")}, needs verification ${count("verify")}, auto-guessed left as is ${count("unchanged")}; definitions still to write ${todo.length}`);
    writeFileSync(file("Ingredient_Classification_Preview.html"), page(out, { live: live.length, binned: all.length - live.length, title: "Ingredient classification: preview (nothing written yet)" }), "utf8");
    console.log("Preview: " + file("Ingredient_Classification_Preview.html"));
}

// ---------------------------------------------------------------- aliases (30 Nov 2026, owner QA: "clean up the wrong aliases")
// The old automatic pass took PubChem's synonyms of whatever compound a NAME search returned, unchecked. Each alias is now
// decided with a reason; only aliases proven wrong (or codes and trade names) go. Reviewed entries are only reported.
const CODE = /^(EINECS|ELINCS|NCI-|NSC|UNII|CHEBI|DTXSID|DTXCID|SCHEMBL|AKOS|MFCD|HSDB|CCRIS|BRN|AI3-|EC |CAS |Component of)|\[[A-Z -]+\]|\d{5,}|impurity|^[A-Z0-9]{10}$/i;
const CHEMICAL_WORD = /\b(peg|ppg|polysorbate|steareth|ceteareth|laureth|ceteth|oleth|beheneth|red|yellow|blue|green|orange|violet|black|brown|white|ci|quaternium|polyquaternium|acrylates|nylon|vitamin|d&c|fd&c|ext|lake|polyglyceryl|sorbitan|glyceryl|acid|alkyl|carbomer|peptide|ceramide|sodium|potassium|calcium|zinc|magnesium|aluminum|aluminium|iron|copper|basic|disperse|solvent|pigment|ultramarine)\b/i;
const TRADE = /^[A-Za-z][A-Za-z&.'+]*(?: [A-Za-z][A-Za-z&.'+]*)? (?:\d[\dA-Z-]*|[IVX]{1,4}(?:-[A-Z])?)$/;
const PUBCHEM_CID = /pubchem\.ncbi\.nlm\.nih\.gov\/compound\/(\d+)/;
const LINK_FIELDS = ["purposeSourceUrl", "chemicalSourceUrl", "aliasesSourceUrl", "definitionSourceUrl"];

async function aliases() {
    const inci = buildIndex(JSON.parse(readFileSync(path.join(here, "..", "_Shared", "data", "inciNames.json"), "utf8")).names);
    const all = readJson(file("ingredients.json"), null), products = readJson(file("products.json"), []);
    if (!all) throw new Error("Run downloadCatalogue.mjs into " + backup + " first.");
    const live = all.filter((i) => !i.binned);
    const onLabel = new Set(products.flatMap((p) => (p.ingredients || []).map(flat)));
    const ownerOf = new Map(live.map((i) => [flat(i.name), i["@id"]]));
    // PubChem links this script itself wrote in earlier runs (--previous <dir>[,<dir>]): unproven is enough to take them back
    const mine = new Set(), earlierPage = new Map();   // + the CosIng page an earlier run found for an entry
    opt("previous").split(",").filter(Boolean).forEach((dir) => {
        const done = readJson(path.join(path.resolve(dir), "write-log.json"), {});
        readJson(path.join(path.resolve(dir), "classify-plan.json"), []).forEach((e) => { if (e.evidence && e.evidence.cosingPage) earlierPage.set(e.id, e.evidence.cosingPage); if (done[e.id] && done[e.id].ok && e.evidence && e.evidence.cid) mine.add(e.id + ":" + e.evidence.cid); });
    });
    const mergedInto = (item) => all.filter((b) => b.binned && String(b.binnedReason || "").includes(`"${item.name}"`)).map((b) => flat(b.name));
    const out = [];
    let n = 0;
    for (const item of live) {
        const list = (item.aliases || []).map(String);
        const pcLinks = LINK_FIELDS.map((k) => [k, PUBCHEM_CID.exec(String(item[k] || ""))]).filter(([, m]) => m);
        const pcLines = (item.sources || []).filter((l) => PUBCHEM_CID.test(l));
        if (!list.length && !pcLinks.length && !pcLines.length) continue;
        if (++n % 50 === 0) { console.log(`  ${n}`); saveCache(); }
        // the official entry (same steps as the plan)
        const hit = identify(inci, item.name);
        const askName = clean(hit.state === "inci" ? hit.inci : item.name).replace(/\s*\/\s*/g, "/");
        const answer = await getJson("https://cosingchecker.com/api/v1/ingredients/?q=" + encodeURIComponent(askName) + "&per_page=10", "cosing", 1500);
        const exact = (a) => (a && Array.isArray(a.results) ? a.results.find((x) => x && flat(x.inci_name) === flat(askName)) : null);
        let official = exact(answer);
        // a short name has many partial matches: up to 3 pages of 50, as the plan does
        for (let pageNo = 1, more = answer && answer.next; !official && more && pageNo <= 3; pageNo++) { const a = await cosingChecker(askName, pageNo); official = exact(a); more = a && a.next; }
        const officialNames = official ? [official.inci_name, official.inn_name, official.ph_eur_name].filter(Boolean).map(flat) : [];
        const inciName = official ? clean(official.inci_name) : (hit.state === "inci" ? hit.inci : "");
        const cosingPage = official && official.url ? "https://cosingchecker.com" + official.url : (earlierPage.get(item["@id"]) || "");
        const mixture = NOT_ONE_MOLECULE.test(inciName || item.name);
        const right = inciName && official ? await verifiedCid(inciName, official.cas_number) : { cid: 0, synonyms: null };
        const rightSyn = new Set(synonymsOf(right.synonyms).map(flat));
        // every compound the entry already points at, and the one a plain name search gives (what the old pass used)
        const nameSearch = await pubchem("pug/compound/name/" + encodeURIComponent(item.name) + "/synonyms/JSON");
        const cids = new Set(pcLinks.map(([, m]) => Number(m[1])).concat(pcLines.map((l) => Number(PUBCHEM_CID.exec(l)[1]))));
        const nameCid = nameSearch && synonymsOf(nameSearch).length ? Number(nameSearch.InformationList.Information[0].CID) : 0;
        if (nameCid) cids.add(nameCid);
        cids.delete(right.cid);
        const wrongCid = (cid) => cid && cid !== right.cid && (mixture || right.cid > 0 || mine.has(item["@id"] + ":" + cid));
        const wrongSyn = new Map();
        for (const cid of cids) {
            if (!wrongCid(cid)) continue;
            const json = cid === nameCid ? nameSearch : await pubchem("pug/compound/cid/" + cid + "/synonyms/JSON");
            const syn = synonymsOf(json);
            syn.forEach((s) => wrongSyn.set(flat(s), `${syn[0]} (PubChem ${cid})`));
        }
        const unchecked = new Set();   // synonyms of a compound that could neither be confirmed nor ruled out
        for (const cid of cids) if (!wrongCid(cid)) { const json = cid === nameCid ? nameSearch : await pubchem("pug/compound/cid/" + cid + "/synonyms/JSON"); synonymsOf(json).forEach((s) => unchecked.add(flat(s))); }
        const merged = mergedInto(item);
        const decided = list.map((a) => {
            const k = flat(a);
            if (onLabel.has(k)) return [a, "keep", "printed on a product label in the catalogue"];
            if (officialNames.includes(k)) return [a, "keep", "official CosIng name"];
            if (merged.includes(k)) return [a, "keep", "misspelling merged into this entry"];
            if (k === flat(item.name)) return [a, "remove", "the same as the entry's own name"];
            if (ownerOf.has(k) && ownerOf.get(k) !== item["@id"]) return [a, "remove", "the name of ANOTHER ingredient in the catalogue"];
            if (CODE.test(a)) return [a, "remove", "a registry code or tag, not a name"];
            if (rightSyn.has(k)) return TRADE.test(a) && !CHEMICAL_WORD.test(a) ? [a, "remove", "a trade name (labels use INCI names)"] : [a, "keep", "a name of the verified compound"];
            if (wrongSyn.has(k)) return [a, "remove", "a name of a different compound: " + wrongSyn.get(k)];
            if (TRADE.test(a) && !CHEMICAL_WORD.test(a) && unchecked.has(k)) return [a, "remove", "a trade name (labels use INCI names)"];
            return [a, "keep", unchecked.has(k) ? "could not be checked (no CAS number to confirm the compound)" : "untraceable (no source lists it; a person may have typed it)"];
        });
        const kept = decided.filter((d) => d[1] === "keep").map((d) => d[0]);
        const patch = {}, before = {};
        if (kept.length !== list.length) { patch.aliases = kept; before.aliases = list; }
        // PubChem links proven to be the wrong compound
        for (const [k, m] of pcLinks) {
            if (!wrongCid(Number(m[1]))) continue;
            before[k] = item[k];
            const rightPage = right.cid ? "https://pubchem.ncbi.nlm.nih.gov/compound/" + right.cid : "";
            if (k === "chemicalSourceUrl") {
                // the text came from the wrong compound: CosIng's official text, else the VERIFIED compound's PubChem text, else nothing
                const official25 = official && clean(official.description).length >= 25 ? clean(official.description) : "";
                const pcText = !official25 && right.cid ? descriptionFromPubchem(await pubchem("pug/compound/cid/" + right.cid + "/description/JSON")).text : "";
                before.chemicalDescription = item.chemicalDescription || "";
                patch.chemicalDescription = official25 || pcText; patch[k] = official25 ? cosingPage : pcText ? rightPage : "";
            } else patch[k] = rightPage || cosingPage;
        }
        const badLines = pcLines.filter((l) => wrongCid(Number(PUBCHEM_CID.exec(l)[1])));
        if (badLines.length) {
            before.sources = item.sources;
            const lines = (item.sources || []).filter((l) => !badLines.includes(l));
            if (right.cid && !lines.some((l) => l.includes("/compound/" + right.cid))) lines.push("PubChem | https://pubchem.ncbi.nlm.nih.gov/compound/" + right.cid);
            if (cosingPage && !lines.some((l) => l.includes(cosingPage))) lines.push(`CosIng (via CosIng Checker, CC BY 4.0), ref ${(official && clean(official.ref_number)) || (/\/ingredients\/(\d+)-/.exec(cosingPage) || [])[1] || "?"} | ${cosingPage}`);
            patch.sources = lines.slice(0, MAX_SOURCES);
        }
        const reviewed = item.reviewed === true;
        const changes = Object.keys(patch).length;
        out.push({ id: item["@id"], name: item.name, updated: item["@updated"], scope: "aliases", result: !changes ? "unchanged" : reviewed ? "reported" : "cleaned",
            newClass: "", evidence: { inci: inciName, cid: right.cid, cosingPage }, before, patch: reviewed ? {} : patch, decided,
            note: reviewed && changes ? "Reviewed by an admin: not changed, only reported." : "" });
    }
    saveCache();
    writeFileSync(file("classify-plan.json"), JSON.stringify(out, null, 1), "utf8");
    const count = (r) => out.filter((e) => e.result === r).length;
    const reasons = {};
    out.forEach((e) => e.decided.forEach(([, act, why]) => { const key = act + ": " + why.replace(/:.*/, ""); reasons[key] = (reasons[key] || 0) + 1; }));
    console.log(`Looked at ${out.length} entries: cleaned ${count("cleaned")}, reported only (reviewed) ${count("reported")}, nothing to change ${count("unchanged")}.`);
    console.log(reasons);
    writeFileSync(file("Alias_Cleanup_Preview.html"), aliasPage(out), "utf8");
    console.log("Preview: " + file("Alias_Cleanup_Preview.html"));
}

function aliasPage(entries) {
    const shown = entries.filter((e) => e.result !== "unchanged" || e.decided.some((d) => /untraceable|could not/.test(d[2])));
    const rows = shown.map((e) => `<tr data-r="${e.result}"><td><b>${esc(e.name)}</b>${e.evidence.inci && flat(e.evidence.inci) !== flat(e.name) ? `<br><small>INCI: ${esc(e.evidence.inci)}</small>` : ""}<br><span class="chip ${e.result}">${e.result}</span>${e.note ? `<br><small>${esc(e.note)}</small>` : ""}</td>
<td>${e.decided.map(([a, act, why]) => `<div class="${act}"><span>${act === "keep" ? "✓" : "✕"}</span> ${esc(a)} <small>${esc(why)}</small></div>`).join("")}</td>
<td class="ch">${Object.keys(e.before).filter((k) => k !== "aliases").map((k) => `<div><i>${k}</i><s>${esc(Array.isArray(e.before[k]) ? e.before[k].join(" · ") : e.before[k])}</s><br>→ ${esc(Array.isArray(e.patch[k]) ? e.patch[k].join(" · ") : e.patch[k] ?? "(reviewed: unchanged)")}</div>`).join("")}</td>
<td><small>${[e.evidence.cosingPage && `<a href="${esc(e.evidence.cosingPage)}">CosIng</a>`, e.evidence.cid && `<a href="https://pubchem.ncbi.nlm.nih.gov/compound/${e.evidence.cid}">PubChem (verified)</a>`].filter(Boolean).join(" · ")}</small></td></tr>`).join("");
    const n = (r) => entries.filter((e) => e.result === r).length;
    const removed = entries.reduce((s, e) => s + (e.result === "cleaned" ? e.decided.filter((d) => d[1] === "remove").length : 0), 0);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Alias clean-up: preview</title><style>
body{font:14px/1.45 system-ui,Segoe UI,sans-serif;margin:0;background:#faf7f8;color:#2b2328}header{padding:20px 28px 8px}h1{font-size:20px;margin:0 0 4px}
.tiles{display:flex;gap:10px;flex-wrap:wrap;padding:8px 28px}.tile{background:#fff;border:1px solid #eadfe4;border-radius:12px;padding:10px 14px;min-width:120px}.tile b{display:block;font-size:22px}.tile span{font-size:12px;color:#7a6b73;white-space:nowrap}
.bar{display:flex;gap:8px;padding:10px 28px}.pills{display:inline-flex;background:#efe6ea;border-radius:999px;padding:3px}.pills button{border:0;background:none;padding:6px 12px;border-radius:999px;cursor:pointer;font:inherit}.pills button.on{background:#fff;box-shadow:0 1px 3px #0002}
input{padding:7px 12px;border:1px solid #ddd;border-radius:999px;font:inherit;width:220px}table{border-collapse:collapse;width:calc(100% - 56px);margin:0 28px 28px;background:#fff;border-radius:12px;overflow:hidden}
td,th{padding:8px 10px;border-bottom:1px solid #f0e8ec;vertical-align:top;text-align:left}th{font-size:12px;color:#7a6b73;background:#fcf9fa}small{color:#7a6b73}.keep span{color:#2e8b57}.remove{color:#9a3b3b}.remove span{font-weight:700}
.chip{font-size:11px;padding:2px 8px;border-radius:999px;background:#eee}.cleaned{background:#dff3e6}.reported{background:#fff0d6}.ch i{font-style:normal;font-size:11px;color:#a0909a;display:block}s{color:#b0a0a8}a{color:#a0386a}.note{padding:0 28px;color:#7a6b73;font-size:13px}
main{animation:rise .35s ease-out}@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}</style></head><body><main>
<header><h1>Alias clean-up: preview (nothing written yet)</h1><div class="note">✕ = removed, with the reason. ✓ = kept. Names on product labels, official CosIng names and merged misspellings are always kept. Entries an admin reviewed are only reported.</div></header>
<div class="tiles"><div class="tile"><b>${n("cleaned")}</b><span>entries cleaned</span></div><div class="tile"><b>${removed}</b><span>aliases removed</span></div><div class="tile"><b>${n("reported")}</b><span>reviewed, reported only</span></div></div>
<div class="bar"><div class="pills">${["all", "cleaned", "reported", "unchanged"].map((r, i) => `<button class="${i ? "" : "on"}" data-f="${r}">${r === "unchanged" ? "untraceable only" : r}</button>`).join("")}</div><input id="q" placeholder="Search a name"></div>
<table><thead><tr><th>Ingredient</th><th>Aliases</th><th>Links and text repaired</th><th>Sources</th></tr></thead><tbody>${rows}</tbody></table></main>
<script>let f="all";const go=()=>{const q=document.getElementById("q").value.toLowerCase();document.querySelectorAll("tbody tr").forEach(t=>{t.style.display=(f==="all"||t.dataset.r===f)&&t.textContent.toLowerCase().includes(q)?"":"none"})};
document.querySelectorAll(".pills button").forEach(b=>b.onclick=()=>{document.querySelectorAll(".pills button").forEach(x=>x.classList.remove("on"));b.classList.add("on");f=b.dataset.f;go()});document.getElementById("q").oninput=go;</script></body></html>`;
}

// ---------------------------------------------------------------- HTML (preview and final report)
function page(entries, info) {
    const log = info.log || {};
    const by = (r) => entries.filter((e) => e.result === r);
    const failed = Object.values(log).filter((l) => !l.ok);
    const tile = (n, label) => `<div class="tile"><b>${n}</b><span>${label}</span></div>`;
    const row = (e) => {
        const p = e.patch, ev = e.evidence || {};
        const l = log[e.id];
        const state = l ? (l.ok ? "written" : "failed: " + esc(l.error)) : "";
        const change = (k, label) => (k in p ? `<div><i>${label}</i> ${e.before && e.before[k] !== undefined && e.before[k] !== "" ? `<s>${esc(Array.isArray(e.before[k]) ? e.before[k].join(", ") : e.before[k])}</s> → ` : ""}${esc(Array.isArray(p[k]) ? p[k].join(", ") : p[k])}</div>` : "");
        return `<tr data-r="${e.result}"><td><b>${esc(e.name)}</b>${ev.inci && flat(ev.inci) !== flat(e.name) ? `<br><small>INCI: ${esc(ev.inci)}</small>` : ""}${ev.cas ? `<br><small>CAS ${esc(ev.cas)}</small>` : ""}</td>
<td><span class="chip ${e.result}">${e.result}</span>${state ? `<br><small>${state}</small>` : ""}</td><td>${esc(e.newClass || "")}</td>
<td>${ev.functions ? `<small>${esc(ev.functions.join(", "))} (${ev.functionSource === "cosing" ? "CosIng" : "EU 2006"})</small>` : ""}${e.note ? `<small>${esc(e.note)}</small>` : ""}</td>
<td class="ch">${change("purpose", "Purpose")}${change("chemicalDescription", "Chemical")}${change("aliases", "Also known as")}${change("description", "Plain words")}</td>
<td><small>${[ev.cosingPage && `<a href="${esc(ev.cosingPage)}">CosIng</a>`, ev.cid && `<a href="https://pubchem.ncbi.nlm.nih.gov/compound/${ev.cid}">PubChem</a>`, ev.cir && `<a href="${esc(ev.cir)}">CIR</a>`, ev.functionSource === "eu2006" && `<a href="${EU_DATASET_URL}">EU 2006</a>`].filter(Boolean).join(" · ")}</small></td></tr>`;
    };
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(info.title)}</title><style>
body{font:14px/1.45 system-ui,Segoe UI,sans-serif;margin:0;background:#faf7f8;color:#2b2328}header{padding:20px 28px 8px}h1{font-size:20px;margin:0 0 4px}
.tiles{display:flex;gap:10px;flex-wrap:wrap;padding:8px 28px}.tile{background:#fff;border:1px solid #eadfe4;border-radius:12px;padding:10px 14px;min-width:120px}
.tile b{display:block;font-size:22px}.tile span{font-size:12px;color:#7a6b73;white-space:nowrap}.bar{display:flex;gap:8px;padding:10px 28px;align-items:center}
.pills{display:inline-flex;background:#efe6ea;border-radius:999px;padding:3px}.pills button{border:0;background:none;padding:6px 12px;border-radius:999px;cursor:pointer;font:inherit}
.pills button.on{background:#fff;box-shadow:0 1px 3px #0002}input{padding:7px 12px;border:1px solid #ddd;border-radius:999px;font:inherit;width:220px}
table{border-collapse:collapse;width:calc(100% - 56px);margin:0 28px 28px;background:#fff;border-radius:12px;overflow:hidden}td,th{padding:8px 10px;border-bottom:1px solid #f0e8ec;vertical-align:top;text-align:left}
th{font-size:12px;color:#7a6b73;background:#fcf9fa;white-space:nowrap}small{color:#7a6b73}.ch div{margin-bottom:4px}.ch i{font-style:normal;font-size:11px;color:#a0909a;display:block}s{color:#b0a0a8}
.chip{font-size:11px;padding:2px 8px;border-radius:999px;background:#eee;white-space:nowrap}.classify{background:#dff3e6}.correct{background:#fff0d6}.verify{background:#fde2e2}.confirmed{background:#e5eefc}
a{color:#a0386a}.note{padding:0 28px;color:#7a6b73;font-size:13px}main{animation:rise .35s ease-out}@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
</style></head><body><main><header><h1>${esc(info.title)}</h1><div class="note">Made ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Risk levels, cautions and skin flags are never changed. Boxes an admin filled are never replaced.</div></header>
<div class="tiles">${tile(info.live, "ingredients scanned")}${tile(by("classify").length, "classified")}${tile(by("correct").length, "class corrected")}${tile(by("verify").length, "needs verification")}${tile(by("confirmed").length, "auto class confirmed")}${info.log ? tile(failed.length, "failed writes") : ""}</div>
<div class="note">Sources: EU CosIng (through CosIng Checker, CC BY 4.0), the EU Inventory of cosmetic ingredients 2006 (NORMAN S13, CC BY 4.0), PubChem (NIH), CIR status pages linked by PubChem, BEAUTEE INCI list (MIT).${by("unchanged").length ? ` ${by("unchanged").length} auto-guessed entries had no official function to check against and were left as they are.` : ""}</div>
<div class="bar"><div class="pills">${["all", "classify", "correct", "verify", "confirmed"].map((r, i) => `<button class="${i ? "" : "on"}" data-f="${r}">${r}</button>`).join("")}</div><input id="q" placeholder="Search a name"></div>
<table><thead><tr><th>Ingredient</th><th>Result</th><th>Class</th><th>Official functions</th><th>Boxes filled</th><th>Sources</th></tr></thead><tbody>${entries.filter((e) => e.result !== "unchanged").map(row).join("")}</tbody></table></main>
<script>let f="all";const go=()=>{const q=document.getElementById("q").value.toLowerCase();document.querySelectorAll("tbody tr").forEach(t=>{t.style.display=(f==="all"||t.dataset.r===f)&&t.textContent.toLowerCase().includes(q)?"":"none"})};
document.querySelectorAll(".pills button").forEach(b=>b.onclick=()=>{document.querySelectorAll(".pills button").forEach(x=>x.classList.remove("on"));b.classList.add("on");f=b.dataset.f;go()});document.getElementById("q").oninput=go;</script></body></html>`;
}

// ---------------------------------------------------------------- writing
function typed(value) {
    if (value === null || value === undefined) return { nullValue: null };
    if (value && typeof value === "object" && typeof value["@time"] === "string") return { timestampValue: value["@time"] };   // a time, as downloadCatalogue writes it
    if (typeof value === "string") return { stringValue: value };
    if (typeof value === "boolean") return { booleanValue: value };
    if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    if (Array.isArray(value)) return { arrayValue: { values: value.map(typed) } };
    return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typed(v)])) } };
}

async function token() {
    const keyFile = opt("key") || process.env.FIREBASE_SERVICE_ACCOUNT_FILE;   // --key <file> or the environment setting
    if (!keyFile || !existsSync(keyFile)) throw new Error("Set FIREBASE_SERVICE_ACCOUNT_FILE to the path of the service-account key file.");
    const account = JSON.parse(readFileSync(keyFile, "utf8"));
    if (account.project_id !== PROJECT) throw new Error("The key is for another Firebase project.");
    const part = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const unsigned = part({ alg: "RS256", typ: "JWT" }) + "." + part({ iss: account.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3000 });
    const signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(account.private_key).toString("base64url");
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + unsigned + "." + signature });
    if (!r.ok) throw new Error("Google refused the service account (" + r.status + ").");
    return (await r.json()).access_token;
}

async function call(bearer, url, body) {
    const r = await fetch(API + url, { method: "POST", headers: { Authorization: "Bearer " + bearer, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${url.split(":").pop()} answered ${r.status}: ${JSON.stringify(json).slice(0, 300)}`);
    return json;
}

async function writeAll() {
    const entries = readJson(file("classify-plan.json"), null);
    if (!entries) throw new Error("Run the plan first.");
    const limit = Number(opt("limit", "0")) || Infinity;
    const log = readJson(file("write-log.json"), {});
    const todo = entries.filter((e) => Object.keys(e.patch).length && !(log[e.id] && log[e.id].ok)).slice(0, limit);
    console.log(`${todo.length} entries to write, ${BATCH} at a time.`);
    const bearer = await token();
    let ok = 0, bad = 0;
    for (let i = 0; i < todo.length; i += BATCH) {
        const batch = todo.slice(i, i + BATCH);
        // read them again now, save the exact documents, and skip any that changed after the plan was made
        const got = await call(bearer, `projects/${PROJECT}/databases/(default)/documents:batchGet`, { documents: batch.map((e) => `${DOCS}/ingredients/${e.id}`) });
        const now = new Map(got.filter((g) => g.found).map((g) => [g.found.name.split("/").pop(), g.found]));
        batch.forEach((e) => { const d = now.get(e.id); if (d) appendFileSync(file("before-writes.json"), JSON.stringify({ id: e.id, mask: Object.keys(e.patch), updateTime: d.updateTime, fields: Object.fromEntries(Object.keys(e.patch).filter((k) => d.fields && k in d.fields).map((k) => [k, d.fields[k]])) }) + "\n"); });
        const writes = [], sent = [];
        for (const e of batch) {
            const d = now.get(e.id);
            if (!d) { log[e.id] = { ok: false, error: "the entry no longer exists" }; bad++; continue; }
            if (d.updateTime !== e.updated) { log[e.id] = { ok: false, error: "changed after the backup (an admin edited it); not overwritten" }; bad++; continue; }
            writes.push({ update: { name: d.name, fields: Object.fromEntries(Object.entries(e.patch).map(([k, v]) => [k, typed(v)])) },
                updateMask: { fieldPaths: Object.keys(e.patch) }, updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }],
                currentDocument: { updateTime: d.updateTime } });
            sent.push(e);
        }
        if (writes.length) {
            const answer = await call(bearer, `projects/${PROJECT}/databases/(default)/documents:batchWrite`, { writes });
            (answer.status || []).forEach((s, j) => {
                const e = sent[j];
                if (!s || !s.code) { log[e.id] = { ok: true, at: new Date().toISOString() }; ok++; }
                else { log[e.id] = { ok: false, error: s.message || "code " + s.code }; bad++; }
            });
        }
        writeFileSync(file("write-log.json"), JSON.stringify(log, null, 1), "utf8");
        console.log(`  batch ${i / BATCH + 1}: written ${ok}, failed ${bad}`);
        await sleep(1500);
    }
    console.log(`Done. Written ${ok}, failed ${bad}. Log: ${file("write-log.json")}`);
}

async function restore() {
    const lines = readFileSync(file("before-writes.json"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const first = new Map();
    lines.forEach((l) => { if (!first.has(l.id)) first.set(l.id, l); });   // the state before the FIRST write of each entry
    const bearer = await token();
    const list = Array.from(first.values());
    for (let i = 0; i < list.length; i += BATCH) {
        const writes = list.slice(i, i + BATCH).map((l) => ({ update: { name: `${DOCS}/ingredients/${l.id}`, fields: l.fields }, updateMask: { fieldPaths: l.mask },
            updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }], currentDocument: { exists: true } }));
        const answer = await call(bearer, `projects/${PROJECT}/databases/(default)/documents:batchWrite`, { writes });
        console.log(`  restored ${(answer.status || []).filter((s) => !s.code).length} of ${writes.length}`);
    }
}

function report() {
    const entries = readJson(file("classify-plan.json"), []);
    const log = readJson(file("write-log.json"), {});
    const all = readJson(file("ingredients.json"), []);
    const live = all.filter((i) => !i.binned).length;
    const written = entries.filter((e) => log[e.id] && log[e.id].ok);
    const outFile = path.resolve(opt("out", file("Ingredient_Classification_Report.html")));
    writeFileSync(outFile, page(entries, { live, binned: all.length - live, log, title: `Ingredient classification: report (${written.length} entries written)` }), "utf8");
    console.log("Report: " + outFile);
}

const run = { plan, aliases, write: writeAll, restore, report }[mode];
if (!run) { console.log("Use: plan | write | restore | report  (see the top of this file)"); process.exit(1); }
await run();
