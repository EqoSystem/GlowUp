// Quick fill on the admin pages: the phone camera as a barcode scanner, a photo of the label read into an ingredient
// list, and the look-ups (Open Beauty Facts, the FDA Philippines list that ships with the site, PubChem).
// The decisions live in smartAdd.js; this file only talks to the camera, the network and the screen.
import { dialogFrame, icon } from "./adminShell.js";
import { hazardCodes } from "./fitReasons.js";
import {
    queryKind, offProductUrl, offSearchUrl, fromOpenBeautyFacts, searchCatalogue, mergeCandidates,
    pubchemSynonymsUrl, pubchemDescriptionUrl, aliasesFromPubchem, descriptionFromPubchem, ingredientsFromText, scoreCandidate,
    fromUpcItemDb, gtinValid, findInObfDump, searchObfDump, fromFdaCatalogue, fromObfDump
} from "./smartAdd.js";
import { compactName } from "./glowupRules.js";

const ZXING = "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js";
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "itf"];
const LOOKUP_TIMEOUT_MS = 9000;
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

const loaded = new Map();
function loadScript(src) {
    if (loaded.has(src)) return loaded.get(src);
    const promise = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src; s.async = true; s.crossOrigin = "anonymous";
        s.onload = () => resolve(); s.onerror = () => { loaded.delete(src); reject(new Error("Could not load " + src)); };
        document.head.appendChild(s);
    });
    loaded.set(src, promise);
    return promise;
}

async function getJson(url) {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), LOOKUP_TIMEOUT_MS);
    try {
        const response = await fetch(url, { signal: control.signal, credentials: "omit" });
        if (!response.ok) return null;
        return await response.json();
    } catch (error) { return null; }
    finally { clearTimeout(timer); }
}

export const canUseCamera = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext;
const nativeDetector = async () => {
    if (!("BarcodeDetector" in window)) return null;
    try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        const formats = FORMATS.filter((f) => supported.includes(f));
        return formats.length ? new window.BarcodeDetector({ formats }) : null;
    } catch (error) { return null; }
};

// Reads the barcode digits from a photo file (no live camera needed).
export async function barcodeFromPhoto(file) {
    if (!file || !/^image\//.test(file.type) || file.size > MAX_PHOTO_BYTES) return "";
    const detector = await nativeDetector();
    if (detector) {
        try {
            const bitmap = await createImageBitmap(file);
            const found = await detector.detect(bitmap);
            bitmap.close && bitmap.close();
            if (found && found[0] && found[0].rawValue) return found[0].rawValue;
        } catch (error) {                                                  }
    }
    try {
        await loadScript(ZXING);
        const url = URL.createObjectURL(file);
        try { const result = await new window.ZXing.BrowserMultiFormatReader().decodeFromImageUrl(url); return result ? result.getText() : ""; }
        finally { URL.revokeObjectURL(url); }
    } catch (error) { return ""; }
}

function pickPhoto(capture) {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file"; input.accept = "image/*";
        if (capture) input.setAttribute("capture", "environment");
        input.addEventListener("change", () => resolve(input.files && input.files[0] ? input.files[0] : null), { once: true });
        input.click();
    });
}

// Opens the camera and resolves with the barcode digits, or "" when the admin closes it.
export function scanBarcode(options = {}) {
    return new Promise((resolve) => {
        let stream = null, timer = 0, reader = null, finished = false;
        const stop = () => {
            clearInterval(timer);
            if (reader) { try { reader.reset(); } catch (error) {                       } }
            if (stream) stream.getTracks().forEach((t) => t.stop());
        };
        const done = (value) => { if (finished) return; finished = true; stop(); frame.close(); resolve(String(value || "").replace(/\D/g, "")); };
        const frame = dialogFrame(options.title || "Scan a barcode", () => done(""));
        frame.box.classList.add("qf-scan");
        frame.box.insertAdjacentHTML("beforeend", `
            <p class="modal-intro">Point the camera at the bars. It reads by itself, hold still for a second.</p>
            <div class="qf-video"><video playsinline muted autoplay aria-label="Camera picture"></video><span class="qf-aim" aria-hidden="true"></span></div>
            <p class="field-hint qf-state" role="status" aria-live="polite">Starting the camera...</p>
            <div class="modal-actions">
                <button type="button" class="cancel-btn" data-act="close">Close</button>
                <button type="button" class="btn" data-act="photo">${icon("camera")}Use a photo</button>
            </div>`);
        const video = frame.box.querySelector("video"), state = frame.box.querySelector(".qf-state");
        frame.box.querySelector('[data-act="close"]').addEventListener("click", () => done(""));
        frame.box.querySelector('[data-act="photo"]').addEventListener("click", async () => {
            const file = await pickPhoto(true);
            if (!file) return;
            state.textContent = "Reading the photo...";
            const code = await barcodeFromPhoto(file);
            if (code) done(code); else state.textContent = "No barcode found in that photo. Take it closer, straight on, with the bars sharp.";
        });

        (async () => {
            if (!canUseCamera()) { state.textContent = "This browser cannot open the camera here. Use a photo instead."; return; }
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
            } catch (error) {
                state.textContent = error && error.name === "NotAllowedError" ? "The camera was not allowed. Allow it in the browser's site settings, or use a photo." : "The camera could not start. Use a photo instead.";
                return;
            }
            if (finished) { stop(); return; }
            video.srcObject = stream;
            try { await video.play(); } catch (error) {                                    }
            state.textContent = "Looking for a barcode...";
            const detector = await nativeDetector();
            if (detector) {
                let busy = false;
                timer = setInterval(async () => {
                    if (busy || finished || video.readyState < 2) return;
                    busy = true;
                    try { const found = await detector.detect(video); if (found && found[0] && found[0].rawValue) done(found[0].rawValue); }
                    catch (error) {                                                      }
                    busy = false;
                }, 180);
                return;
            }
            try {
                await loadScript(ZXING);
                if (finished) return;
                reader = new window.ZXing.BrowserMultiFormatReader();
                const result = await reader.decodeFromVideoElement(video);
                if (result) done(result.getText());
            } catch (error) { if (!finished) state.textContent = "The barcode reader could not start. Use a photo instead."; }
        })();
    });
}

// A photo of the ingredient list read with text recognition (OCR), returned as the ingredient names in printed order
// and the raw text exactly as read (kept, so the admin can compare the list with what the photo said).
export async function readLabelPhoto(onProgress = () => {}) {
    const file = await pickPhoto(true);
    if (!file) return null;
    return readTextFromFile(file, onProgress);
}

// Photos chosen from the gallery or the computer's files (several at once, no camera).
export function pickPhotos() {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file"; input.accept = "image/*"; input.multiple = true;
        input.addEventListener("change", () => resolve(input.files ? Array.from(input.files).slice(0, 8) : []), { once: true });
        input.addEventListener("cancel", () => resolve([]), { once: true });
        input.click();
    });
}

// Text recognition on one image file: { text, ingredients, confidence } (confidence 0 to 100, from the reader).
export async function readTextFromFile(file, onProgress = () => {}) {
    if (!file) return null;
    if (!/^image\//.test(file.type)) throw new Error("Choose a photo (JPEG or PNG).");
    if (file.size > MAX_PHOTO_BYTES) throw new Error("The photo is larger than 12 MB. Take it again at a lower size.");
    onProgress("Loading text recognition...");
    try { await loadScript(TESSERACT); } catch (error) { throw new Error("Text recognition could not load. Check the internet connection."); }
    const worker = await window.Tesseract.createWorker("eng", 1, {
        logger: (m) => { if (m && m.status === "recognizing text") onProgress(`Reading the label: ${Math.round((m.progress || 0) * 100)}%`); }
    });
    try {
        const { data } = await worker.recognize(file);
        const text = (data && data.text) || "";
        return { text, ingredients: ingredientsFromText(text), confidence: Math.round(Number(data && data.confidence) || 0) };
    } finally { await worker.terminate(); }
}

// Open Beauty Facts category id -> make-up type (tools/obfCategories.mjs builds it from Open Beauty Facts' own category list)
let categoryTable = null;
export async function loadCategoryTable() {
    if (categoryTable) return categoryTable;
    categoryTable = (await getJson(new URL("../_Shared/data/obfCategories.json", import.meta.url).href)) || { types: {}, notMakeup: [] };
    return categoryTable;
}

// The second barcode look-up (UPCitemdb), through the site's own function api/upc-lookup (UPCitemdb refuses browser pages).
// Answers { candidates, note }: note says why nothing came (no sign-in, daily limit, not a valid barcode...).
async function upcLookup(code, getToken, table) {
    if (!getToken || !gtinValid(code)) return { candidates: [], note: gtinValid(code) ? "" : "its last digit does not match (check the digits)" };
    let token = "";
    try { token = await getToken(); } catch (error) { token = ""; }
    if (!token) return { candidates: [], note: "" };
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), LOOKUP_TIMEOUT_MS + 2000);
    try {
        const answer = await fetch("/api/upc-lookup", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ code }), signal: control.signal });
        const json = await answer.json().catch(() => ({}));
        if (!answer.ok) return { candidates: [], note: String(json.error || "").slice(0, 200) };
        return { candidates: (json.items || []).map((item) => fromUpcItemDb(item, code, table)).filter(Boolean), note: "" };
    } catch (error) { return { candidates: [], note: "" }; }
    finally { clearTimeout(timer); }
}

let obfDump = null;
// The Open Beauty Facts make-up copy that ships with the site: asked FIRST, so a batch of hundreds needs no network call for what it holds.
export async function loadObfDump() {
    if (obfDump) return obfDump;
    obfDump = (await getJson(new URL("../_Shared/data/obfMakeup.json", import.meta.url).href)) || { items: [] };
    return obfDump;
}

let catalogue = null;
export async function loadCatalogue() {
    if (catalogue) return catalogue;
    catalogue = (await getJson(new URL("../_Shared/data/fdaCatalogue.json", import.meta.url).href)) || { products: [] };
    return catalogue;
}

// Everything found for what the admin typed or scanned, best first, parts of the same product merged.
// options.getToken: the admin's sign-in token, for the second barcode look-up (UPCitemdb) when Open Beauty Facts has nothing.
export async function lookupProduct(text, options = {}) {
    const query = queryKind(text);
    if (query.kind === "empty") return { query, candidates: [] };
    const [list, table, dump] = await Promise.all([loadCatalogue(), loadCategoryTable(), loadObfDump()]);
    const found = [];
    let note = "";
    if (query.kind === "barcode") {
        const local = findInObfDump(query.value, dump);
        let json = local ? null : await getJson(offProductUrl(query.value));
        // a 12-digit UPC-A code is often stored as the 13-digit EAN form (a leading 0): ask once more in that form
        if (!local && !(json && json.status === 1) && query.value.length === 12) json = await getJson(offProductUrl("0" + query.value));
        let hit = local || (json && json.status === 1 ? fromOpenBeautyFacts(json.product, table) : null);
        if (!hit) {
            const upc = await upcLookup(query.value, options.getToken, table);
            hit = upc.candidates[0] || null;
            if (!hit && upc.note) note = `UPCitemdb: ${upc.note}`;
        }
        if (hit) {
            hit.score = 1;                                                  // the barcode itself matched
            found.push(hit);
            // only a near-certain FDA match joins a barcode hit (it then lends its list and number)
            found.push(...searchCatalogue(`${hit.brand} ${hit.name}`, list, 3).filter((c) => c.score >= 0.85));
        }
    } else {
        found.push(...searchCatalogue(query.value, list, 5));
        found.push(...searchObfDump(query.value, dump, 5));
        const json = await getJson(offSearchUrl(query.value));
        const products = (json && Array.isArray(json.products) ? json.products : []).map((p) => fromOpenBeautyFacts(p, table)).filter(Boolean)
            .map((c) => ({ ...c, score: Math.round(scoreCandidate(query.value, c) * 100) / 100 }));
        found.push(...products.slice(0, 5));
    }
    return { query, candidates: mergeCandidates(found).slice(0, 6), note };
}

// 28 Nov 2026: every product of ONE brand the sources know (the FDA Philippines list, the Open Beauty Facts copy and its live
// search), for "Search and import" by brand. Only products whose brand is the typed name (or its start) are kept.
export async function lookupBrand(text, most = 40) {
    const key = compactName(text);
    if (key.length < 2) return { candidates: [] };
    const [list, table, dump] = await Promise.all([loadCatalogue(), loadCategoryTable(), loadObfDump()]);
    const sameBrand = (c) => c && compactName(c.brand) && (compactName(c.brand) === key || (key.length >= 4 && compactName(c.brand).startsWith(key)));
    const found = [];
    found.push(...((list && list.products) || []).map(fromFdaCatalogue).filter(sameBrand));
    found.push(...((dump && dump.items) || []).map(fromObfDump).filter(sameBrand));
    const json = await getJson(offSearchUrl(text));
    found.push(...(json && Array.isArray(json.products) ? json.products : []).map((p) => fromOpenBeautyFacts(p, table)).filter(sameBrand));
    return { candidates: mergeCandidates(found).slice(0, most) };
}

// The skin hazard codes PubChem lists for a compound. ok = false only when PubChem could not be asked (no entry = no codes).
export async function lookupHazards(cid) {
    const page = `https://pubchem.ncbi.nlm.nih.gov/compound/${Number(cid)}#section=Safety-and-Hazards`;
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), LOOKUP_TIMEOUT_MS);
    try {
        const response = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/${Number(cid)}/JSON?heading=GHS+Classification`, { signal: control.signal, credentials: "omit" });
        if (response.status === 404) return { ok: true, codes: [], url: page };
        if (!response.ok) return { ok: false, codes: [], url: page };
        return { ok: true, codes: hazardCodes(await response.json()), url: page };
    } catch (error) { return { ok: false, codes: [], url: page }; }
    finally { clearTimeout(timer); }
}

// What PubChem knows about an ingredient name: other names, a technical description and the compound page.
export async function lookupIngredient(name) {
    const typed = String(name || "").trim();
    if (typed.length < 3) return null;
    const [synonyms, description] = await Promise.all([getJson(pubchemSynonymsUrl(typed)), getJson(pubchemDescriptionUrl(typed))]);
    if (!synonyms && !description) return null;
    const a = aliasesFromPubchem(synonyms, typed), d = descriptionFromPubchem(description);
    return { cid: a.cid || d.cid, aliases: a.aliases, chemical: d.text };
}

// 3 December 2026 (Search and import): every product the site ships with, read once and then searched in memory.
let localAll = null;
export async function localProducts() {
    if (localAll) return localAll;
    const [list, dump] = await Promise.all([loadCatalogue(), loadObfDump()]);
    if (!(list.products || []).length || !(dump.items || []).length) {
        catalogue = null; obfDump = null;                                   // a failed read is asked again on Retry
        throw new Error("The product lists did not load.");
    }
    // the same brand and name once (mergeCandidates compares every pair: seconds on the whole list); a later copy fills the gaps
    const byKey = new Map();
    for (const c of list.products.map(fromFdaCatalogue).concat(dump.items.map(fromObfDump)).filter(Boolean)) {
        const key = compactName(c.brand) + "|" + compactName(c.name);
        const kept = byKey.get(key);
        if (!kept) { byKey.set(key, { ...c }); continue; }
        ["cosmeticType", "barcode", "fdaNumber", "imageUrl", "ingredientsText"].forEach((k) => { if (!kept[k]) kept[k] = c[k]; });
        if (!kept.ingredients.length) kept.ingredients = c.ingredients;
        kept.sources = Array.from(new Set(kept.sources.concat(c.sources))).slice(0, 10);
        if (kept.originLabel !== c.originLabel && !kept.originLabel.includes(c.originLabel)) kept.originLabel += " + " + c.originLabel;
    }
    localAll = Array.from(byKey.values());
    return localAll;
}

// "Search online": Open Beauty Facts only, when the admin asks. Rejects when it cannot be reached.
export async function onlineProducts(text) {
    const [json, table] = await Promise.all([getJson(offSearchUrl(text)), loadCategoryTable()]);
    if (!json || !Array.isArray(json.products)) throw new Error("Open Beauty Facts could not be reached.");
    return mergeCandidates(json.products.map((p) => fromOpenBeautyFacts(p, table)).filter(Boolean));
}
