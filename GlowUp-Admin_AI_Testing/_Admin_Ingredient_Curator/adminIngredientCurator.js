import { attentionLabel, popWindow } from "../_Shared/planViews.js";
import { mountHints } from "../_Shared/buttonHints.js";
import { draftIngredient, ingredientRecord, parseNames, stableIngredientId } from "../_Shared/draftIngredient.js";
import { byIngredient, addedOf, emptyBoxes, emptyPatch, listSignature, skippedFromQueue } from "./queuePlan.js";
import { setPanelActions } from "../_Shared/adminLayouts.js";
import { createWhoAdded, addedByHtml } from "../_Shared/whoAdded.js";
import { formatManila } from "../_Shared/adminCommon.js";
import { getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
























import { db } from "../_Database/firebase-console.js";
import { collection, doc, serverTimestamp, deleteField } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { refreshRecommendabilityFlags } from "../_Shared/recommendabilityAdmin.js";
// reading and writing go through the site's own copy of its lists: a list is downloaded once and kept between pages,
// and after a change only the documents that were written are read again (see adminStore.js)
import { getDocs, addDoc, createOnce, updateDoc, writeBatch, onListsRefreshed, watchChanges } from "../_Shared/adminStore.js";
import {
    requireAdmin, wireSignOut, setupNavigationGuard, setupModal, escapeHtml, sameKey, toList, asArray, toWholeNumber, toDate, timeAgo,
    notify, describeError, setBusy, setFormError, renderChecks, readChecks, writeChecks, originLabel, sourceLinks, sourceGuideHtml, wireSearch,
    SKIN_TYPES, dialogIsOpen, liveRefresher, statusBadge, toneBadge
} from "../_Shared/adminCommon.js";
import { matchesSearch, normalizeName, evidenceProblem } from "../_Shared/glowupRules.js";
import { auth } from "../_Database/firebase-console.js";
import { cleanupPlan, ingredientDuplicates, ingredientLookalikesAsync, lookalikeCount, ingredientIssues, mergeIngredients } from "../_Shared/glowupCatalog.js";
import { openPlanDialog, openDuplicatesDialog, showScan } from "../_Shared/adminCleanup.js";
import { attachCounters } from "../_Shared/charLimit.js";
import { mountShell, placeInHeader, paginate, renderPager, icon, BIN_ICON, openMenu, askConfirm, setBinCount, dialogFrame } from "../_Shared/adminShell.js";
import { bindButtons } from "../_Shared/shortcuts.js";
import { readAdminDocument } from "../_Shared/adminDocumentReader.js";
import { startImport } from "../_Shared/importReview.js";
import { parseImportText, inventoryNotHere } from "../_Shared/importFormat.js";
import { loadLists, optionsOf, allOptions, openListManager, listsNow } from "../_Shared/adminLists.js";
import { BUILT_IN_HIGHLIGHTS } from "../_Shared/listRules.js";
import { registerDataset, registerTileDataset, datasetChanged } from "../_Shared/adminWidgets.js";
import { createOrganizer, cleanFolder, friendly } from "../_Shared/adminOrganizer.js";
import { setAssistPage, registerAssist, refreshAssist } from "../_Shared/adminAssist.js";
import { setPageSettings } from "../_Shared/adminSettingsMenu.js";
import { loadClassifications, classifications, classificationName, openClassificationManager, askNewClassification, openFieldMigration, addStartingClassifications, TEST_MODE } from "../_Shared/adminClassifications.js";
import { makeCombo } from "../_Shared/adminSelect.js";
import { wireWindow } from "../_Shared/adminWindow.js";
import { mountSourceLinks, countSaved } from "./sourceLinks.js";
import { lookupIngredient, lookupHazards } from "../_Shared/quickFill.js";
import { planFit } from "../_Shared/fitReasons.js";
import { judgeEntry } from "../_Shared/importChain.js";
import { suggestClassification, friendlyStarter, pubchemPage as pubchemCompoundPage } from "../_Shared/smartAdd.js";
import { cosingPick, cosingPurpose, inciTitle } from "../_Shared/sourceLinkRules.mjs";
import { classForFunctions } from "../_Shared/cosingClassMap.js";
import { SOURCE_LINK_FIELDS } from "../_Shared/fieldSources.js";
import { autoFitPatch, autoDetailsPatch, suggestFit, refFunction, REF_CREDIT } from "../_Shared/ingredientFit.js";
import { FIELD_GUIDE, SOURCES, linksFor, allSourcesFor, addReference, labelBareUrls, pubchemLookupUrl, firstCompoundId, pubchemPageUrl, insertPaste } from "../_Shared/fieldSources.js";
import { parseSourceUrl, searchInci, nameOfCosingId, SITES } from "./ingredientSources.js";
import { loadInciIndex, identify as identifyInci } from "../_Shared/inciNames.js";
import { mountCuratorSearch } from "./curatorSearch.js";
import { aliasesWithInci, firstAlias, needsClassification, MAX_PURPOSE, CLASSIFICATION_REQUIRED_ON_EXISTING, PURPOSE_REQUIRED_ON_EXISTING } from "../_Shared/classificationRules.js";

const pageState = { page: 1, size: 10 };
const BATCH_LIMIT = 400;
const VIEW_KEY = "glowup.curator.view.v1";




const AUTO_APPROVE_AI = true;






const NEVER_AUTO = ["document-import", "snapshot"];






const hasCredibleSource = (item) => !NEVER_AUTO.includes(item.via) && (item.riskLevel === "caution" || item.riskLevel === "harmful")
    && evidenceProblem(item.riskLevel, item.sources) === "";

// The reference table (CureSkin CC BY 4.0 + BEAUTEE MIT, built by tools/buildIngredientRefs.mjs): read once; without it only the built-in rules run.
let ingredientRefs;
async function loadRefs() {
    if (ingredientRefs !== undefined) return ingredientRefs;
    try { const r = await fetch(new URL("../_Shared/data/ingredientRefs.json", import.meta.url).href, { credentials: "omit" }); ingredientRefs = r.ok ? await r.json() : null; }
    catch (error) { ingredientRefs = null; }
    return ingredientRefs;
}

// AUTOMATIC DETAILS (24 Nov 2026): nobody types an ingredient's details. For (a) an ingredient that products list but has no entry yet and (b) an
// entry whose other names / chemical description / classification are empty, the page asks PubChem (free, public), the reference table (CureSkin,
// BEAUTEE) and the built-in rules, and writes what they know with their pages as the source links. At most 8 per page load; each is tried ONCE
// (a new entry is created even when PubChem knows nothing, as "needs review"; an old entry is marked detailsAutoChecked). The risk level is NEVER
// set here (only an admin sets it from a source). An entry is approved by itself only when PubChem, the reference table AND the classification all
// found something; otherwise it waits in "needs review" with the missing boxes empty: that is the only case the admin has to look at.
const AUTO_DETAILS_PER_LOAD = 8;
// what PubChem, the EU CosIng index, the reference table and the word rules know about one name
function makeKnowledge(refs, classes) {
    return async (name, known) => {
        const found = await lookupIngredient(name).catch(() => null);
        const aliasList = Array.from(new Set((found ? found.aliases : []).concat(known || []))).filter((a) => sameKey(a) !== sameKey(name)).slice(0, 6);
        const names = [name].concat(aliasList);
        const job = refFunction(names, refs).split("/")[0].trim().slice(0, MAX_PURPOSE);
        const chemical = found ? String(found.chemical || "").slice(0, 600) : "";
        // 30 Nov 2026: the official CosIng functions decide first (_Shared/cosingClassMap.js); the word guess only when CosIng has no exact entry
        const cos = await cosingFor(name, aliasList).catch(() => ({ hit: null }));
        const officialId = cos.hit ? classForFunctions(cos.hit.functions, classes.map((c) => c.id), cos.hit.inci) : "";
        const guess = (officialId && classes.find((c) => c.id === officialId)) || suggestClassification(name, chemical + " " + job, classes);
        const page = found && found.cid ? pubchemCompoundPage(found.cid) : "";
        return { found, aliasList, job, chemical, guess, page, names };
    };
}

// PERFORMANCE (30 Nov 2026): "at most 8" now holds per page VISIT. Before, each batch of 8 reloaded the page, which started the
// next 8, so the page kept reloading itself and writing in the background while the admin worked. One run at a time.
let autoDetailsLeft = AUTO_DETAILS_PER_LOAD, autoDetailsRunning = false;
async function autoDetails() {
    if (autoDetailsRunning) return 0;
    autoDetailsRunning = true;
    try { return await autoDetailsOnce(); } finally { autoDetailsRunning = false; }
}
async function autoDetailsOnce() {
    if (TEST_MODE || !auth.currentUser || autoDetailsLeft <= 0) return 0;
    const refs = await loadRefs();
    const conditionIds = allOptions("conditions").map((o) => o.value), allergenIds = allOptions("allergens").map((o) => o.value);
    const classes = classifications();
    const knowledge = makeKnowledge(refs, classes);
    let made = 0, filled = 0, left = autoDetailsLeft;
    for (const x of fromProducts) {
        if (left <= 0) break;
        left--;
        const name = String(x.name).replace(/\s+/g, " ").trim().slice(0, 80);
        if (name.length < 2) continue;
        try {
            const k = await knowledge(name, []);
            const base = { name, techName: "", aliases: k.aliasList, fitAuto: false, allergenTags: [], avoidForSkinTypes: [], avoidForConditions: [], goodForSkinTypes: [], goodForConditions: [], sources: [] };
            const fit = autoFitPatch(base, conditionIds, allergenIds, refs) || {};
            const sources = Array.from(new Set([k.page ? "PubChem | " + k.page : "", fit.sources ? REF_CREDIT : "", k.job ? REF_CREDIT : ""].filter(Boolean))).slice(0, 10);
            // auto-approval only for a name that a product an admin already accepted lists: a name from a Pending (app or file) product only creates an entry for review
            // and only when a rule judged it: an entry nobody and no rule has judged must not count as safe in the app
            const complete = !!(k.page && k.guess && k.job && x.trusted && fit.fitAuto);
            const kind = k.guess ? k.guess.name.split("/")[0].trim() : "";
            const data = Object.assign({
                name, aliases: aliasesWithInci(name, "", k.aliasList), classificationId: k.guess ? k.guess.id : "", purpose: k.job,
                description: friendlyStarter(name, kind), chemicalDescription: k.chemical, riskLevel: "", cautionNote: "", commonUses: "", minAge: 0,
                sources, folder: "", source: "ai", via: "product-auto", reviewed: complete, webSearched: false,
                createdAt: serverTimestamp(), updatedAt: serverTimestamp(), detailsAutoChecked: true
            }, fit);
            if (k.page) { data.aliasesSourceUrl = k.page; if (k.chemical) data.chemicalSourceUrl = k.page; }
            if (complete) Object.assign(data, { autoApproved: true, reviewedAt: serverTimestamp() });
            await addDoc(collection(db, "ingredients"), data);
            made++;
        } catch (error) { console.warn("An automatic ingredient entry did not work: ", error); }
    }
    for (const item of everyIngredient) {
        if (left <= 0) break;
        if (item.binned || item.detailsAutoChecked || item.name.length < 3) continue;
        const needsAny = item.aliases.length <= 1 || !item.chemicalDescription || !item.classificationId;
        if (!needsAny) continue;
        left--;
        try {
            const k = await knowledge(item.name, item.aliases);
            const patch = { detailsAutoChecked: true, ...emptyPatch(item, k, FILL_TOOLS) };
            patch.updatedAt = serverTimestamp();
            await updateDoc(doc(db, "ingredients", item.id), patch);
            Object.assign(item, patch, { aliases: patch.aliases || item.aliases });
            if (Object.keys(patch).length > 3) filled++;
        } catch (error) { console.warn("Automatic ingredient details did not work: ", error); }
    }
    autoDetailsLeft = left;
    if (made + filled > 0) {
        notify(`${made > 0 ? many(made, "ingredient entry was", "ingredient entries were") + " created from product lists" : ""}${made > 0 && filled > 0 ? " and " : ""}${filled > 0 ? many(filled, "entry was", "entries were") + " completed" : ""} automatically (PubChem, reference table). Only the ones marked "needs review" are left for you.`, "ok");
    }
    return made + filled;
}

let everyIngredient = [];
let ingredients = [];
let binIngredients = [];
let productUse = new Map();
let productUseKnown = false;
let queueProducts = [];            // every product (not binned): the Review queue table reads their lists
const queueView = { show: "all", by: "product", page: 1, size: 8 };
let filling = null;                 // "Fill missing details" while it runs: { stop }
let editingIngredientId = null;
let modal = null;
let sourceUi = null;
let curatorLiveStops = [];
let curatorLiveReady = new Set();

function paintSourceCount() {
    const chip = el("ingredientSourceCount");
    if (!chip || !sourceUi) return;
    const { n, total } = sourceUi.count();
    chip.textContent = `Sources: ${n} of ${total} fields`;
    chip.classList.toggle("ok", total > 0 && n === total);
}
let windowKit = { reset() {} };
let fromProducts = [];
let fdaBrands = [];
let fieldFound = {};
let definitionBasis = null;
let assisted = null;
let org = null;
let openId = "";
let quick = "";
const view = { sort: "name", layout: "rows" };

const el = (id) => document.getElementById(id);
const RISK_LEVELS = ["safe", "caution", "harmful"];
const RISK_NAMES = { harmful: "Harmful", caution: "Caution", safe: "Safe", auto: "App decides" };
const FDA_SUBSTANCE_PAGE = "https://precision.fda.gov/uniisearch/srs/unii/";
const titleOf = (item) => item.name || item.techName || "Unnamed Ingredient";
const byName = (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: "base" });
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const toneOfRisk = (risk) => ({ harmful: "bad", caution: "warn", safe: "ok" }[risk] || "muted");

const brokenText = (text) => /System\.Collections\./i.test(String(text || ""));


// via "search-import" with source "import": what the inventory's Search and import saved before 28 Nov 2026
const needsReview = (item) => !item.reviewed && (item.source === "ai" || item.via === "search-import");

const reviewer = () => (auth.currentUser ? auth.currentUser.uid : "");


const FILTERS = [
    { value: "", label: "All ingredients", test: () => true },
    { value: "review", label: "AI-found, waiting for review", test: needsReview },
    { value: "ai", label: "AI-found (all)", test: (item) => item.source === "ai" },
    { value: "starter", label: "Starter data", test: (item) => item.source === "starter" || item.source === "fda" },
    { value: "admin", label: "Origin not recorded", test: (item) => item.source === "" || item.source === "admin" }
];

const FROM_PRODUCTS = "products";
const NO_CLASS = "__none";
const ADD_CLASS = "__add";
let classCombo = null;
const lacksClass = (item) => needsClassification(item, classifications());
// 30 Nov 2026 (owner QA): tools/classifyIngredients.mjs classified every entry it could from CosIng, the EU inventory and PubChem.
// An entry no official source identifies is marked needsVerification (with the reason) instead of "Needs classification".
const VERIFY = "__verify";
const lacksVerified = (item) => item.needsVerification === true && lacksClass(item);
const lacksClassOnly = (item) => lacksClass(item) && !lacksVerified(item);


const RISK_ORDER = { harmful: 0, caution: 1, "": 2, safe: 3 };
const SORTS = [
    { id: "name", label: "Name A to Z", short: "A to Z", cmp: byName },
    { id: "nameDesc", label: "Name Z to A", short: "Z to A", cmp: (a, b) => byName(b, a) },
    { id: "risk", label: "Most harmful first", short: "most harmful", cmp: (a, b) => RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel] || byName(a, b) },
    { id: "review", label: "Waiting for review first", short: "waiting first", cmp: (a, b) => Number(needsReview(b)) - Number(needsReview(a)) || byName(a, b) },
    { id: "used", label: "Used in most products", short: "most used", cmp: (a, b) => usedInProducts(b) - usedInProducts(a) || byName(a, b) },
    { id: "new", label: "Newest first", short: "newest", cmp: (a, b) => b.addedAt - a.addedAt || byName(a, b) }
];
const sortNow = () => SORTS.find((s) => s.id === view.sort) || SORTS[0];


const QUICK = {
    auto: { label: "Set automatically", test: (item) => item.fitAuto },
    broken: { label: "Broken \"Used in\" text", test: (item) => item.usesBroken },
    noNote: { label: "Flagged without a caution note", test: (item) => (item.riskLevel === "harmful" || item.riskLevel === "caution") && !item.cautionNote },
    unused: { label: "Not in any listed product", test: (item) => productUseKnown && usedInProducts(item) === 0 },
    noEvidence: { label: "Harmful without a regulator's page", test: (item) => item.riskLevel === "harmful" && evidenceProblem("harmful", item.sources) !== "" },
    noPurpose: { label: "No purpose yet", test: (item) => !item.purpose }
};

document.addEventListener("DOMContentLoaded", async () => {
    try { const saved = JSON.parse(localStorage.getItem(VIEW_KEY) || "{}"); if (SORTS.some((s) => s.id === saved.sort)) view.sort = saved.sort; } catch (error) {                   }
    registerData();
    mountShell("curator");

    bindButtons({ "curator.addIngredient": "#addIngredientBtn", "curator.import": "#ingredientDropBox", "curator.classifications": "#manageClassBtn",
        "curator.sort": "#sortMenuBtn" });
    placeInHeader(".search-container", "headerActions");
    wireSignOut();
    setupNavigationGuard();
    await requireAdmin();

    if (TEST_MODE) {
        let hidden = false;
        try { hidden = sessionStorage.getItem("glowup.testBannerHidden") === "1"; } catch (error) { /* storage blocked: show it */ }
        if (!hidden) {
            const banner = document.createElement("div");
            banner.className = "test-banner";
            banner.setAttribute("role", "note");
            const text = document.createElement("p");
            text.className = "test-banner-text";
            text.innerHTML = "<strong>Test copy.</strong> The classifications on this address are a separate test list. Saving an ingredient and the field change are switched off here, so nothing live is changed.";
            const close = document.createElement("button");
            close.type = "button";
            close.className = "test-banner-close";
            close.setAttribute("aria-label", "Hide the test copy notice");
            close.textContent = "Hide";
            close.addEventListener("click", () => { banner.remove(); try { sessionStorage.setItem("glowup.testBannerHidden", "1"); } catch (error) { /* ignore */ } });
            banner.append(text, close);
            document.querySelector("main.main-content > header.topbar").after(banner);
        }
    }
    await loadLists();
    await loadClassifications();

    if (classifications().length === 0) {
        try { await addStartingClassifications(); } catch (error) { console.warn("The starting classifications could not be added:", error); }
    }
    renderFit(el("skinTypesFit"), "skinType", SKIN_TYPES);
    renderPickers(null);
    el("addIngredientForm").addEventListener("click", (event) => {
        const button = event.target.closest("[data-list-edit]");
        if (!button) return;
        if (button.dataset.listEdit === "classifications") { manageClassifications(); return; }
        openListManager(button.dataset.listEdit, {
            ingredients: () => everyIngredient,
            onSaved: async () => { renderPickers(editingIngredientId ? everyIngredient.find((i) => i.id === editingIngredientId) || null : null); renderIngredients(); }
        });
    });

    modal = setupModal(el("addIngredientModal"), () => { editingIngredientId = null; });

    org = createOrganizer({
        noNewFolder: true,                         // 29 Nov 2026 (panel revision): no "New folder" in the Ingredient Curator
        kind: "ingredients", noun: "ingredients", nounOne: "ingredient", allLabel: "All",
        panel: el("ingredientsList").closest(".panel"), host: el("ingredientsList"), shelf: el("ingredientShelf"), shelfAdd: el("ingredientShelfAdd"), shelfEnd: el("ingredientShelfEnd"), bar: el("ingredientBar"),
        folderNames: () => everyIngredient.map((item) => item.folder).filter((name) => name),
        folderOf: (key) => { const item = everyIngredient.find((x) => x.id === key); return item ? item.folder : ""; },
        titleOf: (key) => { const item = everyIngredient.find((x) => x.id === key); return item ? titleOf(item) : ""; },
        count: (v) => (v.kind === "bin" ? binIngredients.length : ingredients.filter((item) => v.kind !== "folder" || sameKey(item.folder) === sameKey(v.name)).length),
        binKeys: () => binIngredients.map((item) => item.id),
        move: moveToFolder, bin: moveToBin, restore: restoreFromBin, purge: purgeFromBin,
        renameFolder: (from, to) => refolder(from, to), deleteFolder: (name) => refolder(name, ""),
        selectionActions: () => [
            { label: "Approve All", className: "bar-quiet", tip: "Approve only selected AI entries that are still waiting for review.", run: approveSelectedIngredients }
        ],
        onView: () => { fromFirstPage(); }
    });
    setAssistPage("curator");
    registerHelpers();

    wireSearch(el("ingredientSearchInput"), el("ingredientSearchClear"), fromFirstPage);

    // 29 Nov 2026 (panel revision): Manage classifications, Import a file, Change the ingredient fields, Clean up and Find
    // duplicates were taken out of Settings: too many tools for the panel. The code is kept: Clean up and the field change still
    // open from the page check (healthLines), only when that check finds something to fix.
    setPageSettings(() => []);
    el("ingredientSourceFilter").addEventListener("change", fromFirstPage);
    el("ingredientRiskFilter").addEventListener("change", fromFirstPage);
    document.querySelectorAll("[data-cq]").forEach((b) => b.addEventListener("click", () => { queueView.show = b.dataset.cq; queueView.page = 1; paintQueueTable(); }));
    mountHints(el("curQueuePanel"));
    el("cqBody").addEventListener("click", onQueueClick);
    setPanelActions("reviewQueue", () => [{ label: "Clear Review Queue", icon: "trash", danger: true, disabled: !productUseKnown || !queueRows().length, run: clearQueue }]);
    document.querySelectorAll("[data-cq-by]").forEach((b) => b.addEventListener("click", () => { queueView.by = b.dataset.cqBy; queueView.page = 1; paintQueueTable(); }));
    el("cqFill").addEventListener("click", fillMissing);
    el("cqFillCancel").addEventListener("click", () => { if (filling) filling.stop = true; el("cqFillSay").textContent = "Stopping..."; });
    attentionLabel(document.querySelector(".cur-toolrow > .spacer"), el("notesList"));
    el("ingredientClassFilter").addEventListener("change", fromFirstPage);
    el("manageClassBtn").addEventListener("click", manageClassifications);
    wirePurposeAndClassification();
    el("curatorStats").addEventListener("click", (event) => {
        const tile = event.target.closest(".stat");
        if (!tile) return;
        narrow(tile.dataset.source || "", tile.dataset.risk || "");
    });
    el("sortMenuBtn").addEventListener("click", (event) => openMenu(event.currentTarget, [{ heading: "Order of the list" }].concat(
        SORTS.map((s) => ({ label: s.label, checked: s.id === view.sort, run: () => { view.sort = s.id; try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (error) {                      } fromFirstPage(); } })))));
    el("ingredientQuick").addEventListener("click", () => { quick = ""; fromFirstPage(); });
    el("addIngredientBtn").addEventListener("click", () => openIngredientForm(null));
    Array.from(el("listLayoutSwitch").querySelectorAll(".seg")).forEach((button) => button.addEventListener("click", () => {
        view.layout = button.dataset.layout === "cards" ? "cards" : "rows";
        try { localStorage.setItem(VIEW_KEY, JSON.stringify(view)); } catch (error) {                      }
        paintListLayout();
    }));
    paintListLayout();

    el("ingredientDropBox").addEventListener("click", () => el("ingredientFileInput").click());
    el("ingredientFileInput").addEventListener("change", (event) => {
        const file = event.target.files && event.target.files[0];
        event.target.value = "";
        if (file) importIngredientFile(file);
    });
    el("ingredientDropBox").addEventListener("dragover", (event) => { event.preventDefault(); event.currentTarget.classList.add("drag-over"); });
    el("ingredientDropBox").addEventListener("dragleave", (event) => event.currentTarget.classList.remove("drag-over"));
    el("ingredientDropBox").addEventListener("drop", (event) => {
        event.preventDefault();
        event.currentTarget.classList.remove("drag-over");
        const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
        if (file) importIngredientFile(file);
    });
    el("addIngredientForm").addEventListener("submit", saveIngredient);
    el("ingredientNameInput").addEventListener("input", showNameClash);
    el("ingredientNameInput").addEventListener("input", paintFieldSources);
    el("addIngredientForm").addEventListener("click", onFieldSourceClick);
    el("addIngredientForm").addEventListener("toggle", onSourcesToggle, true);
    el("ingredientSourcesInput").addEventListener("blur", labelReferenceLinks);
    windowKit = wireWindow(el("addIngredientModal"));
    sourceUi = mountSourceLinks({
        getName: () => el("ingredientNameInput").value,
        getCas: () => ((el("ingredientAliasesInput").value + " " + el("ingredientChemInput").value).match(/\b\d{2,7}-\d{2}-\d\b/) || [""])[0],
        getToken: async () => (auth.currentUser ? auth.currentUser.getIdToken() : ""),
        onChange: paintSourceCount
    });
    el("ingredientNameInput").addEventListener("input", () => sourceUi.refresh());
    el("ingredientQuickBtn").addEventListener("click", quickFillIngredient);
    wireFillModes();
    QUICK_BOXES.concat("ingredientNameInput").forEach((id) => { el(id).addEventListener("input", paintQuickBtn); el(id).addEventListener("change", paintQuickBtn); });
    // leaving the box after typing a new name fills the empty boxes, but not when the admin is going to the section bar
    // (boxes growing during that jump would land it in the wrong place), closing, or pressing Quick fill (it runs anyway)
    el("ingredientNameInput").addEventListener("focusout", (event) => {
        const next = event.relatedTarget;
        if (next && next.closest && next.closest(".ing-nav, [data-close], #ingredientQuickBtn")) return;
        autoFillOnName();
    });
    // Enter in the name box fills too. It never runs by itself on leaving the box: the form would move under the admin's pointer.
    el("ingredientNameInput").addEventListener("input", () => forgetSkinFit(true));
    el("ingredientNameInput").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); quickFillIngredient(); } });
    wirePasteTidy();
    wireLimited();
    el("ingredientAliasesInput").addEventListener("input", showNameClash);
    el("ingredientsList").addEventListener("click", onListClick);
    el("ingredientsList").addEventListener("dblclick", (event) => {
        if (event.target.closest("button, a, .detail-box")) return;
        const card = event.target.closest(".ingredient-card");
        const item = card ? ingredients.find((i) => i.id === card.dataset.id) : null;
        if (item) openIngredientForm(item);
    });

    onListsRefreshed((name) => { if (name === "products") productsStale = true; curatorRefresh(); });
    el("ingredientsList").addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target.matches(".ingredient-card")) { event.preventDefault(); toggleDetails(event.target.dataset.id); } });


    mountCuratorSearch({
        find: (name) => { const key = sameKey(name); return everyIngredient.find((item) => keysOf(item).includes(key)) || null; },
        draft: (name) => draftIngredient(name, { strict: true }),
        add: addSearched,
        reload: () => loadIngredients(),
        open: (item) => openIngredientForm(item),
        show: showWaiting
    });

    const askedFor = new URLSearchParams(window.location.search);
    loadIngredients().then(() => {
        startCuratorLive();
        const named = askedFor.get("q");
        if (named) { const box = el("ingredientSearchInput"); box.value = named; box.dispatchEvent(new Event("input", { bubbles: true })); }
        if (askedFor.get("add") === "1") openIngredientForm(null);
        else if (askedFor.get("cleanup") === "1") openCleanUp();
        else if (askedFor.get("duplicates") === "1") openDuplicates();
    });
    window.addEventListener("pagehide", stopCuratorLive);
    window.addEventListener("pageshow", (event) => { if (event.persisted) startCuratorLive(); });
});

// The curator stat cards follow the ingredient and product collections in real time.
function stopCuratorLive() {
    curatorLiveStops.forEach((stop) => stop());
    curatorLiveStops = [];
    curatorLiveReady = new Set();
}

// a change that arrives while a dialog is open or a reload runs is applied afterwards, never dropped (liveRefresher)
const curatorRefresh = liveRefresher(() => loadIngredients());

function startCuratorLive() {
    stopCuratorLive();
    // only changes made after the page opened (watchChanges): watching the whole collections re-read all of them every visit
    // an ingredient change reloads the (cached) ingredient list; a product change only when it touches what this page reads
    curatorLiveStops.push(watchChanges("ingredients", curatorRefresh, (error) => console.error("Error watching ingredients for curator cards: ", error)));
    curatorLiveStops.push(watchChanges("products", onProductsChanged, (error) => console.error("Error watching products for curator cards: ", error)));
}

function fromFirstPage() { pageState.page = 1; renderIngredients(); }


function paintListLayout() {
    el("ingredientsList").classList.toggle("as-rows", view.layout !== "cards");
    Array.from(el("listLayoutSwitch").querySelectorAll(".seg")).forEach((button) => {
        const on = button.dataset.layout === view.layout;
        button.classList.toggle("on", on);
        button.setAttribute("aria-pressed", String(on));
    });
}

function narrow(source, risk) {
    el("ingredientSearchInput").value = "";
    el("ingredientSourceFilter").value = source;
    el("ingredientRiskFilter").value = risk;
    el("ingredientClassFilter").value = "";
    quick = "";
    if (org.view.kind !== "all") org.show({ kind: "all" }); else fromFirstPage();
}




// Search and import (3 Dec 2026): one ticked name becomes a Pending entry. "ai" source = nobody has checked it yet.
async function addSearched(name, signal) {
    const has = (list) => everyIngredient.some((item) => keysOf(item).some((k) => list.includes(k)));
    if (has([sameKey(name)])) return "listed";
    const draft = await draftIngredient(name, { strict: true });
    if (!draft.identified) return "unknown";
    if (has([draft.name, ...draft.aliases].map(sameKey))) return "listed";
    if (signal.aborted) throw new Error("stopped");
    await addDoc(collection(db, "ingredients"), ingredientRecord(draft, { uid: reviewer(), via: "search-import", stamp: serverTimestamp(), classes: classifications(), maxPurpose: MAX_PURPOSE }));
    return "added";
}

// the new entries wait for review: the list shows only those
function showWaiting() {
    el("ingredientSearchInput").value = ""; el("ingredientRiskFilter").value = ""; el("ingredientSourceFilter").value = "review"; quick = "";
    if (org.view.kind !== "all") org.show({ kind: "all" }); else fromFirstPage();
    el("ingredientsList").closest(".panel").scrollIntoView({ block: "start" });
}

// PERFORMANCE (30 Nov 2026 owner QA): one save used to start up to three whole reloads in a row: the save's own reload, the
// live watcher hearing that same save, and the watcher hearing the product flags the reload had just written. Now:
//   - only ONE reload runs at a time; a call made while it runs waits for it and gets one more pass afterwards (never lost);
//   - the products are scanned again only when a product changed in a way this page reads (productsStale), not on every save;
//   - the app's recommendation flags are refreshed after the list is on screen, once for a burst of changes (scheduleEligibility).
let loading = null, loadAgain = false;
let productsStale = true;
let listedBy = new Map();          // ingredient key -> { key, name, products, trusted } from the last product scan
let productSig = new Map();        // product id -> the fields this page reads, to tell a real product change from a flag write
function loadIngredients() {
    if (loading) { loadAgain = true; return loading; }
    loading = (async () => { do { loadAgain = false; await readIngredients(); } while (loadAgain); })()
        .finally(() => { loading = null; });
    return loading;
}

// the fields of a product this page uses (name, brand, its list, sources, review state, FDA mark); "recommendable" and the
// timestamps are left out on purpose, so the flags this page writes itself do not make it scan every product again
const productSignature = (data) => JSON.stringify([String(data.name || ""), String(data.brandName || ""), data.binned === true, data.reviewed === false,
    String(data.status || "").toLowerCase(), String(data.source || ""), /FDA Philippines: notified as/i.test(String(data.description || "")),
    asArray(data.ingredients), Array.isArray(data.sources) ? data.sources.map(String) : [], String(data.curatorQueueSkip || "")]);

function onProductsChanged(snapshot) {
    const real = snapshot.docChanges().some((change) => change.type === "removed"
        ? productSig.has(change.doc.id)
        : productSig.get(change.doc.id) !== productSignature(change.doc.data()));
    if (!real) return;
    productsStale = true;
    curatorRefresh();
}

let eligibilityTimer = 0;
function scheduleEligibility() {
    clearTimeout(eligibilityTimer);
    eligibilityTimer = setTimeout(async () => {
        try {
            // no ingredients passed: the shared function reads the raw cached list, the same one Brand Inventory uses (see there)
            await refreshRecommendabilityFlags();
        } catch (error) {
            console.error("Could not refresh recommendation eligibility after ingredient curation: ", error);
            notify("Recommendation eligibility could not be refreshed. " + describeError(error), "error");
        }
    }, 1500);
}

async function scanProducts() {
    const productSnapshot = await getDocs(collection(db, "products"));
    const checkedBrands = new Set();
    const nextUse = new Map(), nextListed = new Map(), nextSig = new Map(), nextQueue = [];
    productSnapshot.forEach((d) => {
        const data = d.data();      // each data() call makes a full copy: read it once per product, not ten times
        nextSig.set(d.id, productSignature(data));
        if (data.binned === true) return;
        const brand = String(data.brandName || "").trim();
        if (!skippedFromQueue({ curatorQueueSkip: data.curatorQueueSkip, ingredients: asArray(data.ingredients).map(String) })) nextQueue.push({ id: d.id, status: String(data.status || ""), name: String(data.name || ""), brand: String(data.brandName || ""), ingredients: asArray(data.ingredients).map(String),
            sources: Array.isArray(data.sources) ? data.sources.map(String) : [], pending: data.reviewed === false,
            addedBy: String(data.addedBy || ""), addedAt: toDate(data.createdAt) ? Math.floor(toDate(data.createdAt).getTime() / 1000) : toWholeNumber(data.addedAtUnix) });
        if (data.source === "fdaph" || /FDA Philippines: notified as/i.test(String(data.description || ""))) checkedBrands.add(brand);
        const seen = new Set();
        const trusted = String(data.status || "").toLowerCase() !== "pending";
        const label = [brand, String(data.name || "").trim()].filter((x) => x).join(": ");
        asArray(data.ingredients).forEach((listed) => {
            const key = sameKey(listed);
            if (seen.has(key)) return;
            seen.add(key);
            nextUse.set(key, (nextUse.get(key) || 0) + 1);
            if (!nextListed.has(key)) nextListed.set(key, { key, name: listed, products: [], trusted: false });
            if (trusted) nextListed.get(key).trusted = true;
            nextListed.get(key).products.push(label);
        });
    });
    productUse = nextUse; listedBy = nextListed; productSig = nextSig; queueProducts = nextQueue;
    fdaBrands = Array.from(checkedBrands).filter((name) => name).sort((a, b) => a.localeCompare(b));
    productUseKnown = true;
}

// which names the products list that have no entry yet: from the last product scan, against the current ingredients
function recountFromProducts() {
    if (!productUseKnown) return;
    const known = new Set();
    everyIngredient.forEach((item) => { if (!item.binned) keysOf(item).forEach((k) => known.add(k)); });
    fromProducts = Array.from(listedBy.values()).filter((x) => x.key.length >= 2 && !known.has(x.key)).sort((a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name));
    paintQueueTable();
}

async function readIngredients() {
    const container = el("ingredientsList");
    try {
        const snapshot = await getDocs(collection(db, "ingredients"));
        everyIngredient = snapshot.docs.map((d) => {
            const data = d.data();
            const risk = String(data.riskLevel || "").toLowerCase();
            const made = toDate(data.createdAt), since = toDate(data.binnedAt);
            const uses = typeof data.commonUses === "string" ? data.commonUses : Array.isArray(data.commonUses) ? data.commonUses.map((u) => String(u)).join(", ") : "";
            return {
                id: d.id,
                name: data.name || "",
                techName: data.techName || "",
                rawTech: Object.prototype.hasOwnProperty.call(data, "techName"),
                rawMarked: Object.prototype.hasOwnProperty.call(data, "classificationId"),
                description: data.description || "",
                aliases: aliasesWithInci(data.name, data.techName, asArray(data.aliases)),
                classificationId: String(data.classificationId || ""),
                needsVerification: data.needsVerification === true,
                verificationNote: String(data.verificationNote || ""),
                purpose: String(data.purpose || ""),
                riskLevel: RISK_LEVELS.includes(risk) ? risk : "",
                cautionNote: data.cautionNote || "",
                frequentUseAllergy: String(data.frequentUseAllergy || ""),
                sourceLinks: Object.fromEntries(SOURCE_LINK_FIELDS.map((f) => [f.key, typeof data[f.data] === "string" ? data[f.data] : ""])),
                commonUses: brokenText(uses) ? "" : uses,
                usesBroken: brokenText(uses),
                minAge: toWholeNumber(data.minAge),
                keyActive: data.keyActive === true,
                umbrella: data.umbrella === true,
                highlights: asArray(data.highlights),
                chemicalDescription: String(data.chemicalDescription || ""),
                allergenTags: asArray(data.allergenTags),
                differentFrom: asArray(data.differentFrom),
                avoidForSkinTypes: asArray(data.avoidForSkinTypes),
                goodForSkinTypes: asArray(data.goodForSkinTypes),
                avoidForConditions: asArray(data.avoidForConditions),
                goodForConditions: asArray(data.goodForConditions),
                source: String(data.source || "").trim().toLowerCase(),
                reviewed: data.reviewed === true,
                generic: data.generic === true,
                sources: Array.isArray(data.sources) ? data.sources.map((s) => String(s)) : [],
                fdaUnii: String(data.fdaUnii || "").trim(),
                via: String(data.via || "").trim().toLowerCase(),
                identified: data.identified !== false,
                webSearched: data.webSearched === true,
                autoApproved: data.autoApproved === true,
                fitAuto: data.fitAuto === true,
                fitAiChecked: data.fitAiChecked === true,
                detailsAutoChecked: data.detailsAutoChecked === true,
                fitAutoWhy: String(data.fitAutoWhy || ""),
                folder: cleanFolder(data.folder),
                binned: data.binned === true,
                binnedAt: since ? since.getTime() : 0,
                binnedReason: String(data.binnedReason || ""),
                addedAt: made ? Math.floor(made.getTime() / 1000) : toWholeNumber(data.addedAtUnix),
                addedBy: String(data.addedBy || "")
            };
        });
    } catch (error) {
        console.error("Error fetching ingredients from Firestore: ", error);
        container.innerHTML = `<div class="empty-state"><p class="empty-message error-text">Could not load the ingredients.</p><span class="empty-hint">${escapeHtml(describeError(error))}</span></div>`;
        datasetChanged("ingredients");
        return;
    }

    // paint the list now: the automatic steps below make web requests (up to 30 s each) and must not keep the page on its loading rows
    afterChange();

    if (AUTO_APPROVE_AI && !TEST_MODE) {
        const fresh = everyIngredient.filter((item) => needsReview(item) && !item.binned && item.via !== "search-import" && hasCredibleSource(item));   // an imported draft waits for a person
        if (fresh.length > 0) {
            try {
                for (let i = 0; i < fresh.length; i += BATCH_LIMIT) {
                    const batch = writeBatch(db);
                    fresh.slice(i, i + BATCH_LIMIT).forEach((item) => batch.update(doc(db, "ingredients", item.id), { reviewed: true, autoApproved: true, reviewedAt: serverTimestamp() }));
                    await batch.commit();
                }
                fresh.forEach((item) => { item.reviewed = true; item.autoApproved = true; });
                notify(`${many(fresh.length, "ingredient with a credible source was", "ingredients with a credible source were")} approved automatically.`, "ok");
            } catch (error) {
                console.warn("Automatic approval did not work: ", error);
            }
        }
    }


    // AUTOMATIC FLAGS: an ingredient nobody has flagged yet gets the allergen family, skin types and skin conditions the rules know for it
    // (EU fragrance allergens, sulfates, formaldehyde releasers, ...). The app uses them at once; the card says "set automatically" until an admin saves it.
    if (!TEST_MODE) {
        const conditionIds = allOptions("conditions").map((o) => o.value), allergenIds = allOptions("allergens").map((o) => o.value);
        const refs = await loadRefs();
        // flags from the rules and the reference table, then the details the table can fill (an empty purpose, a PubChem page); never over an admin's own words
        const todo = everyIngredient.map((item) => {
            if (item.binned) return { item, patch: null };
            const fit = autoFitPatch(item, conditionIds, allergenIds, refs);
            const details = autoDetailsPatch(fit ? Object.assign({}, item, fit) : item, refs, MAX_PURPOSE);
            const patch = Object.assign({}, fit || {}, details || {});
            return { item, patch: Object.keys(patch).length ? patch : null };
        }).filter((x) => x.patch);
        if (todo.length > 0) {
            try {
                for (let i = 0; i < todo.length; i += BATCH_LIMIT) {
                    const batch = writeBatch(db);
                    todo.slice(i, i + BATCH_LIMIT).forEach((x) => batch.update(doc(db, "ingredients", x.item.id), Object.assign({}, x.patch, { fitAutoAt: serverTimestamp() })));
                    await batch.commit();
                }
                todo.forEach((x) => Object.assign(x.item, x.patch));
                notify(`${many(todo.length, "ingredient was", "ingredients were")} filled in automatically (allergen and skin flags, purpose, PubChem page). Check them: each card says what a flag is based on.`, "ok");
            } catch (error) {
                console.warn("Automatic flags did not work: ", error);
            }
        }
    }


    if (productsStale) {
        productsStale = false;
        try { await scanProducts(); }
        catch (error) {
            console.warn("Could not read the products: ", error);
            productUseKnown = false;
            productsStale = true;               // tried again on the next reload
        }
    }
    recountFromProducts();
    if (productUseKnown && autoDetailsLeft > 0 && !autoDetailsRunning) autoDetails().then((n) => { if (n > 0) return loadIngredients(); }).catch(() => { });
    scheduleEligibility();
    afterChange();
}


function afterChange() {
    everyIngredient.sort(byName);
    ingredients = everyIngredient.filter((item) => !item.binned);
    binIngredients = everyIngredient.filter((item) => item.binned);
    setBinCount(binIngredients.length, "ingredients");
    if (org) org.sync(everyIngredient.map((item) => item.id));
    fillSourceFilter();
    fillClassFilter();
    renderIngredients();
    datasetChanged("ingredients");
}


function fillSourceFilter() {
    const select = el("ingredientSourceFilter");
    const wanted = select.dataset.ready ? select.value : (new URLSearchParams(window.location.search).get("show") || "");
    select.dataset.ready = "1";
    select.innerHTML = FILTERS.map((f) => `<option value="${f.value}">${escapeHtml(f.label)} (${ingredients.filter(f.test).length})</option>`).join("")
        + `<option value="${FROM_PRODUCTS}">From products, not explained yet (${fromProducts.length})</option>`;
    select.value = wanted === FROM_PRODUCTS || FILTERS.some((f) => f.value === wanted) ? wanted : "";
}


function fillClassFilter() {
    const select = el("ingredientClassFilter"), wanted = select.value;
    const options = [make("", "Any classification"), make(NO_CLASS, `Needs classification (${ingredients.filter(lacksClassOnly).length})`), make(VERIFY, `Needs verification (${ingredients.filter(lacksVerified).length})`)];
    classifications().forEach((c) => options.push(make(c.id, `${c.name} (${ingredients.filter((i) => i.classificationId === c.id).length})`)));
    select.replaceChildren(...options);
    select.value = options.some((o) => o.value === wanted) ? wanted : "";
    function make(value, text) { const option = document.createElement("option"); option.value = value; option.textContent = text; return option; }
}


function fillClassInput(selected) {
    const select = el("ingredientClassInput");
    const make = (value, text) => { const option = document.createElement("option"); option.value = value; option.textContent = text; return option; };

    const placeholder = make("", "Choose a classification"), line = make("", "-"), add = make(ADD_CLASS, "+ Add new classification");
    placeholder.disabled = true; line.disabled = true; line.setAttribute("data-sep", ""); add.setAttribute("data-add", "");
    select.replaceChildren(placeholder, ...classifications().map((c) => make(c.id, c.name)), line, add);
    select.value = classifications().some((c) => c.id === selected) ? selected : "";
    select.dataset.last = select.value;
    if (classCombo) classCombo.refresh();
}

function manageClassifications() {
    openClassificationManager({
        ingredients: () => everyIngredient,
        onChanged: async () => { fillClassInput(el("ingredientClassInput").value); fillClassFilter(); renderIngredients(); datasetChanged("ingredients"); }
    });
}

// SKIN DECISIONS of Quick fill (26 Nov 2026): GlowUp's name rules and PubChem's skin hazard codes tick the allergen families, the
// "Avoid" skin types and conditions, with the reason under each group (fitReasons.js). Only an untouched group is ticked, nothing is
// saved here, and what Quick fill ticked is taken back when the name changes.
let fitRun = 0, autoTicked = null;

function paintWhy(id, notes) {
    el(id).innerHTML = notes.map((n) => `<p class="field-hint">${escapeHtml(n.text)}${/^https:\/\//.test(n.url) ? ` <a class="source-link" href="${escapeHtml(n.url)}" target="_blank" rel="noopener noreferrer">Source</a>` : ""}</p>`).join("");
}

function forgetSkinFit(takeBack) {
    fitRun++;
    if (takeBack && autoTicked) {
        const without = (list, gone) => list.filter((v) => !gone.includes(v));
        writeChecks(el("allergenTagsChecks"), without(readChecks(el("allergenTagsChecks")), autoTicked.allergens));
        [["skinTypesFit", autoTicked.types], ["conditionsFit", autoTicked.conditions]].forEach(([id, gone]) => {
            const now = readFit(el(id));
            writeFit(el(id), without(now.avoid, gone), now.good);
        });
        if (autoTicked.umbrella) el("ingredientUmbrellaInput").checked = false;
        const box = el("ingredientSourcesInput");
        box.value = box.value.split("\n").filter((line) => !autoTicked.sources.includes(line.trim())).join("\n");
        paintSourceCount();
    }
    autoTicked = null;
    ["allergenWhy", "skinTypesWhy", "conditionsWhy", "riskWhy"].forEach((id) => { el(id).innerHTML = ""; });
}

async function fillSkinFit(name, found, filled) {
    const run = ++fitRun;
    const refs = await loadRefs();
    const hazards = found && found.cid ? await lookupHazards(found.cid) : { ok: false, codes: [], url: "" };
    // a late answer is dropped: the form was closed or reopened, or the name is another one now
    if (run !== fitRun || el("addIngredientModal").style.display === "none" || el("ingredientNameInput").value.replace(/\s+/g, " ").trim() !== name) return false;
    const plan = planFit({ rules: suggestFit([name].concat(toList(el("ingredientAliasesInput").value)), refs), hazards });
    const known = (kind, ids) => ids.filter((id) => allOptions(kind).some((o) => o.value === id));
    const done = { allergens: [], types: [], conditions: [], umbrella: false, sources: [] };
    const kept = { text: "Left as you set it. What was found:", url: "" };

    const allergens = known("allergens", plan.allergenTags);
    if (readChecks(el("allergenTagsChecks")).length > 0) plan.notes.allergens.unshift(kept);
    else if (allergens.length) { writeChecks(el("allergenTagsChecks"), allergens); done.allergens = allergens; filled.push("allergen family"); }

    [["skinTypesFit", plan.avoidForSkinTypes, "types", "skinTypes", "skin types"]].forEach(([id, avoid, key, note, label]) => {
        const now = readFit(el(id));
        if (now.avoid.length + now.good.length > 0) plan.notes[note].unshift(kept);
        else if (avoid.length) { writeFit(el(id), avoid, []); done[key] = avoid; filled.push(label); }
    });

    if (plan.umbrella && !el("ingredientUmbrellaInput").checked) { el("ingredientUmbrellaInput").checked = true; done.umbrella = true; filled.push("umbrella term"); }

    const box = el("ingredientSourcesInput");
    plan.sources.forEach((line) => {
        const lines = box.value.split("\n").map((x) => x.trim()).filter(Boolean);
        const next = lines.concat(line).join("\n");
        if (!lines.includes(line) && lines.length < 10 && next.length <= (box.maxLength > 0 ? box.maxLength : 900)) { box.value = next; done.sources.push(line); }
    });
    paintSourceCount();

    autoTicked = done;
    paintWhy("allergenWhy", plan.notes.allergens);
    paintWhy("skinTypesWhy", plan.notes.skinTypes);
    paintWhy("conditionsWhy", plan.notes.conditions);
    paintWhy("riskWhy", plan.notes.risk);
    return true;
}

// ---- the EU CosIng index (Phase 4, 29 Nov 2026: "ingredients should come from an API") ----
// Asked through api/source-link.js (mode "cosing", answers kept a day there and for this visit here). Only an EXACT INCI name
// counts: first the typed name, then up to 3 of the other names PubChem gave ("Glycerine" -> glycerin -> GLYCERIN).
const cosingAnswers = new Map();
async function askCosing(name) {
    const key = name.trim().toLowerCase();
    if (cosingAnswers.has(key)) return cosingAnswers.get(key);
    let results = [];
    try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : "";
        const res = await fetch("/api/source-link", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ mode: "cosing", name }), signal: AbortSignal.timeout(12000) });
        if (!res.ok) return null;                                            // busy or not reachable: not kept, so a later try asks again
        const body = await res.json();
        results = Array.isArray(body.results) ? body.results : [];
    } catch (error) { return null; }
    cosingAnswers.set(key, results);
    return results;
}
async function cosingFor(typed, otherNames) {
    const tries = [typed].concat((otherNames || []).filter((n) => /^[a-z0-9][a-z0-9 ,.\-/()']{2,60}$/i.test(n)).slice(0, 3));
    let reached = false;
    for (const name of tries) {
        const results = await askCosing(name);
        if (results === null) continue;
        reached = true;
        const hit = cosingPick(results, [name]);
        if (hit) return { hit, via: name, reached };
    }
    return { hit: null, via: "", reached };
}

// Quick fill: empty boxes only. PubChem gives other names and the technical description (with its page as the source
// link of those boxes); the CosIng index gives the official INCI name, its other names and its functions (Purpose); the
// classification is chosen from words in the name. The risk level is never set here.
async function quickFillIngredient() {
    const status = (text, tone) => { const s = el("ingredientQuickStatus"); s.textContent = text || ""; s.className = "field-hint qf-status" + (tone ? " " + tone : ""); };
    const name = el("ingredientNameInput").value.replace(/\s+/g, " ").trim();
    if (name.length < 3) { status("Type the INCI name first (at least 3 letters).", "warn"); el("ingredientNameInput").focus(); return; }
    const button = el("ingredientQuickBtn");
    if (quickBusy) return;
    quickBusy = true;
    forgetSkinFit(true);
    setBusy(button, true, "Looking up...");
    lastAutoName = sameKey(name);                                    // leaving the box afterwards does not ask again
    status(`Looking up "${name}" on PubChem and the EU CosIng index...`);
    const filled = [];
    try {
        const found = await lookupIngredient(name).catch(() => null);
        const cos = await cosingFor(name, found ? found.aliases : []);
        const hit = cos.hit;
        const empty = (id) => !el(id).value.trim();
        const put = (id, value, label) => { if (value && empty(id)) { el(id).value = value; autoFilled.boxes[id] = value; el(id).dispatchEvent(new Event("input", { bubbles: true })); filled.push(label); return true; } return false; };
        // Also known as: the official INCI name (when the typed one differs), CosIng's other names, then PubChem's; cut at a comma
        const others = [];
        if (hit && sameKey(hit.inci) !== sameKey(name)) others.push(inciTitle(hit.inci));
        if (hit) others.push(...(hit.names || []));
        if (found && found.cid) others.push(...found.aliases);
        const seenNames = new Set([sameKey(name)]);
        let aliasText = "";
        for (const n of others) { const k = sameKey(n); if (!k || seenNames.has(k)) continue; seenNames.add(k); const next = aliasText ? `${aliasText}, ${n}` : n; if (next.length > 300) break; aliasText = next; }
        if (put("ingredientAliasesInput", aliasText, "other names")) autoSource("aliases", hit && hit.page ? hit.page : found && found.cid ? pubchemCompoundPage(found.cid) : "");
        if (found && found.cid && put("ingredientChemInput", found.chemical.slice(0, 600), "what the chemical is")) autoSource("chemicalDescription", pubchemCompoundPage(found.cid));
        if (hit && put("ingredientPurposeInput", cosingPurpose(hit.functions, MAX_PURPOSE), "purpose (CosIng functions)") && hit.page) autoSource("purpose", hit.page);
        const select = el("ingredientClassInput");
        let className = classificationName(select.value) || "";
        if (!select.value) {
            // 3 Dec 2026: the same order as the background fill (30 Nov): the official CosIng functions decide first
            // (_Shared/cosingClassMap.js), the word guess only when they match no classification. No match: the box stays empty.
            const classes = classifications();
            const officialId = hit ? classForFunctions(hit.functions, classes.map((c) => c.id), hit.inci) : "";
            const guess = (officialId && classes.find((c) => c.id === officialId)) || suggestClassification(name, [found ? found.chemical : "", hit ? (hit.functions || []).join(" ") : ""].join(" "), classes);
            if (guess) { select.value = guess.id; select.dataset.last = guess.id; markClassAuto(guess.id); if (classCombo) classCombo.refresh(); className = guess.name; filled.push(`classification (${guess.name})`); }
        }
        if (className && empty("ingredientPurposeInput")) put("ingredientPurposeInput", className.split("/")[0].trim().slice(0, MAX_PURPOSE), "purpose");
        put("ingredientDescInput", friendlyStarter(name, className.split("/")[0].trim()), "a first plain-words sentence");
        if (!(await fillSkinFit(name, found, filled))) { status(""); return; }
        showNameClash(); paintLimited(); paintSourceCount();
        // what the CosIng index said: the official name, how it was found, and any EU restriction (never turned into a risk level)
        const official = hit ? `EU CosIng: ${hit.inci}${cos.via !== name ? ` (found through "${cos.via}")` : ""}.` + (hit.restriction ? ` EU restriction listed: ${hit.restriction.slice(0, 140)}. Read it before you set the risk level.` : "")
            : cos.reached ? `"${name}" is not an INCI name in the EU CosIng index: check the spelling on the pack.` : "The CosIng index could not be reached; PubChem only.";
        if (filled.length === 0) status(`${official} ${found || hit ? "Nothing new to fill: the boxes already have text." : `PubChem does not know "${name}" either. Fill the boxes by hand.`}`, "warn");
        else status(`${official} Filled: ${filled.join(", ")}. Read each box, then press Save. Nothing is saved yet.`, hit && !hit.restriction ? "ok" : "warn");
        // the typed name is not the official one: offer it as the name (the typed one stays as Also known as)
        if (hit && sameKey(hit.inci) !== sameKey(name)) {
            const use = document.createElement("button");
            use.type = "button"; use.className = "row-btn qf-use-inci"; use.textContent = `Use ${inciTitle(hit.inci)}`;
            use.title = "Make the official INCI name the name; what you typed is kept under Also known as";
            use.addEventListener("click", () => {
                const official = inciTitle(hit.inci), typedName = el("ingredientNameInput").value.trim();
                const aliases = toList(el("ingredientAliasesInput").value).filter((a) => sameKey(a) !== sameKey(official));
                if (typedName && !aliases.some((a) => sameKey(a) === sameKey(typedName))) aliases.unshift(typedName);
                el("ingredientNameInput").value = official;
                el("ingredientAliasesInput").value = aliases.join(", ").slice(0, 300);
                ["ingredientNameInput", "ingredientAliasesInput"].forEach((id) => el(id).dispatchEvent(new Event("input", { bubbles: true })));
                lastAutoName = sameKey(official);
                use.remove();
                showNameClash();
            });
            el("ingredientQuickStatus").append(" ", use);
        }
    } catch (error) { status("The look-up did not finish. Check the internet connection and try again.", "warn"); }
    finally { setBusy(button, false); quickBusy = false; paintQuickBtn(); }
}

// ---------- 3 Dec 2026 (owner): "Fill from the name" is greyed out when every box it fills already has text ----------
// The boxes it fills that the admin can see (the technical description is hidden, so it does not count). The button stays
// visible; Enter in the INCI name box still runs the fill. The last fill's result line is left as it is.
const QUICK_BOXES = ["ingredientAliasesInput", "ingredientPurposeInput", "ingredientClassInput", "ingredientDescInput"];
let quickBusy = false;
function paintQuickBtn() {
    const button = el("ingredientQuickBtn"), full = el("ingredientQuickFull");
    if (!button || quickBusy) return;
    const allFilled = QUICK_BOXES.every((id) => String(el(id).value || "").trim() !== "");
    button.disabled = allFilled;
    button.classList.toggle("is-full", allFilled);
    if (full) full.hidden = !allFilled;
}

// ---------- 3 Dec 2026 (owner): what the last found ingredient filled by itself ----------
// Picking another result before saving takes back what the previous one filled by itself (only boxes still holding exactly
// that text, and its links), so the new ingredient never keeps the old one's automatic classification or purpose. A
// classification the admin chose is kept. select.dataset.auto marks an automatic classification.
let autoFilled = { boxes: {}, sources: {}, link: "", classId: "" };
function resetAutoFilled() { autoFilled = { boxes: {}, sources: {}, link: "", classId: "" }; delete el("ingredientClassInput").dataset.auto; }
function markClassAuto(id) { autoFilled.classId = id; el("ingredientClassInput").dataset.auto = "1"; }
function autoSource(key, url) { if (!url || !sourceUi) return; const before = sourceUi.values(); sourceUi.setIfEmpty(key, url); if (JSON.stringify(before) !== JSON.stringify(sourceUi.values())) autoFilled.sources[key] = url; }
function takeBackAutoFilled() {
    for (const [id, value] of Object.entries(autoFilled.boxes)) {
        if (el(id).value === value) { el(id).value = ""; el(id).dispatchEvent(new Event("input", { bubbles: true })); }
    }
    for (const [key, url] of Object.entries(autoFilled.sources)) sourceUi.clearIf(key, url);
    if (autoFilled.link) {
        const box = el("ingredientSourcesInput");
        const lines = box.value.split(/\r?\n/).filter((l) => l.trim() && l.trim() !== autoFilled.link);
        if (lines.join("\n") !== box.value) { box.value = lines.join("\n"); box.dispatchEvent(new Event("input", { bubbles: true })); }
    }
    const select = el("ingredientClassInput");
    if (autoFilled.classId && select.dataset.auto && select.value === autoFilled.classId) { select.value = ""; select.dataset.last = ""; if (classCombo) classCombo.refresh(); }
    resetAutoFilled();
    paintQuickBtn();
}

// ---------- 3 Dec 2026 (owner): one "Find and import" box (was Manual | Search INCI | From URL, 2 Dec) ----------
// A link (http:// or https://) runs Import from URL; anything else runs the INCI search (INCI list, then the EU CosIng index).
// Both end in the form's own "Fill from the name" (EU CosIng index, PubChem, GlowUp's rules): empty boxes only, nothing is
// saved until Save. A name the Curator already has opens THAT entry instead of a new one (no duplicate), so it can be completed.
const isLink = (text) => /^https?:\/\//i.test(String(text || "").trim());
function findIngredient() {
    clearTimeout(inciSearchTimer);
    if (isLink(el("inciSearchInput").value)) importFromUrl(); else runInciSearch();
}
function clearFind() {
    clearTimeout(inciSearchTimer); inciSearchRun++;
    el("inciSearchInput").value = "";
    el("inciSearchResults").innerHTML = "";
    findSay("A name, or a link from EU CosIng, CosIng Checker, PubChem or COSMILE Europe.");
}
function findSay(text, tone) { const s = el("inciSearchSay"); s.textContent = text; s.className = "field-hint" + (tone ? " " + tone : ""); }

function curatorEntryNamed(name) {
    const key = sameKey(name);
    return key ? everyIngredient.find((item) => !item.binned && keysOf(item).includes(key)) || null : null;
}

/** Puts a found name in the form (or opens the entry that already has it) and runs the look-up; `link` is kept as a reference. */
async function fillFromFound(name, link, mode = "manual") {
    const existing = curatorEntryNamed(name);
    if (existing && editingIngredientId !== existing.id) {
        openIngredientForm(existing);
        notify(`"${titleOf(existing)}" is already in the Curator: its entry is open, so it can be completed instead of added twice.`, "info");
    } else if (!existing) {
        takeBackAutoFilled();                                        // another result picked: the last one's automatic values go
        el("ingredientNameInput").value = inciTitle(name);
        el("ingredientNameInput").dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (link && link.url) {
        const box = el("ingredientSourcesInput");
        const lines = box.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const line = `${SITES[link.site] || "Source"} | ${link.url}`;
        if (!lines.some((l) => l.endsWith(link.url)) && lines.length < 10) { lines.push(line); autoFilled.link = line; box.value = lines.join("\n"); box.dispatchEvent(new Event("input", { bubbles: true })); }
    }
    await quickFillIngredient();
    el("ingredientNameInput").scrollIntoView({ block: "nearest" });
}

let inciSearchTimer = 0, inciSearchRun = 0;
function wireFillModes() {
    const search = el("inciSearchInput");
    // a name searches as it is typed; a link waits for Find Ingredient (or Enter)
    search.addEventListener("input", () => {
        clearTimeout(inciSearchTimer);
        if (isLink(search.value)) { inciSearchRun++; el("inciSearchResults").innerHTML = ""; findSay("Press Find Ingredient to import from this link."); return; }
        inciSearchTimer = setTimeout(runInciSearch, 250);
    });
    search.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); findIngredient(); } });
    el("ingredientFindBtn").addEventListener("click", findIngredient);
    el("inciSearchResults").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-inci]");
        if (!b) return;
        // the results stay listed, so another one can be picked before saving; the picked one is marked
        el("inciSearchResults").querySelectorAll("li").forEach((li) => li.classList.toggle("picked", li.contains(b)));
        fillFromFound(b.dataset.inci, b.dataset.page ? { site: "cosingchecker", url: b.dataset.page } : null);
    });
}

/** Search INCI database: the INCI list on the website first (instant), then the CosIng index for common and other names. */
async function runInciSearch() {
    const typed = el("inciSearchInput").value.replace(/\s+/g, " ").trim();
    const say = el("inciSearchSay"), list = el("inciSearchResults");
    say.className = "field-hint";
    const run = ++inciSearchRun;
    list.innerHTML = "";
    if (typed.length < 2) { findSay("Type at least 2 letters."); return; }
    say.textContent = "Searching...";
    const index = await loadInciIndex();
    if (run !== inciSearchRun) return;
    const known = (n) => !!curatorEntryNamed(n);
    const local = index ? searchInci(index, typed, known, 30) : { results: [], total: 0 };
    const rows = local.results.map((r) => ({ inci: r.inci, meta: r.inCurator ? "In the Curator" : r.cosingId ? `CosIng ${r.cosingId}` : "INCI list", inCurator: r.inCurator, page: "" }));
    const paint = (note) => {
        list.innerHTML = rows.map((r) => `<li><span class="inci-name" title="${escapeHtml(inciTitle(r.inci))}">${escapeHtml(inciTitle(r.inci))}${r.via ? ` <span class="inci-meta">(${escapeHtml(r.via)})</span>` : ""}</span><span class="inci-meta">${escapeHtml(r.meta)}</span>`
            + `<button type="button" class="btn small" data-inci="${escapeHtml(r.inci)}"${r.page ? ` data-page="${escapeHtml(r.page)}"` : ""}>${r.inCurator ? "Open to Review/Edit" : "Add to Review/Edit"}</button></li>`).join("");
        say.textContent = note;
    };
    paint(rows.length ? (local.total > rows.length ? `${local.total} INCI names match; the first ${rows.length} are shown. Type more to narrow it down.` : `${rows.length} INCI name${rows.length === 1 ? "" : "s"} match.`) : index ? "Looking for it under other names..." : "The INCI list could not be loaded. Looking it up in the CosIng index...");
    if (rows.length >= 8 || typed.length < 3) { if (!rows.length) say.textContent = "No matching INCI name."; return; }
    // a common or other name (Vitamin B3, Water): the EU CosIng index knows its INCI name
    const answer = await askCosing(typed);
    if (run !== inciSearchRun) return;
    if (answer === null) { if (!rows.length) say.textContent = "No matching INCI name in the list, and the CosIng index could not be reached. Try again, or type the name in the box below."; return; }
    const seen = new Set(rows.map((r) => sameKey(r.inci)));
    for (const hit of answer) {
        if (!hit || !hit.inci || seen.has(sameKey(hit.inci))) continue;
        seen.add(sameKey(hit.inci));
        const inCurator = known(hit.inci);
        rows.push({ inci: String(hit.inci).toUpperCase(), meta: inCurator ? "In the Curator" : "EU CosIng index", inCurator, page: hit.page || "", via: sameKey(hit.inci) === sameKey(typed) ? "" : `for "${typed}"` });
    }
    paint(rows.length ? `${rows.length} match${rows.length === 1 ? "" : "es"} (INCI list and EU CosIng index).` : "No matching ingredient found. Check the spelling, or type the name in the box below.");
}

/** Import from URL: which ingredient the link is about, then the same look-up; the link is kept under Reference links. */
async function importFromUrl() {
    const say = findSay;
    const button = el("ingredientFindBtn");
    if (button.disabled) return;
    inciSearchRun++; el("inciSearchResults").innerHTML = "";
    const link = parseSourceUrl(el("inciSearchInput").value);
    if (link.error) { say(link.error, "warn"); el("inciSearchInput").focus(); return; }
    setBusy(button, true, "Importing...");
    try {
        let name = link.name || "";
        if (link.cosingId) {
            say("Reading the CosIng id...");
            const index = await loadInciIndex();
            name = index ? nameOfCosingId(index, link.cosingId) : "";
            if (!name) { say(`CosIng entry ${link.cosingId} is not in GlowUp's INCI list (it may be newer than the list). Open the page, copy the INCI name, and search for it here.`, "warn"); return; }
        } else if (link.cid) {
            say("Asking PubChem which compound this is...");
            const res = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${link.cid}/synonyms/JSON`, { signal: AbortSignal.timeout(12000) }).catch(() => null);
            const data = res && res.ok ? await res.json().catch(() => null) : null;
            const info = data && data.InformationList && data.InformationList.Information ? data.InformationList.Information[0] : null;
            const names = info && Array.isArray(info.Synonym) ? info.Synonym : [];
            if (!names.length) { say(res && res.status === 404 ? "PubChem has no compound with this number. Check the link." : "PubChem could not be reached. Try again in a minute, or search for the name here.", "warn"); return; }
            // the PubChem name that is an official INCI name, if one is; else its main name
            const index = await loadInciIndex();
            const inci = index ? names.slice(0, 60).map((n) => identifyInci(index, n)).find((r) => r.state === "inci") : null;
            name = inci ? inci.inci : names[0];
        }
        if (!name || name.length < 2) { say("No ingredient name could be read from this link.", "warn"); return; }
        say(`${SITES[link.site]}: "${inciTitle(name)}". Looking up its details...`);
        await fillFromFound(name, link, "url");
        say(`Imported from ${SITES[link.site]}. Check every box, then press Save. The link is kept under Reference links.`, "ok");
        el("inciSearchInput").value = "";
    } catch (error) {
        console.warn("Import from URL:", error);
        say("The import did not finish. Check the internet connection and try again.", "warn");
    } finally { setBusy(button, false); }
}

function wirePurposeAndClassification() {
    const purpose = el("ingredientPurposeInput"), select = el("ingredientClassInput");
    purpose.maxLength = MAX_PURPOSE;
    classCombo = makeCombo(select);
    purpose.addEventListener("input", paintPurposeCount);
    select.addEventListener("change", async () => {
        delete select.dataset.auto; autoFilled.classId = "";
        if (select.value !== ADD_CLASS) { select.dataset.last = select.value; return; }
        const before = select.dataset.last || "";
        select.value = before;
        const made = await askNewClassification();
        fillClassInput(made ? made.id : before);
        if (made) { fillClassFilter(); renderIngredients(); }
    });
}
let paintNameCount = () => { };           // the name field's counter (charLimit.js); no auto height on a one-line box
function paintPurposeCount() { paintLimited(); paintNameCount(); }





const LIMITED_IDS = ["ingredientPurposeInput", "ingredientCautionInput", "ingredientUsesInput", "ingredientAliasesInput", "ingredientDescInput", "ingredientChemInput", "ingredientSourcesInput"];
let limitedWidth = 0;
function wireLimited() {
    paintNameCount = attachCounters(["ingredientNameInput"]);
    LIMITED_IDS.forEach((id) => {
        const box = el(id);
        if (!box || box.dataset.limitedWired) return;
        box.dataset.limitedWired = "1";
        if (box.classList.contains("one-line")) {
            box.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
            box.addEventListener("input", () => { if (/[\r\n]/.test(box.value)) box.value = box.value.replace(/\s*[\r\n]+\s*/g, " "); });
        }
        box.addEventListener("input", () => paintLimited(box));
    });
    if (typeof ResizeObserver === "function") {
        const body = el("ingBody");
        new ResizeObserver(() => { const w = body.clientWidth; if (w !== limitedWidth) { limitedWidth = w; fitLimited(); } }).observe(body);
    }
}
function paintLimited(only) {
    LIMITED_IDS.forEach((id) => {
        const box = el(id);
        if (only && only !== box) return;
        // maxlength remains active on the field; no counter is shown below it.
    });
    if (!only) fitLimited();
}

function fitLimited() {
    const canvas = fitLimited.canvas || (fitLimited.canvas = document.createElement("canvas")), ctx = canvas.getContext("2d");
    LIMITED_IDS.forEach((id) => {
        const box = el(id);
        if (!box.maxLength || box.maxLength < 0 || !box.offsetParent) return;
        const cs = getComputedStyle(box);
        ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const sample = "abcdefghijklmnopqrstuvwxyz ABCDEFGHIJKLMNOPQRSTUVWXYZ .,-";
        const perChar = ctx.measureText(sample).width / sample.length;
        const inner = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (inner <= 0) return;
        const lines = Math.min(box.maxLength > 200 ? 4 : 99, Math.max(1, Math.ceil((box.maxLength * perChar * 1.08) / inner)));
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45;
        const extra = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
        box.style.minHeight = Math.ceil(lines * lh + extra) + "px";
    });
}


const fieldChangeWaits = () => everyIngredient.length > 0 && (classifications().length === 0 || everyIngredient.some((item) => item.rawTech || !item.rawMarked));
function runFieldChange() { return openFieldMigration(async () => { await loadIngredients(); }); }


// PERFORMANCE (30 Nov 2026 owner QA, "every click lags"): an entry's names are turned into keys ONCE, not on every comparison.
// The Review queue, the "most used" sort and the duplicate checks asked for them millions of times per redraw. The kept keys
// are thrown away by themselves when the name, INCI name or other names change (the stamp below). Callers only read the list.
const keyMemo = new WeakMap();
function keysOf(item) {
    const stamp = item.name + "\u0001" + item.techName + "\u0001" + item.aliases.join("\u0001");
    const kept = keyMemo.get(item);
    if (kept && kept.stamp === stamp) return kept.keys;
    const keys = [item.name, item.techName, ...item.aliases].map(sameKey).filter((k) => k.length > 0);
    keyMemo.set(item, { stamp, keys });
    return keys;
}


function nameClashes(name, aliases) {
    const mine = new Set([name, ...(aliases || [])].map(sameKey).filter((k) => k.length > 0));
    return everyIngredient.filter((other) => other.id !== editingIngredientId && !other.binned && !differentIds.has(other.id) && keysOf(other).some((k) => mine.has(k)));
}


function showNameClash() {
    const box = el("ingredientNameClash");
    if (!box) return;
    box.replaceChildren();
    const name = el("ingredientNameInput").value.replace(/\s+/g, " ").trim();
    if (!name) { box.hidden = true; return; }
    const found = nameClashes(name, toList(el("ingredientAliasesInput").value).filter((a) => sameKey(a) !== sameKey(name)));
    if (found.length === 0) { box.hidden = true; return; }
    box.hidden = false;
    found.slice(0, 3).forEach((other) => {
        const exact = sameKey(other.name) === sameKey(name);
        const row = document.createElement("div");
        row.className = "name-clash-row";
        const words = document.createElement("span");
        words.textContent = `Already in the library: "${titleOf(other)}"${exact ? "." : " (it uses this name as Also known as)."}`;
        const actions = document.createElement("span");
        actions.className = "name-clash-actions";
        const open = document.createElement("button");
        open.type = "button"; open.className = "btn"; open.textContent = "Open it";
        open.addEventListener("click", () => { modal.close(); openIngredientForm(other); });
        actions.append(open);
        if (!exact) {
            const different = document.createElement("button");
            different.type = "button"; different.className = "btn"; different.textContent = "It is a different ingredient";
            different.addEventListener("click", () => { differentIds.add(other.id); showNameClash(); });
            actions.append(different);
        }
        row.append(words, actions);
        box.append(row);
    });
}

function usedInProducts(item) {
    let total = 0;
    new Set(keysOf(item)).forEach((key) => { total += productUse.get(key) || 0; });
    return total;
}


function renderPickers(item) {
    const allergens = readChecks(el("allergenTagsChecks")), highlights = readChecks(el("highlightTagsChecks"));
    const conditions = readFit(el("conditionsFit"));
    renderChecks(el("allergenTagsChecks"), "allergenTags", optionsOf("allergens", (item ? item.allergenTags : []).concat(allergens)));
    renderChecks(el("highlightTagsChecks"), "highlights", optionsOf("highlights", (item ? item.highlights : []).concat(highlights)).filter((o) => !BUILT_IN_HIGHLIGHTS.includes(o.value)));
    renderFit(el("conditionsFit"), "condition", optionsOf("conditions", (item ? item.avoidForConditions.concat(item.goodForConditions) : []).concat(conditions.avoid, conditions.good)));
    writeChecks(el("allergenTagsChecks"), allergens);
    writeChecks(el("highlightTagsChecks"), highlights);
    writeFit(el("conditionsFit"), conditions.avoid, conditions.good);
}

const labelOf = (options, value) => {
    const match = options.find((o) => o.value.toLowerCase() === String(value).toLowerCase());
    return match ? match.label : value;
};


function proofLines(item) {
    const lines = [];
    const links = sourceLinks(item.sources);
    if (links) {
        const lead = item.source !== "ai" || item.via === "search-import" ? "Source: "
            : item.webSearched ? "Pages the AI's web search used: "
            : "Pages named by the AI (it did not search the web, so open them and check): ";
        lines.push(lead + links);
    }
    if (item.fdaUnii)
        lines.push(`Listed in the US FDA substance registry: <a class="source-link" href="${FDA_SUBSTANCE_PAGE}${encodeURIComponent(item.fdaUnii)}" target="_blank" rel="noopener noreferrer">UNII ${escapeHtml(item.fdaUnii)}</a>`);
    else if (item.source === "ai" && item.via !== "search-import")
        lines.push("No match in the US FDA substance registry was recorded for this name.");
    return lines;
}


// the three results of the redesign plan (27 Nov 2026): Flagged, No rule matched, Not identified (importChain.judgeEntry)
const resultOf = (item) => judgeEntry({ ...item, identified: item.identified !== false && !(item.via === "search-import" && !item.sources.length && !item.classificationId) }).result;

function paintStats() {
    const inBin = org.view.kind === "bin";
    const source = el("ingredientSourceFilter").value, risk = el("ingredientRiskFilter").value;
    const tiles = [
        { label: "Ingredients", value: ingredients.length, iconName: "flask", source: "", risk: "", tip: "Show every ingredient." },
        { label: "Waiting for review", value: ingredients.filter(needsReview).length, iconName: "inbox", source: "review", risk: "", tip: "Added by a scan or an import and not checked yet." },
        { label: "Flagged", value: ingredients.filter((i) => resultOf(i) === "flagged").length, iconName: "flag", source: "", risk: "r:flagged", tip: "" },
        { label: "No rule matched", value: ingredients.filter((i) => resultOf(i) === "none").length, iconName: "check", source: "", risk: "r:none", tip: "" },
        { label: "Not identified", value: ingredients.filter((i) => resultOf(i) === "unknown").length, iconName: "alert", source: "", risk: "r:unknown", tip: "" },
    ];

    paintQueueTabs(inBin, source, risk);
    const buttons = Array.from(el("curatorStats").querySelectorAll(".stat"));
    tiles.forEach((t, index) => {
        const button = buttons[index];
        if (!button) return;
        const value = button.querySelector(".stat-value");
        if (value) { value.textContent = String(t.value); value.classList.remove("skeleton"); }
        button.classList.toggle("on", !inBin && t.source === source && t.risk === risk && !!(source || risk));
    });
}

// the Review queue of page 34: what waits, what is not identified, what the rules set by themselves
function paintQueueTabs() { paintQueueTable(); }

// 28 Nov 2026 (owner): the Review queue is a TABLE: product | its ingredient list | source. Each ingredient is a button: an entry
// that is missing opens the Add form with the name filled in, an entry that waits or is not identified opens its form.
// PERFORMANCE (30 Nov 2026): the ROOT CAUSE of the lag. Every redraw (each search letter, click, page turn) repainted the
// Review queue, and for every ingredient of every product it walked the whole library (products x ingredients x 722 entries).
// Now: one key -> entry table per list (built again only when afterChange makes a new list; same first-match result as the
// old .find), and the queue rows are kept until the ingredients or the products change.
let entryIndex = { list: null, byKey: new Map() };
function entryByKey(key) {
    if (entryIndex.list !== ingredients) {
        const byKey = new Map();
        ingredients.forEach((item) => keysOf(item).forEach((k) => { if (!byKey.has(k)) byKey.set(k, item); }));
        entryIndex = { list: ingredients, byKey };
    }
    return entryIndex.byKey.get(key) || null;
}
let queueMemo = { list: null, products: null, rows: [] };

function ingredientState(name) {
    const key = sameKey(name);
    const entry = key ? entryByKey(key) : null;
    if (!entry) return { state: "missing", entry: null };
    if (resultOf(entry) === "unknown") return { state: "unknown", entry };
    if (needsReview(entry)) return { state: "waiting", entry };
    return { state: "ok", entry };
}
function queueRows() {
    if (queueMemo.list === ingredients && queueMemo.products === queueProducts) return queueMemo.rows;
    const rows = buildQueueRows();
    queueMemo = { list: ingredients, products: queueProducts, rows };
    return rows;
}
function buildQueueRows() {
    return queueProducts.map((p) => {
        const parts = p.ingredients.map((name) => ({ name, ...ingredientState(name) }));
        const has = (st) => parts.some((x) => x.state === st);
        return { p, parts, missing: has("missing"), waiting: has("waiting"), unknown: has("unknown") };
    }).filter((r) => r.missing || r.waiting || r.unknown)
        .sort((a, b) => Number(b.p.pending) - Number(a.p.pending) || a.p.name.localeCompare(b.p.name));
}
const CQ_WORD = { missing: "not in the Curator", waiting: "waiting for review", unknown: "not identified", ok: "checked" };
const CQ_WHY = { missing: "Not in the Curator", waiting: "Waiting for review", unknown: "Not identified" };
const cqChip = (name, state) => `<button type="button" class="cq-ing ${state}" data-cq-ing="${escapeHtml(name)}" aria-label="${escapeHtml(name)}: ${CQ_WORD[state]}">${escapeHtml(name)}</button>`;

// every name "Fill missing details" would look up: not in the Curator, or an unchecked entry with an empty box
function fillTargets() {
    return byIngredient(queueRows(), sameKey).filter((r) => r.state === "missing" || (r.entry && !r.entry.reviewed && emptyBoxes(r.entry).length > 0));
}

function paintQueueTable() {
    const body = el("cqBody");
    if (!body) return;
    if (!productUseKnown) return;
    const all = queueRows();
    const perName = queueView.by === "ingredient";
    const base = perName ? byIngredient(all, sameKey) : all;
    const inGroup = (r, group) => group === "all" || (perName ? r.state === group : r[group]);
    ["all", "missing", "waiting", "unknown"].forEach((group) => {
        const cell = el("cq" + group[0].toUpperCase() + group.slice(1));
        if (cell) cell.textContent = String(base.filter((r) => inGroup(r, group)).length);
    });
    el("cqCount").textContent = all.length ? String(all.length) : "";
    document.querySelectorAll("[data-cq]").forEach((b) => { const on = b.dataset.cq === queueView.show; b.setAttribute("aria-pressed", String(on)); b.classList.toggle("on", on); });
    document.querySelectorAll("[data-cq-by]").forEach((b) => { const on = b.dataset.cqBy === queueView.by; b.setAttribute("aria-pressed", String(on)); b.classList.toggle("on", on); });
    if (!filling) {
        const n = fillTargets().length;
        el("cqFill").disabled = n === 0;
        el("cqFill").textContent = n ? `Fill missing details (${n})` : "Fill missing details";
    }
    el("cqHead").innerHTML = (perName ? "<th>Ingredient</th><th>Why it needs you</th><th>Used in</th>" : "<th>Product</th><th>Ingredient list</th>")
        + "<th>Added by</th><th>Date and time</th>" + (perName ? "" : '<th class="cq-act"><span class="sr-only">Actions</span></th>');
    el("cqHead").closest("table").classList.toggle("by-product", !perName);
    const rows = base.filter((r) => inGroup(r, queueView.show));
    const unit = perName ? "ingredients" : "products";
    if (!rows.length) {
        const empty = !all.length ? "No product has an ingredient that needs you." : "Nothing in this group.";
        body.innerHTML = `<tr><td colspan="5" class="table-message">${empty}</td></tr>`;
        renderPager(el("cqPager"), queueView, 0, paintQueueTable, unit);
        return;
    }
    const shown = paginate(rows, queueView);
    body.innerHTML = shown.map(perName ? cqNameRow : cqProductRow).join("");
    renderPager(el("cqPager"), queueView, rows.length, paintQueueTable, unit);
    who.need(shown.map((r) => (perName ? addedOf(r) : r.p).addedBy)).then((fresh) => { if (fresh) paintQueueTable(); });
}
// 3 Dec 2026 (owner): who added it (app user or admin) and when, in Philippine time; nothing saved shows "Not recorded"
const who = createWhoAdded(async (name, id) => { const snap = await getDoc(doc(db, name, id)); return snap.exists() ? snap.data() : null; });
const cqAdded = (from) => `<td class="cq-by small" data-label="Added by">${addedByHtml(who, from.addedBy, escapeHtml)}</td>
        <td class="cq-when small" data-label="Date and time">${escapeHtml(formatManila(from.addedAt)) || `<span class="muted">Not recorded</span>`}</td>`;
function cqNameRow(r) {
    const empty = r.entry ? emptyBoxes(r.entry) : [];
    const names = r.products.slice(0, 3).map((p) => p.name || "Unnamed product").join(", ");
    return `<tr><td><div class="cq-list">${cqChip(r.name, r.state)}</div></td>
        <td>${CQ_WHY[r.state]}${empty.length ? `<div class="small muted">Empty: ${escapeHtml(empty.join(", "))}</div>` : ""}</td>
        <td><strong>${many(r.products.length, "product", "products")}</strong><div class="small muted">${escapeHtml(names)}${r.products.length > 3 ? ` and ${r.products.length - 3} more` : ""}</div></td>
        ${cqAdded(addedOf(r))}</tr>`;
}
function cqProductRow(r) {
    const name = r.p.name || "Unnamed product";
    return `<tr><td class="cq-product"><strong>${escapeHtml(name)}</strong><div class="small muted">${escapeHtml(r.p.brand)}${r.p.pending ? " · Pending" : ""}</div></td>
        <td><div class="cq-list">${r.parts.map((x) => cqChip(x.name, x.state)).join("")}</div></td>
        ${cqAdded(r.p)}
        <td class="cq-act"><button type="button" class="icon-btn small" data-cq-menu="${escapeHtml(r.p.id)}" aria-haspopup="menu" aria-label="Options for ${escapeHtml(name)}">${icon("more")}</button></td></tr>`;
}

// ---------- removing from the Review queue: only the queue mark is written, never a product's or an ingredient's data ----------
async function removeFromQueue(list, title, message, confirmLabel) {
    if (!list.length) return;
    if (TEST_MODE) { notify("This is the test copy of the site: saving is switched off here.", "info"); return; }
    if (!(await askConfirm({ title, message, items: list.map((p) => p.name || "Unnamed product"), confirmLabel, danger: true }))) return;
    const gone = new Set();
    try {
        for (let at = 0; at < list.length; at += BATCH_LIMIT) {
            const batch = writeBatch(db), part = list.slice(at, at + BATCH_LIMIT);
            part.forEach((p) => batch.update(doc(db, "products", p.id), { curatorQueueSkip: listSignature(p.ingredients) }));
            await batch.commit();
            part.forEach((p) => gone.add(p.id));
        }
        notify(`${many(gone.size, "product", "products")} removed from the Review queue. Nothing was deleted.`, "ok");
    } catch (error) {
        console.error("Review queue:", error);
        notify("Not everything was removed from the queue. " + describeError(error), "error");
    }
    queueProducts = queueProducts.filter((p) => !gone.has(p.id));
    paintQueueTable();
}
const removeOne = (p) => removeFromQueue([p], "Remove from the Review queue?",
    "Only this queue entry is removed. The product and its ingredient records stay. It comes back if its ingredient list changes.", "Remove from queue");
function clearQueue() {
    const list = queueRows().map((r) => r.p);
    removeFromQueue(list, `Clear the Review queue (${list.length})?`,
        "This removes every product now in the queue, whatever filter is chosen. No product or ingredient record is deleted. A product comes back if its ingredient list changes.", "Clear Review Queue");
}
function showQueueProduct(p) {
    const frame = dialogFrame(p.name || "Unnamed product", () => frame.close());
    const links = p.sources.map((line) => line.slice(line.lastIndexOf("|") + 1).trim()).filter((u) => /^https:\/\//i.test(u));
    frame.box.insertAdjacentHTML("beforeend", `
        <p class="modal-intro">${escapeHtml([p.brand || "Brand not recorded", p.status].filter(Boolean).join(" · "))}</p>
        <p class="cq-detail"><strong>Ingredients (${p.ingredients.length})</strong><br>${escapeHtml(p.ingredients.join(", ")) || "None saved"}</p>
        ${links.length ? `<p class="cq-detail"><strong>Sources</strong><br>${links.map((u) => `<a href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(u)}</a>`).join("<br>")}</p>` : ""}
        <div class="modal-actions"><button type="button" class="cancel-btn" data-act="close">Close</button>
            <a class="save-btn" href="../_Admin_Brand_Inventory/adminBrandInventory.html?q=${encodeURIComponent(p.name)}">Open in Brand Inventory</a></div>`);
    frame.box.querySelector('[data-act="close"]').addEventListener("click", () => frame.close());
}

// ---------- Fill missing details (3 Dec 2026): one name at a time, empty boxes only, everything stays waiting for review ----------
const FILL_TOOLS = { aliases: aliasesWithInci, definition: friendlyStarter };

async function fillOne(target, knowledge, conditionIds, allergenIds, refs) {
    const key = sameKey(target.name);
    const entry = everyIngredient.find((item) => keysOf(item).includes(key)) || null;
    if (entry) {
        if (entry.reviewed) return "";
        const patch = emptyPatch(entry, await knowledge(entry.name, entry.aliases), FILL_TOOLS);
        if (Object.keys(patch).length) {
            await updateDoc(doc(db, "ingredients", entry.id), { ...patch, detailsAutoChecked: true, updatedAt: serverTimestamp() });
            Object.assign(entry, patch);
        }
        const left = emptyBoxes(entry);
        return left.length ? `${entry.name}: still empty: ${left.join(", ")}` : "";
    }
    const name = String(target.name).replace(/\s+/g, " ").trim().slice(0, 80);
    const id = stableIngredientId(name);
    const k = await knowledge(name, []);
    if (!id || (!k.page && !k.guess && !k.job)) return `${name}: no source knows this name, so nothing was added`;
    const base = { name, techName: "", aliases: k.aliasList, fitAuto: false, allergenTags: [], avoidForSkinTypes: [], avoidForConditions: [], goodForSkinTypes: [], goodForConditions: [], sources: [] };
    const fit = autoFitPatch(base, conditionIds, allergenIds, refs) || {};
    const kind = k.guess ? k.guess.name.split("/")[0].trim() : "";
    const data = Object.assign({
        name, aliases: aliasesWithInci(name, "", k.aliasList), classificationId: k.guess ? k.guess.id : "", purpose: k.job,
        description: friendlyStarter(name, kind), chemicalDescription: k.chemical, riskLevel: "", cautionNote: "", commonUses: "", minAge: 0,
        sources: Array.from(new Set([k.page ? "PubChem | " + k.page : "", fit.sources ? REF_CREDIT : "", k.job ? REF_CREDIT : ""].filter(Boolean))).slice(0, 10),
        folder: "", source: "ai", via: "product-auto", reviewed: false, webSearched: false, addedBy: reviewer(),
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(), detailsAutoChecked: true
    }, fit);
    if (k.page) { data.aliasesSourceUrl = k.page; if (k.chemical) data.chemicalSourceUrl = k.page; }
    if (!(await createOnce(doc(db, "ingredients", id), data))) return `${name}: an entry with this name is already saved`;
    const left = emptyBoxes(data);
    return left.length ? `${name}: still empty: ${left.join(", ")}` : "";
}

async function fillMissing() {
    if (filling) return;
    if (TEST_MODE) { notify("This is the test copy of the site: saving is switched off here.", "info"); return; }
    if (autoDetailsRunning) { notify("The page is still filling some entries by itself. Try again in a moment.", "info"); return; }
    const targets = fillTargets();
    if (!targets.length) return;
    filling = { stop: false };
    autoDetailsRunning = true;                      // keeps the page's own background filling away while this runs
    const say = el("cqFillSay"), report = el("cqFillReport"), button = el("cqFill"), cancel = el("cqFillCancel");
    button.disabled = true; cancel.hidden = false; report.hidden = true; el("cqFillRun").hidden = false;
    const left = [];
    let done = 0, failed = 0;
    try {
        const refs = await loadRefs();
        const knowledge = makeKnowledge(refs, classifications());
        const conditionIds = allOptions("conditions").map((o) => o.value), allergenIds = allOptions("allergens").map((o) => o.value);
        for (const target of targets) {
            if (filling.stop) break;
            say.textContent = `Filling ${done + 1} of ${targets.length}: ${target.name}`;
            try {
                const line = await fillOne(target, knowledge, conditionIds, allergenIds, refs);
                if (line) left.push(line);
            } catch (error) {
                console.warn("Fill missing details:", target.name, error);
                failed++;
                left.push(`${target.name}: could not be saved or looked up. Try again later.`);
            }
            done++;
        }
    } catch (error) {
        left.push("The reference lists could not be read. " + describeError(error));
    }
    say.textContent = `${filling.stop ? "Stopped. " : ""}${done} of ${targets.length} looked up${failed ? `, ${failed} failed` : ""}. Nothing is approved: check each entry and save it.`;
    cancel.hidden = true;
    filling = null;
    autoDetailsRunning = false;
    report.hidden = left.length === 0;
    report.querySelector("summary").textContent = `Still needs you (${left.length})`;
    report.querySelector("ul").innerHTML = left.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
    await loadIngredients();
    paintQueueTable();
}
function onQueueClick(event) {
    const more = event.target.closest("[data-cq-menu]");
    if (more) {
        const p = queueProducts.find((x) => x.id === more.dataset.cqMenu);
        if (p) openMenu(more, [{ label: "View Product Details", icon: "eye", run: () => showQueueProduct(p) }, { label: "Remove from Review Queue", icon: "trash", danger: true, run: () => removeOne(p) }]);
        return;
    }
    const chip = event.target.closest("[data-cq-ing]");
    if (!chip) return;
    const name = chip.dataset.cqIng;
    const { entry } = ingredientState(name);
    if (entry) { openIngredientForm(entry); return; }
    openIngredientForm(null);
    const box = el("ingredientNameInput");
    box.value = name.replace(/\s+/g, " ").trim().slice(0, 80);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    autoFillIngredient();                                   // a new entry: every box is empty, so the look-up fills them by itself
}

function renderIngredients() {
    const container = el("ingredientsList");
    const typed = el("ingredientSearchInput").value, term = sameKey(typed);
    const filter = FILTERS.find((f) => f.value === el("ingredientSourceFilter").value) || FILTERS[0];
    const risk = el("ingredientRiskFilter").value, classFilter = el("ingredientClassFilter").value;
    const now = org.view, inBin = now.kind === "bin", folder = now.kind === "folder" ? now.name : "";
    paintStats();
    el("sortNow").textContent = sortNow().short;
    el("ingredientQuick").innerHTML = quick && !inBin ? `<button type="button" class="filter-chip" data-tip="Showing only these ingredients. Click to show all again.">${escapeHtml(QUICK[quick].label)}${icon("x")}</button>` : "";

    if (!inBin && el("ingredientSourceFilter").value === FROM_PRODUCTS) { renderFromProducts(term, typed); return; }


    const matches = (item) => matchesSearch(typed, [item.name, item.techName, ...item.aliases, item.description]);
    const pool = inBin ? binIngredients : ingredients;
    const shown = (inBin
        ? pool.filter(matches).sort((a, b) => b.binnedAt - a.binnedAt || byName(a, b))
        : pool.filter((item) => filter.test(item)
            && (!risk || (risk.startsWith("r:") ? resultOf(item) === risk.slice(2) : risk === "auto" ? !item.riskLevel : item.riskLevel === risk))
            && (!folder || sameKey(item.folder) === sameKey(folder))
            && (!classFilter || (classFilter === NO_CLASS ? lacksClassOnly(item) : classFilter === VERIFY ? lacksVerified(item) : item.classificationId === classFilter))
            && (!quick || QUICK[quick].test(item)) && matches(item)).sort(sortNow().cmp));

    el("ingredientCountLine").textContent = inBin ? (pool.length === 0 ? "" : `${many(shown.length, "entry", "entries")} · left out by the app`)
        : everyIngredient.length === 0 ? "" : shown.length === ingredients.length ? `${ingredients.length} in all` : `${shown.length} of ${ingredients.length}${folder ? ` · in "${folder}"` : ""}`;
    renderPager(el("ingredientPager"), pageState, shown.length, renderIngredients, "ingredients");
    renderPager(el("ingredientPagerTop"), pageState, shown.length, renderIngredients, "ingredients");

    if (shown.length === 0) {
        const message = everyIngredient.length === 0 ? "No ingredients yet."
            : inBin ? (term ? `Nothing in the Recycle bin matches "${escapeHtml(typed)}".` : "The Recycle bin is empty.")
            : term ? `No ingredient matches "${escapeHtml(typed)}"${filter.value || risk || folder || quick || classFilter ? " in this view" : ""}.`
            : quick ? "No ingredient like that. Click the chip above to show all again."
            : folder ? `"${escapeHtml(folder)}" is empty.`
            : filter.value === "review" ? "Nothing is waiting for review."
            : "No ingredients in this view.";
        const hint = everyIngredient.length === 0 ? "Add the first one with the Ingredient button."
            : inBin && !term ? "Drag a card onto the bin to remove it."
            : folder && !term ? "Drag cards onto its chip above."
            : "";
        container.innerHTML = `<div class="empty-state"><p class="empty-message">${message}</p>${hint ? `<span class="empty-hint">${hint}</span>` : ""}</div>`;
    } else container.innerHTML = paginate(shown, pageState).map((item) => cardOf(item, inBin)).join("");
    org.refresh();
    refreshAssist();
}


function renderFromProducts(term, typed) {
    const container = el("ingredientsList");
    const shown = fromProducts.filter((x) => matchesSearch(typed, [x.name]));
    el("ingredientCountLine").textContent = `${shown.length} listed by products, no entry yet`;
    renderPager(el("ingredientPager"), pageState, shown.length, renderIngredients, "ingredients");
    renderPager(el("ingredientPagerTop"), pageState, shown.length, renderIngredients, "ingredients");
    if (shown.length === 0) {
        container.innerHTML = `<div class="empty-state"><p class="empty-message">${term ? `Nothing matches "${escapeHtml(typed)}".` : productUseKnown ? "Every ingredient the products list has an entry here." : "The products could not be read."}</p></div>`;
    } else container.innerHTML = paginate(shown, pageState).map((x) => {
        const open = openId === "new:" + x.key;
        const detail = !open ? "" : `
            <div class="detail-box">
                <dl class="detail-grid">
                    <dt>Listed by</dt><dd>${x.products.slice(0, 12).map((name) => `<span class="chip">${escapeHtml(name)}</span>`).join("")}${x.products.length > 12 ? `<span class="muted small">and ${x.products.length - 12} more</span>` : ""}</dd>
                    <dt>In the app</dt><dd>No entry here yet: the app uses its own built-in knowledge for it, or looks it up when it is scanned.</dd>
                </dl>
                <div class="detail-actions"><button type="button" class="row-btn main" data-act="write" data-name="${escapeHtml(x.name)}" data-tip="Opens the form with the name filled in. You write what it is and how the app should judge it.">${icon("plus")}Write its entry</button></div>
            </div>`;
        return `
            <article class="ingredient-card from-product${open ? " open" : ""}" data-id="new:${escapeHtml(x.key)}" tabindex="0" aria-expanded="${open}">
                <header class="card-head"><h4 class="ingredient-name">${escapeHtml(x.name)}</h4></header>
                <div class="card-sub"><p class="ingredient-tech">in ${many(x.products.length, "product", "products")}</p>${toneBadge("No entry yet", "muted", "Listed by products in the inventory. Nothing is written about it here yet.")}</div>
                ${detail}
            </article>`;
    }).join("");
    org.refresh();
    refreshAssist();
}

const actionButton = (classes, act, id, iconHtml, title, tip, preview) =>
    `<button type="button" class="icon-btn small ${classes}" data-act="${act}" data-id="${escapeHtml(id)}" aria-label="${escapeHtml(title)}" data-tip-title="${escapeHtml(title)}" data-tip="${escapeHtml(tip)}"${preview ? ` data-tip-preview="${escapeHtml(preview)}"` : ""}>${iconHtml}</button>`;


function cardOf(item, inBin) {
    const open = item.id === openId;
    const review = needsReview(item);
    const riskText = item.riskLevel ? `How the app judges it: ${RISK_NAMES[item.riskLevel]}.` : "No risk level is set here: the app decides by its own built-in knowledge.";
    const buttons = [];
    if (inBin) {
        buttons.push(actionButton("row-btn approve", "restore", item.id, icon("undo"), "Restore", "Back to the list. The app uses it again."));
        buttons.push(actionButton("row-btn danger", "purge", item.id, icon("trash"), "Delete forever", "Delete it from the database.", "It asks first. This cannot be undone."));
    } else {
        if (review) buttons.push(actionButton("row-btn approve", "approve", item.id, icon("check"), "Approve", "You have checked this entry: the app may now trust it like one typed here.", "To correct it first, open it and press Edit: saving also approves it."));
        buttons.push(actionButton("row-btn danger", "bin", item.id, BIN_ICON, "Recycle bin", "Remove this ingredient.", "It goes to the Recycle bin and can be restored."));
    }
    const word = { flagged: "Flagged", none: "No rule matched", unknown: "Not identified" }[resultOf(item)];
    const tone = { flagged: "warn", none: "", unknown: "bad" }[resultOf(item)];
    // QA 30 Nov 2026 (owner): the list shows the name, ONE status pill and the actions. The pill is the most urgent of:
    // waiting for review, needs a classification, not identified, flagged; otherwise the classification. The details
    // (result, caution for, source) are in the opened entry.
    const state = review ? ["Pending", "warn", "Waiting for your review."]
        : lacksVerified(item) ? ["Needs verification", "warn", item.verificationNote || "No official source identifies this name yet."]
        : lacksClass(item) ? ["Needs classification", "warn", "Give it a classification."]
        : resultOf(item) === "unknown" ? [word, tone, "No source identifies this name yet."]
        : resultOf(item) === "flagged" ? [word, tone, "A GlowUp rule flags it for some skin profiles. Open it to see which."]
        : [classificationName(item.classificationId), "", "Classification"];
    const columns = `<span class="cur-state"><span class="chip ${state[1]}" title="${escapeHtml(state[2])}">${escapeHtml(state[0])}</span></span>`;
    return `
        <article class="ingredient-card${review ? " needs-review" : ""}${open ? " open" : ""}" data-id="${escapeHtml(item.id)}" data-key="${escapeHtml(item.id)}" data-drag tabindex="0" aria-expanded="${open}">
            <header class="card-head">
                <button type="button" class="pick" role="checkbox" aria-checked="false" aria-label="Select ${escapeHtml(titleOf(item))}"></button>
                <h4 class="ingredient-name">${escapeHtml(titleOf(item))}</h4>
                <span class="spacer"></span>
                <div class="btn-group row-actions">${buttons.join("")}</div>
            </header>
            <div class="card-sub"><p class="ingredient-tech">${escapeHtml(firstAlias(item))}</p><span class="class-cell">${classCell(item)}</span>${inBin ? "" : columns}${review ? statusBadge("Pending") : ""}${toneBadge(RISK_NAMES[item.riskLevel || "auto"], toneOfRisk(item.riskLevel), riskText)}</div>
            ${open ? detailOf(item, inBin) : ""}
        </article>`;
}


const classCell = (item) => lacksVerified(item) ? `<span class="chip warn" title="${escapeHtml(item.verificationNote)}">Needs verification</span>`
    : lacksClass(item) ? `<span class="chip warn">Needs classification</span>` : `<span class="chip">${escapeHtml(classificationName(item.classificationId))}</span>`;


function detailOf(item, inBin) {
    const review = needsReview(item);
    const origin = item.via === "search-import" ? "by Search and import" : originLabel(item.source);
    const facts = [];

    if (item.purpose) facts.push(["Purpose", escapeHtml(item.purpose)]);
    facts.push(["Definition", escapeHtml(item.description || "No description provided.")]);
    if (item.chemicalDescription) facts.push(["What the chemical is", escapeHtml(item.chemicalDescription)]);
    if (item.aliases.length > 0) facts.push(["Also known as", escapeHtml(item.aliases.join(", "))]);
    if (item.commonUses) facts.push(["Used in", escapeHtml(item.commonUses)]);
    else if (item.usesBroken) facts.push(["Used in", `<span class="chip warn" data-tip="An older build of the app wrote text here that is not a description. It is not shown to anyone. Edit and save to replace it.">text from the app could not be read</span>`]);
    if (item.cautionNote) facts.push(["Caution", "It " + escapeHtml(item.cautionNote)]);
    {
        const counted = countSaved(item);
        const links = SOURCE_LINK_FIELDS.filter((f) => f.enabled && item.sourceLinks && /^https:\/\//i.test(item.sourceLinks[f.key] || ""))
            .map((f) => `<a class="source-link" href="${escapeHtml(item.sourceLinks[f.key])}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.label)}</a>`);
        if (counted.total > 0) facts.push(["Field sources", `<span class="chip">Sources: ${counted.n} of ${counted.total} fields</span>${links.length ? " " + links.join(" · ") : ""}`]);
    }

    const chips = [];
    if (item.keyActive) chips.push(`<span class="chip pink">Key active</span>`);
    if (item.umbrella) chips.push(`<span class="chip warn">Umbrella term</span>`);
    if (item.minAge > 0) chips.push(`<span class="chip warn">Age ${item.minAge}+</span>`);
    item.highlights.forEach((t) => chips.push(`<span class="chip pink">Highlight: ${escapeHtml(labelOf(allOptions("highlights"), t))}</span>`));
    item.allergenTags.forEach((t) => chips.push(`<span class="chip warn">Allergen: ${escapeHtml(labelOf(allOptions("allergens"), t))}</span>`));
    item.avoidForSkinTypes.forEach((t) => chips.push(`<span class="chip warn">Avoid: ${escapeHtml(labelOf(SKIN_TYPES, t))} skin</span>`));
    item.avoidForConditions.forEach((t) => chips.push(`<span class="chip warn">Avoid: ${escapeHtml(labelOf(allOptions("conditions"), t))}</span>`));
    item.goodForSkinTypes.forEach((t) => chips.push(`<span class="chip good">Good: ${escapeHtml(labelOf(SKIN_TYPES, t))} skin</span>`));
    item.goodForConditions.forEach((t) => chips.push(`<span class="chip good">Good: ${escapeHtml(labelOf(allOptions("conditions"), t))}</span>`));
    if (item.fitAuto) chips.push(`<span class="chip review" data-tip="${escapeHtml(item.fitAutoWhy || "Set by GlowUp's rules from the ingredient name.")} Press Edit to correct it; saving marks the flags as checked.">flags set automatically: check</span>`);
    if (chips.length > 0) facts.push(["For the app", chips.join("")]);

    if (productUseKnown) { const used = usedInProducts(item); facts.push(["In products", used === 0 ? "Not in any listed product yet" : many(used, "listed product", "listed products")]); }
    if (item.folder) facts.push(["Folder", escapeHtml(item.folder)]);
    if (origin) facts.push(["Added", escapeHtml(origin) + (review ? ` <span class="chip review" data-tip="Until you approve it, the app uses this entry's warnings but never counts it as proof that the ingredient is safe.">needs review</span>` : item.autoApproved ? ` <span class="chip" data-tip="Approved by itself because it came with a credible source: the US FDA substance registry, or a page from a regulator, a medical or scientific body, or an ingredient database that the AI's web search used. Press Edit to correct it.">approved automatically</span>` : item.reviewed ? " · reviewed" : "")]);
    const proof = proofLines(item);
    if (proof.length > 0) facts.push(["Sources", `<span class="source-line">${proof.join("<br>")}</span>`]);
    if (inBin && item.binnedAt) facts.push(["Removed", escapeHtml(timeAgo(new Date(item.binnedAt))) + (item.binnedReason ? ` · ${escapeHtml(item.binnedReason)}` : "")]);

    const button = (cls, act, iconHtml, label, tip) => `<button type="button" class="row-btn ${cls}" data-act="${act}" data-id="${escapeHtml(item.id)}" data-tip="${escapeHtml(tip)}">${iconHtml}${label}</button>`;
    const buttons = inBin
        ? [button("main", "restore", icon("undo"), "Restore", "Back to the list. The app uses it again."), `<span class="spacer"></span>`, button("danger", "purge", icon("trash"), "Delete forever", "Delete it from the database. It asks first.")]
        : [button("main", "edit", icon("edit"), "Edit", "Change the wording, the risk level or who should avoid it.")]
            .concat(review ? [button("approve", "approve", icon("check"), "Approve", "You have checked it: the app may trust it.")] : [])
            .concat([button("", "folder", icon("folder"), "Folder", "Put it in a folder, or take it out."), `<span class="spacer"></span>`, button("danger", "bin", BIN_ICON, "Recycle bin", "Remove it. It can be restored from the Recycle bin.")]);

    return `
        <div class="detail-box">
            <dl class="detail-grid">${facts.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}</dl>
            <div class="detail-actions">${buttons.join("")}</div>
        </div>`;
}

function toggleDetails(id) {
    openId = openId === id ? "" : id;
    renderIngredients();
    if (openId) { const card = el("ingredientsList").querySelector(`.ingredient-card[data-id="${CSS.escape(openId)}"]`); if (card) { card.focus({ preventScroll: true }); card.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }
}





// Page 35: "Caution for skin types" is a row of tick chips; "Good for skin types" is a second, folded row (`<id>Good`).
// A type is never both: ticking one side unticks the other.
const goodHost = (container) => el(container.id + "Good");

function renderFit(container, group, options) {
    const chips = (kind, tip) => options.map((o) => `<label class="fit-row fit-chip" data-value="${escapeHtml(o.value)}"><input type="checkbox" value="${kind}" aria-label="${tip}: ${escapeHtml(o.label)}"><span>${escapeHtml(o.label)}</span></label>`).join("");
    container.innerHTML = chips("avoid", "Caution");
    const good = goodHost(container);
    if (good) good.innerHTML = chips("good", "Good for");
    [[container, good], [good, container]].forEach(([from, other]) => {
        if (!from || !other) return;
        from.onchange = (event) => {
            if (!event.target.checked) return;
            const row = event.target.closest(".fit-row");
            const twin = row && Array.from(other.querySelectorAll(".fit-row")).find((x) => x.dataset.value === row.dataset.value);
            if (twin) twin.querySelector("input").checked = false;
        };
    });
}


function readFit(container) {
    const ticked = (host) => host ? Array.from(host.querySelectorAll(".fit-row")).filter((row) => row.querySelector("input:checked")).map((row) => row.dataset.value) : [];
    // the hidden skin-condition list has no "Good" row of its own: its saved values are kept by writeFit below
    const good = goodHost(container);
    return { avoid: ticked(container), good: good ? ticked(good) : JSON.parse(container.dataset.good || "[]") };
}


function writeFit(container, avoid, good) {
    const lower = (list) => new Set((Array.isArray(list) ? list : []).map((v) => String(v).toLowerCase()));
    const no = lower(avoid), yes = lower(good);
    const set = (host, wanted) => host && host.querySelectorAll(".fit-row").forEach((row) => { row.querySelector("input").checked = wanted.has(row.dataset.value.toLowerCase()); });
    set(container, no);
    const goodRows = goodHost(container);
    set(goodRows, yes);
    if (!goodRows) container.dataset.good = JSON.stringify(Array.isArray(good) ? good : []);
    else if (yes.size) goodRows.closest("details").open = true;
}











const sourcesOpen = new Map();
try { JSON.parse(sessionStorage.getItem("glowup.curator.sourcesOpen") || "[]").forEach((field) => sourcesOpen.set(field, true)); } catch (error) {                                      }
function rememberSources() {
    try { sessionStorage.setItem("glowup.curator.sourcesOpen", JSON.stringify(Array.from(sourcesOpen).filter(([, open]) => open).map(([field]) => field))); } catch (error) {                              }
}

function sourceRow(link, detail) {
    const hint = link.kind === "search" ? "" : link.copyName ? ` <span class="site-hint">site search</span>` : ` <span class="site-hint">list</span>`;
    const act = link.canRef
        ? `<button type="button" class="ref-add" data-add-ref="${escapeHtml(link.id)}" aria-label="Add ${escapeHtml(link.label)} page of this ingredient to Reference links">+ ref</button>`
        : `<button type="button" class="ref-add" disabled aria-disabled="true" aria-label="Add ${escapeHtml(link.label)} to Reference links (not available: no page of this ingredient)">+ ref</button>`;
    return `<li class="lookup-row"><span class="lookup-name"><a class="source-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" data-source="${escapeHtml(link.id)}">${escapeHtml(link.label)}</a>${hint}</span>`
        + `<span class="lookup-text">${escapeHtml(detail)}</span><span class="lookup-act">${act}</span></li>`;
}

function paintFieldSources() {
    const name = el("ingredientNameInput").value.trim();
    document.querySelectorAll("[data-field-sources]").forEach((box) => {
        const field = box.dataset.fieldSources;
        const guide = FIELD_GUIDE[field];
        if (!guide) { box.hidden = true; box.innerHTML = ""; return; }
        const helper = guide.helper ? `<p class="field-hint lookup-helper">${escapeHtml(guide.helper)}</p>` : "";
        if (guide.sources.length === 0 && field !== "sources") { box.innerHTML = helper; box.hidden = !helper; return; }
        const links = field === "sources" ? allSourcesFor(name) : linksFor(field, name);
        if (links.length === 0) { box.hidden = true; box.innerHTML = ""; return; }
        const found = (fieldFound[field] || []).filter((page) => page && /^https:\/\//i.test(page.url || "")).map((page) =>
            `<a class="source-link" href="${escapeHtml(page.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(page.title || page.site || page.url)}</a> `
            + `<span class="chip source-kind${page.tone ? " " + page.tone : ""}">${escapeHtml(page.label || "Source")}</span>`);

        const basis = field === "description" && definitionBasis && /^https:\/\//i.test(definitionBasis.url || "")
            ? `<p class="definition-basis"><b>Based on:</b> <a class="source-link" href="${escapeHtml(definitionBasis.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(definitionBasis.title)}</a>`
                + (definitionBasis.quote ? ` <q>${escapeHtml(definitionBasis.quote)}</q>` : "")
                + (definitionBasis.replaced && definitionBasis.replaced.length ? `<br><span class="warn-text">The AI's text named a use this source does not give (${escapeHtml(definitionBasis.replaced.join(", "))}), so the definition was written from the source instead.</span>` : "")
                + `</p>` : "";
        const where = found.length && !basis ? `<p class="definition-basis"><b>Where this box's text came from:</b> ${found.join(" · ")}</p>` : "";
        const rows = links.map((link) => sourceRow(link, field === "sources" ? "Used for: " + link.usedFor.join(", ") : link.lookFor)).join("");
        const extra = (guide.title ? `<p class="field-hint"><b>${escapeHtml(guide.title)}</b></p>` : "") + helper
            + `<p class="field-hint lookup-note">+ ref is only for a page of this ingredient. For any other source, find the ingredient on its site and paste the page address in Reference links.</p>`;
        box.innerHTML = basis + where + `<details class="sources-box" data-sources-field="${escapeHtml(field)}"${sourcesOpen.get(field) ? " open" : ""}><summary>Sources (${links.length})</summary><ul class="lookup-list">${rows}</ul>${extra}</details>`;
        box.hidden = false;
    });
}



const pubchemAnswers = new Map();
async function pubchemPage(name) {
    const key = name.trim().toLowerCase();
    if (pubchemAnswers.has(key)) return pubchemAnswers.get(key);
    let cid = 0;
    try {
        const answer = await fetch(pubchemLookupUrl(name), { signal: AbortSignal.timeout(5000) });
        cid = answer.ok ? firstCompoundId(await answer.text()) : 0;
        if (answer.ok || answer.status === 404) pubchemAnswers.set(key, cid);
    } catch (error) { cid = 0; }
    return cid;
}

function copyInciName(name) {
    if (name && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(name).catch(() => {});
}




const SOURCE_CLICK_GAP_MS = 2000;
const lastSourceClick = new Map();
function tooSoon(key, node) {
    const now = Date.now();
    if (now - (lastSourceClick.get(key) || 0) < SOURCE_CLICK_GAP_MS) return true;
    lastSourceClick.set(key, now);
    if (node) {
        node.classList.add("is-wait");
        node.setAttribute("aria-busy", "true");
        window.setTimeout(() => { node.classList.remove("is-wait"); node.removeAttribute("aria-busy"); }, SOURCE_CLICK_GAP_MS);
    }
    return false;
}

async function onFieldSourceClick(event) {
    const name = el("ingredientNameInput").value.trim();
    const link = event.target.closest("a.source-link[data-source]");
    if (link) {
        const source = SOURCES[link.dataset.source];
        if (!source) return;
        if (tooSoon("open:" + link.dataset.source, link)) { event.preventDefault(); return; }
        if (source.kind === "page") {
            event.preventDefault();
            const tab = window.open("about:blank", "_blank");
            if (tab) tab.opener = null;
            const cid = await pubchemPage(name);
            if (cid) { if (tab) tab.location.href = pubchemPageUrl(cid); else notify("PubChem opened in a new tab was blocked. Allow pop-ups for this site.", "error"); return; }
            copyInciName(name);
            if (tab) tab.location.href = source.landing;
            notify("PubChem has no page for this exact name. Its home page opened; the INCI name is copied. Paste it in the site's search box.", "ok");
        } else if (source.copyName) {
            copyInciName(name);
            notify("INCI name copied. Paste it in the site's search box.", "ok");
        }
        return;
    }
    const add = event.target.closest("button[data-add-ref]");
    if (!add || add.disabled) return;
    const source = SOURCES[add.dataset.addRef];
    if (!source || source.kind !== "page") return;
    if (tooSoon("ref:" + add.dataset.addRef, null)) return;
    add.disabled = true;
    try {
        const cid = await pubchemPage(name);
        if (!cid) { notify("PubChem has no page for this exact name, so nothing was added. Find it on the site and paste its address.", "error"); return; }
        const box = el("ingredientSourcesInput");
        const done = addReference(box.value, source.label, pubchemPageUrl(cid), box.maxLength > 0 ? box.maxLength : 900);
        if (done.added) { box.value = done.text; box.dispatchEvent(new Event("input", { bubbles: true })); notify(`${source.label} page added to Reference links.`, "ok"); }
        else notify(done.reason === "exists" ? `${source.label} is already in Reference links.` : done.reason === "full" ? "Reference links is full. Remove a line first." : "That page cannot be added.", done.reason === "exists" ? "ok" : "error");
    } finally { add.disabled = false; }
}


function onSourcesToggle(event) {
    const box = event.target.closest && event.target.closest("details.sources-box");
    if (!box || event.target !== box) return;
    sourcesOpen.set(box.dataset.sourcesField, box.open);
    rememberSources();
}


function labelReferenceLinks() {
    const box = el("ingredientSourcesInput");
    const labelled = labelBareUrls(box.value);
    if (labelled !== box.value) box.value = labelled.slice(0, box.maxLength > 0 ? box.maxLength : 900);
}


function wirePasteTidy() {
    const kinds = { ingredientNameInput: "name", ingredientPurposeInput: "purpose", ingredientDescInput: "description", ingredientChemInput: "chemical", ingredientAliasesInput: "aliases" };
    Object.entries(kinds).forEach(([id, kind]) => {
        const box = el(id);
        box.addEventListener("paste", (event) => {
            const raw = event.clipboardData ? event.clipboardData.getData("text") : "";
            if (!raw) return;
            event.preventDefault();
            const done = insertPaste(kind, box.value, box.selectionStart, box.selectionEnd, raw, box.maxLength > 0 ? box.maxLength : 0);
            box.value = done.value;
            box.setSelectionRange(done.caret, done.caret);
            box._pasting = true;
            box.dispatchEvent(new Event("input", { bubbles: true }));
            box._pasting = false;
            showPasteNote(box, done.note);
        });
        box.addEventListener("input", () => { if (!box._pasting) showPasteNote(box, ""); });
    });
}
function showPasteNote(box, text) {
    const field = box.closest(".field");
    let note = field.querySelector(".paste-note");
    if (!text) { if (note) note.remove(); return; }
    if (!note) { note = document.createElement("span"); note.className = "field-hint warn paste-note"; note.setAttribute("role", "status"); field.insertBefore(note, field.querySelector(".field-sources")); }
    note.textContent = text;
}


// 2 Dec 2026 (owner): the "Search and import" panel was removed. Looking an ingredient up now happens in the Add Ingredient
// window (Search INCI database / Import from URL / manual), where every value is reviewed before Save.


const IMPORT_MAX_ROWS = 60;





function importIngredientFile(file) {
    startImport({
        dropbox: el("ingredientDropBox"), choose: el("ingredientDropBox"), status: el("ingredientImportStatus"), file,
        read: (f, say) => readAdminDocument(f, say),
        extract: extractIngredients,
        review: INGREDIENT_REVIEW,
        save: (draft, say) => saveIngredientDraft(draft, say)
    });
}

const INGREDIENT_REVIEW = {
    title: "Check before saving",
    lists: [{
        key: "ingredients", label: "Ingredients", nounOne: "ingredient", noun: "ingredients",
        titleOf: (r) => r.name,
        noteOf: (r) => {
            const mine = [r.name, r.techName, ...(Array.isArray(r.aliases) ? r.aliases : [])].map(sameKey).filter((k) => k.length > 0);
            const other = everyIngredient.find((item) => keysOf(item).some((k) => mine.includes(k)));
            return other ? (other.binned ? "In the Recycle bin: will be skipped" : "Already listed: will be skipped") : "";
        },
        fields: [
            { key: "name", label: "Name" }, { key: "techName", label: "INCI name" },
            { key: "riskLevel", label: "Risk level", kind: "select", options: [["", "Let the app decide"], ["safe", "Safe"], ["caution", "Caution"], ["harmful", "Harmful"]] },
            { key: "description", label: "User-friendly definition", kind: "area", wide: true },
            { key: "aliases", label: "Also known as (one per line)", kind: "lines" },
            { key: "cautionNote", label: "Caution note (It ...)" }, { key: "commonUses", label: "Commonly used in" },
            { key: "chemicalDescription", label: "What the chemical is", kind: "area", wide: true }
        ]
    }]
};


async function extractIngredients(documentText, say, signal) {

    const keyed = parseImportText(documentText);
    if (keyed.kind === "inventory") return { refused: "This file lists only brands or products. " + inventoryNotHere(keyed.draft.products.length + keyed.draft.brands.length) };
    if (keyed.kind === "mixed") return { refused: `This file mixes ${many(keyed.counts.ingredients, "ingredient record", "ingredient records")} with brands or products, so nothing was imported. ` + inventoryNotHere(keyed.counts.inventory) };
    if (keyed.kind === "ingredients") { say("Reading the file's own fields. No AI is used."); return { draft: keyed.draft, notes: keyed.notes.slice(0, 6), model: "" }; }
    return { refused: "This file is not in the GlowUp import format, so nothing was imported. Use the import template." };
}


async function saveIngredientDraft(draft, say) {
    const records = Array.isArray(draft.ingredients) ? draft.ingredients : [];
    const result = { saved: 0, skippedDuplicates: 0, skippedInvalid: 0, unmatched: [] };
    const groups = Math.max(1, Math.ceil(records.length / IMPORT_MAX_ROWS));
    for (let g = 0; g < groups; g++) {
        if (groups > 1) say(`Saving group ${g + 1} of ${groups}...`);
        const part = await saveImportedIngredients(records.slice(g * IMPORT_MAX_ROWS, (g + 1) * IMPORT_MAX_ROWS));
        result.saved += part.saved; result.skippedDuplicates += part.skippedDuplicates; result.skippedInvalid += part.skippedInvalid;
        part.unmatched.forEach((name) => { if (!result.unmatched.includes(name)) result.unmatched.push(name); });

        if (part.saved && g < groups - 1) await loadIngredients();
    }
    if (result.saved === 0) {
        const nothing = `Nothing new was saved: ${result.skippedDuplicates} already in the list or the Recycle bin, ${result.skippedInvalid} incomplete.`;
        notify(nothing, "warn");
        return nothing;
    }
    const skipped = result.skippedDuplicates + result.skippedInvalid;
    const summary = `Saved ${many(result.saved, "ingredient", "ingredients")} as Pending for review` + (skipped ? `; skipped ${skipped} already listed or incomplete.` : ".")
        + (result.unmatched.length ? ` Not in your lists, so left out: ${result.unmatched.slice(0, 6).join(", ")}${result.unmatched.length > 6 ? " ..." : ""} (add them with Manage lists, then edit the ingredient).` : "");
    notify(summary, "ok");
    await loadIngredients();
    return summary;
}


async function saveImportedIngredients(records) {
    const batch = writeBatch(db);
    const planned = new Set();
    const unmatched = new Set();
    let saved = 0, skippedDuplicates = 0, skippedInvalid = 0;
    records.slice(0, IMPORT_MAX_ROWS).forEach((record) => {
        const name = String(record.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
        if (name.length < 2) { skippedInvalid++; return; }

        const aliases = aliasesWithInci(name, String(record.techName || "").slice(0, 120), (Array.isArray(record.aliases) ? record.aliases : []).map((a) => String(a).replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean).slice(0, 6));
        const mine = [name, ...aliases].map(sameKey).filter((k) => k.length > 0);
        if (mine.some((k) => planned.has(k)) || everyIngredient.some((other) => keysOf(other).some((k) => mine.includes(k)))) { skippedDuplicates++; return; }
        mine.forEach((k) => planned.add(k));
        const risk = ["safe", "caution", "harmful"].includes(record.riskLevel) ? record.riskLevel : "";
        const highlightIds = listIds("highlights", record.highlights, unmatched);
        const avoidConditions = listIds("conditions", record.avoidConditions, unmatched);
        const skinTypes = (list) => (Array.isArray(list) ? list : []).filter((type) => SKIN_TYPES.some((option) => option.value === type));
        const avoidTypes = skinTypes(record.avoidSkinTypes);
        const sources = (Array.isArray(record.sources) ? record.sources : []).map((url) => String(url)).filter((url) => /^https:\/\//i.test(url))
            .map((url) => { try { return new URL(url).hostname.replace(/^www\./, "") + " | " + url; } catch (error) { return ""; } }).filter(Boolean).slice(0, 10);
        batch.set(doc(collection(db, "ingredients")), {
            name, aliases, classificationId: "", purpose: "",
            description: String(record.description || "").replace(/\s+/g, " ").trim().slice(0, 300),
            chemicalDescription: String(record.chemicalDescription || "").replace(/\s+/g, " ").trim().slice(0, 400),
            riskLevel: risk,
            cautionNote: String(record.cautionNote || "").replace(/\s+/g, " ").trim().slice(0, 120).replace(/^it\s+/i, "").replace(/\.$/, ""),
            commonUses: String(record.commonUses || "").replace(/\s+/g, " ").trim().slice(0, 120),
            minAge: Number.isInteger(record.minAge) && record.minAge > 0 && record.minAge < 100 ? record.minAge : 0,
            keyActive: highlightIds.includes("keyActive"), umbrella: highlightIds.includes("umbrella"),
            highlights: highlightIds.filter((id) => !BUILT_IN_HIGHLIGHTS.includes(id)),
            allergenTags: listIds("allergens", record.allergens, unmatched),
            avoidForSkinTypes: avoidTypes, goodForSkinTypes: skinTypes(record.goodSkinTypes).filter((type) => !avoidTypes.includes(type)),
            avoidForConditions: avoidConditions, goodForConditions: listIds("conditions", record.goodConditions, unmatched).filter((id) => !avoidConditions.includes(id)),
            sources,
            folder: "",

            source: "ai", reviewed: false, via: "document-import", addedBy: reviewer(),
            createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        });
        saved++;
    });
    if (saved === 0) return { saved, skippedDuplicates, skippedInvalid, unmatched: Array.from(unmatched) };
    await batch.commit();
    return { saved, skippedDuplicates, skippedInvalid, unmatched: Array.from(unmatched) };
}






function listIds(kind, names, unmatched) {
    const items = (listsNow()[kind] || []).filter((item) => !item.retired);
    const ids = [];
    (Array.isArray(names) ? names : []).forEach((raw) => {
        const key = normalizeName(raw);
        if (!key) return;
        const item = items.find((it) => normalizeName(it.label) === key || normalizeName(it.id) === key
            || (it.keywords || []).some((word) => { const w = normalizeName(word); return w && (" " + key + " ").includes(" " + w + " "); }));
        if (item) { if (!ids.includes(item.id)) ids.push(item.id); } else unmatched.add(String(raw).trim());
    });
    return ids;
}

async function approveSelectedIngredients(keys) {
    const waiting = keys.map((id) => everyIngredient.find((item) => item.id === id && !item.binned && needsReview(item))).filter((item) => item);

    const selected = waiting.filter((item) => !(item.riskLevel === "harmful" && evidenceProblem("harmful", item.sources)));
    if (selected.length < waiting.length) notify(`${many(waiting.length - selected.length, "harmful entry was", "harmful entries were")} left out: no regulator's page backs the rating. Use Edit on each.`, "warn");
    if (!selected.length) {
        notify("No selected ingredients are AI entries waiting for review.", "info");
        return;
    }
    if (!(await askConfirm({
        title: `Approve ${many(selected.length, "selected ingredient", "selected ingredients")}?`,
        message: "This marks only existing AI-found entries as reviewed. It does not change descriptions or risk ratings.",
        items: selected.map(titleOf),
        confirmLabel: "Approve All"
    }))) return;
    try {
        await saveOrReload(selected.map((item) => ({
            ref: refOf(item),
            data: { reviewed: true, reviewedBy: reviewer(), reviewedAt: serverTimestamp(), updatedAt: serverTimestamp() }
        })));
        notify(`${many(selected.length, "ingredient was", "ingredients were")} approved.`, "ok");
    } catch (error) {
        notify("The selected ingredients were not approved. " + describeError(error), "error");
    }
}




async function saveOrReload(ops) {
    try {
        for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
            const batch = writeBatch(db);
            ops.slice(i, i + BATCH_LIMIT).forEach((op) => { if (op.data) batch.update(op.ref, op.data); else batch.delete(op.ref); });
            await batch.commit();
        }
    } catch (error) {
        console.error("Saving failed: ", error);
        await loadIngredients();
        throw new Error(describeError(error));
    }
}
const pick = (keys) => Array.from(new Set(keys)).map((key) => everyIngredient.find((item) => item.id === key)).filter((item) => item);
const named = (items) => (items.length === 1 ? `"${titleOf(items[0])}"` : many(items.length, "ingredient", "ingredients"));
const refOf = (item) => doc(db, "ingredients", item.id);

async function moveToFolder(keys, folder) {
    const list = pick(keys).filter((item) => !item.binned && sameKey(item.folder) !== sameKey(folder));
    if (list.length === 0) throw friendly(folder ? `Already in "${folder}".` : "Not in a folder.");
    const before = list.map((item) => ({ item, folder: item.folder }));
    const write = (changes) => saveOrReload(changes.map((c) => ({ ref: refOf(c.item), data: { folder: c.folder, updatedAt: serverTimestamp() } })));
    list.forEach((item) => { item.folder = folder; });
    afterChange();
    await write(list.map((item) => ({ item, folder })));
    return { text: named(list), undo: async () => { before.forEach((c) => { c.item.folder = c.folder; }); afterChange(); await write(before); } };
}

async function refolder(from, to) {
    const list = everyIngredient.filter((item) => sameKey(item.folder) === sameKey(from));
    list.forEach((item) => { item.folder = to; });
    afterChange();
    await saveOrReload(list.map((item) => ({ ref: refOf(item), data: { folder: to, updatedAt: serverTimestamp() } })));
}

async function moveToBin(keys) {
    const list = pick(keys).filter((item) => !item.binned);
    if (list.length === 0) throw friendly("Nothing to remove.");
    list.forEach((item) => { item.binned = true; item.binnedAt = Date.now(); });
    if (list.some((item) => item.id === openId)) openId = "";
    afterChange();
    await saveOrReload(list.map((item) => ({ ref: refOf(item), data: { binned: true, binnedAt: serverTimestamp(), updatedAt: serverTimestamp() } })));
    return { text: named(list), undo: () => restoreFromBin(keys) };
}

async function restoreFromBin(keys, folder) {
    const list = pick(keys).filter((item) => item.binned);
    if (list.length === 0) throw friendly("Nothing to restore.");
    list.forEach((item) => { item.binned = false; item.binnedAt = 0; item.binnedReason = ""; if (folder) item.folder = folder; });
    afterChange();
    await saveOrReload(list.map((item) => ({ ref: refOf(item), data: Object.assign({ binned: false, binnedReason: "", updatedAt: serverTimestamp() }, folder ? { folder } : null) })));
    return { text: named(list) };
}


async function purgeFromBin(keys) {
    const list = pick(keys).filter((item) => item.binned);
    if (list.length === 0) return false;
    const used = productUseKnown ? list.filter((item) => usedInProducts(item) > 0).length : 0;
    if (!(await askConfirm({
        title: `Delete forever: ${many(list.length, "ingredient", "ingredients")}?`,
        message: (used > 0 ? `${many(used, "of them is", "of them are")} listed by products in the inventory. ` : "") + "The app falls back to its built-in knowledge for them (or treats them as unknown). This cannot be undone.",
        items: list.map(titleOf), confirmLabel: "Delete forever", danger: true
    }))) return false;
    try {
        for (let i = 0; i < list.length; i += BATCH_LIMIT) {
            const batch = writeBatch(db);
            list.slice(i, i + BATCH_LIMIT).forEach((item) => batch.delete(refOf(item)));
            await batch.commit();
        }
        notify(`${many(list.length, "ingredient", "ingredients")} deleted for good.`, "ok");
    } catch (error) {
        console.error("Error deleting ingredients: ", error);
        notify("Not everything was deleted. " + describeError(error), "error");
    }
    await loadIngredients();
    return true;
}








async function applyChanges(changes) {
    const ops = [];
    changes.forEach((change) => {
        const item = everyIngredient.find((x) => x.id === change.docId);
        if (!item || change.collection !== "ingredients") return;
        if (change.action === "bin") { if (!item.binned) ops.push({ ref: refOf(item), data: { binned: true, binnedAt: serverTimestamp(), binnedReason: String(change.reason || "").slice(0, 200), updatedAt: serverTimestamp() } }); }
        else if (change.action === "update" && change.fields) ops.push({ ref: refOf(item), data: Object.assign({}, change.fields, { updatedAt: serverTimestamp() }) });
    });
    if (ops.length === 0) return 0;
    await saveOrReload(ops);
    await loadIngredients();
    return ops.length;
}




let scanning = false;

let differentIds = new Set();
async function openCleanUp() {
    if (scanning) { notify("A scan is running already.", "info"); return; }
    scanning = true;
    const scan = showScan("Clean up the ingredients", `Scanning ${lookalikeCount(everyIngredient)} ingredients: {done} / {total} checked`);
    scan.update(0, lookalikeCount(everyIngredient));
    let groups = null;
    try { groups = await ingredientLookalikesAsync(everyIngredient, 0.93, { onProgress: scan.update, cancelled: scan.cancelled }); }
    catch (error) { console.error("Clean up: the scan failed:", error); scan.close(); scanning = false; notify("The scan did not finish. Please try again.", "error"); return; }
    scan.close();
    scanning = false;
    if (groups === null) return;
    showCleanUp(groups);
}
function showCleanUp(lookalikes) {
    openPlanDialog({
        title: "Clean up the ingredients",
        intro: "Entries that are not ingredients (notes, two names joined into one, label text), and entries that explain an ingredient that has an entry already. Open the step to see every entry, take the tick off what should stay, and apply it. Nothing is deleted: what is removed goes to the Recycle bin.",
        makePlan: () => cleanupPlan([], [], everyIngredient, { only: ["joinedNames", "friendlyNames", "ingredients", "markdown", "definitions", "safetyClaims"], classifications: classifications() }),
        apply: (changes) => applyChanges(changes),
        notes: () => [{
            title: "Ingredient names that are nearly the same", text: "Chemical names can differ by one letter and still be different ingredients (methylparaben, ethylparaben), so these are only listed.",
            items: lookalikes.map((group) => group.items.map(titleOf).join("  /  ")),
            action: { label: "Open Find duplicates", run: openDuplicates }
        }]
    });
}

function openDuplicates() {
    if (scanning) { notify("A scan is running already.", "info"); return; }
    const origin = (item) => originLabel(item.source) || "Origin not recorded";
    openDuplicatesDialog({
        title: "Find duplicate ingredients",
        intro: "Entries that explain the same ingredient, or have nearly the same name. Most often the app's AI lookup made a new entry although one was there already. Choose which entry to keep; merging gives it the other names, so every product list is still explained. Chemical names can differ by one letter and be different ingredients: look before you merge.",
        threshold: 0.93,
        sections: [{
            id: "ingredients", label: "Ingredients",

            find: async (threshold, progress) => {
                scanning = true;
                try {
                    const possible = await ingredientLookalikesAsync(everyIngredient, threshold, progress);
                    return possible === null ? null : { sure: ingredientDuplicates(everyIngredient), possible };
                } finally { scanning = false; }
            },
            describe: (item) => ({
                title: titleOf(item),
                badges: (item.riskLevel ? [{ text: RISK_NAMES[item.riskLevel], tone: item.riskLevel === "safe" ? "good" : item.riskLevel === "caution" ? "warn" : "bad" }] : [])
                    .concat(item.source === "ai" ? [{ text: needsReview(item) ? "found by the AI, not reviewed" : "found by the AI", tone: "review" }] : []),
                lines: [item.techName && item.techName !== item.name ? `On labels: ${item.techName}` : "", item.aliases.length > 0 ? `Also: ${item.aliases.slice(0, 6).join(", ")}` : "",
                    [origin(item), productUseKnown ? `in ${many(usedInProducts(item), "listed product", "listed products")}` : "", item.addedAt ? "added " + timeAgo(new Date(item.addedAt * 1000)) : ""].filter((t) => t).join(" · ")]
            }),
            explainMerge: (keep, others) => {
                const merged = mergeIngredients(keep, others), lines = [`"${titleOf(keep)}" is kept, with its own wording and risk level.`];
                if (merged.keepChanges.aliases) lines.push(`It also answers to: ${merged.keepChanges.aliases.join(", ")}.`);
                else lines.push("It knows all the names of the others already.");
                others.forEach((item) => lines.push(`"${titleOf(item)}" goes to the Recycle bin. What it said is not copied over.`));
                return lines;
            },
            merge: (keep, others) => {
                const merged = mergeIngredients(keep, others);
                return applyChanges((Object.keys(merged.keepChanges).length > 0 ? [{ collection: "ingredients", docId: keep.id, action: "update", fields: merged.keepChanges }] : [])
                    .concat(merged.bin.map((gone) => ({ collection: "ingredients", docId: gone.item.id, action: "bin", reason: gone.reason }))));
            },
            remove: (others, keep) => applyChanges(others.map((item) => ({ collection: "ingredients", docId: item.id, action: "bin", reason: `Removed as a copy of "${titleOf(keep)}".` }))),

            whyNotRemove: (item) => (productUseKnown && usedInProducts(item) > 0 ? `${many(usedInProducts(item), "listed product uses", "listed products use")} "${titleOf(item)}".` : "")
        }]
    });
}




function openIngredientForm(item) {
    const form = el("addIngredientForm");
    form.reset();
    setFormError(form, "");
    form.querySelectorAll(".paste-note").forEach((note) => note.remove());
    editingIngredientId = item ? item.id : null;
    forgetSkinFit(false);
    differentIds = new Set(item ? item.differentFrom : []);
    assisted = null;
    fieldFound = {};
    definitionBasis = null;
    el("modalTitle").textContent = item ? "Edit Ingredient" : "Add Ingredient";
    clearFind();

    const note = el("ingredientReviewNote");
    if (item && needsReview(item)) {
        const proof = proofLines(item);
        note.innerHTML = (item.via === "search-import" ? "Search and import filled this entry from PubChem and GlowUp's rules" : "The app's AI lookup wrote this entry") + " and nobody has checked it yet. Compare every box with the sources, correct what is wrong, then save: <b>saving marks it as reviewed</b>, and the app then trusts it like an entry typed here."
            + (proof.length > 0 ? "<br>" + proof.join("<br>") : "");
        note.style.display = "";
    } else {
        note.textContent = "";
        note.style.display = "none";
    }

    el("ingredientNameInput").value = item ? item.name : "";
    el("ingredientQuickStatus").textContent = "";
    lastAutoName = item ? sameKey(item.name) : "";
    paintFieldSources();
    showNameClash();
    fillClassInput(item ? item.classificationId : "");
    el("ingredientPurposeInput").value = item ? item.purpose : "";
    paintPurposeCount();
    el("ingredientDescInput").value = item ? item.description : "";
    el("ingredientAliasesInput").value = item ? item.aliases.join(", ") : "";
    showNameClash();
    el("ingredientChemInput").value = item ? item.chemicalDescription : "";
    el("ingredientSourcesInput").value = item ? item.sources.join("\n") : "";
    el("ingredientRiskInput").value = item ? item.riskLevel : "";
    el("ingredientMinAgeInput").value = item && item.minAge > 0 ? item.minAge : "";
    el("ingredientCautionInput").value = item ? item.cautionNote : "";
    el("ingredientUsesInput").value = item ? item.commonUses : "";
    renderPickers(item);
    el("ingredientKeyActiveInput").checked = item ? item.keyActive : false;
    el("ingredientUmbrellaInput").checked = item ? item.umbrella : false;
    writeChecks(el("allergenTagsChecks"), item ? item.allergenTags : []);
    writeChecks(el("highlightTagsChecks"), item ? item.highlights : []);
    writeFit(el("skinTypesFit"), item ? item.avoidForSkinTypes : [], item ? item.goodForSkinTypes : []);
    writeFit(el("conditionsFit"), item ? item.avoidForConditions : [], item ? item.goodForConditions : []);
    modal.open();
    paintLimited();
    if (sourceUi) sourceUi.fill(item);
    windowKit.reset();
    resetAutoFilled();
    paintQuickBtn();
    // 28 Nov 2026 (owner): an entry with empty boxes fills them by itself (the same look-up as "Fill from the name": empty boxes
    // only, PubChem + GlowUp's rules, nothing saved). The admin reads the boxes and saves.
    if (item && item.name && (!item.classificationId || !item.purpose || !item.description || !item.aliases.length || !item.chemicalDescription)) autoFillIngredient();
}

function autoFillIngredient() {
    el("ingredientQuickStatus").textContent = "Filling the empty boxes by itself from PubChem, the EU CosIng index and GlowUp's rules...";
    quickFillIngredient();
}

// Phase 4: a NEW ingredient fills itself when the admin leaves the name box (no button to find). Once per name.
let lastAutoName = "";
function autoFillOnName() {
    const name = el("ingredientNameInput").value.replace(/\s+/g, " ").trim();
    if (editingIngredientId || name.length < 3 || sameKey(name) === lastAutoName) return;
    lastAutoName = sameKey(name);
    autoFillIngredient();
}

async function saveIngredient(event) {
    event.preventDefault();
    const form = el("addIngredientForm");
    const saveButton = el("saveIngredientBtn");
    if (saveButton.disabled) return;
    if (TEST_MODE) { setFormError(form, "This is the test copy of the site: saving is switched off here, so no live ingredient gets a test classification."); return; }

    const clean = (id) => el(id).value.replace(/\s+/g, " ").trim();
    const name = clean("ingredientNameInput");
    const classificationId = el("ingredientClassInput").value;
    const purpose = clean("ingredientPurposeInput");
    const description = el("ingredientDescInput").value.trim();
    const aliases = toList(el("ingredientAliasesInput").value).filter((a) => sameKey(a) !== sameKey(name));
    const minAgeText = el("ingredientMinAgeInput").value.trim();
    const minAge = toWholeNumber(minAgeText);

    const types = readFit(el("skinTypesFit")), conditions = readFit(el("conditionsFit"));
    const avoidTypes = types.avoid, goodTypes = types.good, avoidConditions = conditions.avoid, goodConditions = conditions.good;

    if (!name) { setFormError(form, "Type the INCI name."); el("ingredientNameInput").focus(); return; }


    if (/\s\/\s/.test(name)) {
        const parts = name.split(/\s+\/\s+/).map((p) => p.trim()).filter(Boolean);
        el("ingredientNameInput").value = parts[0];
        const others = toList(el("ingredientAliasesInput").value);
        parts.slice(1).forEach((p) => { if (!others.some((o) => sameKey(o) === sameKey(p))) others.push(p); });
        el("ingredientAliasesInput").value = others.join(", ");
        setFormError(form, `The name box holds only the INCI name. "${name}" was split: "${parts[0]}" is the INCI name, and ${parts.slice(1).map((p) => `"${p}"`).join(", ")} moved to Also known as. Check it, then save again.`);
        el("ingredientNameInput").focus();
        return;
    }


    const existing = editingIngredientId ? everyIngredient.find((i) => i.id === editingIngredientId) : null;
    if ((!classificationId || classificationId === ADD_CLASS) && (!existing || CLASSIFICATION_REQUIRED_ON_EXISTING || !lacksClass(existing))) { setFormError(form, "Choose the ingredient classification."); el("ingredientClassInput").focus(); return; }
    if (!purpose && (!existing || PURPOSE_REQUIRED_ON_EXISTING || existing.purpose)) { setFormError(form, "Write one line on what this ingredient does in a product."); el("ingredientPurposeInput").focus(); return; }
    if (!description) { setFormError(form, "Write a short user-friendly definition."); el("ingredientDescInput").focus(); return; }

    const sourceLines = el("ingredientSourcesInput").value.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    const badLine = sourceLines.find((line) => { try { return new URL((line.split("|").pop() || "").trim()).protocol !== "https:"; } catch (error) { return true; } });
    if (badLine) { setFormError(form, "Each reference link must contain a web address that starts with https://  (" + badLine.slice(0, 50) + ")"); el("ingredientSourcesInput").focus(); return; }
    const badSource = sourceUi ? sourceUi.firstError() : null;
    if (badSource) { setFormError(form, badSource.message); badSource.input.focus(); return; }
    if (minAgeText !== "" && (!/^\d+$/.test(minAgeText) || minAge > 99)) { setFormError(form, "Minimum age must be a whole number from 0 to 99."); el("ingredientMinAgeInput").focus(); return; }


    const myKeys = new Set([name, ...aliases].map(sameKey));


    const clash = everyIngredient.find((other) => other.id !== editingIngredientId && !differentIds.has(other.id)
        && (other.binned ? keysOf(other).some((k) => myKeys.has(k)) : sameKey(other.name) === sameKey(name)));
    if (clash) { setFormError(form, clash.binned ? `"${titleOf(clash)}" uses one of these names and is in the Recycle bin. Restore it from there instead.` : `"${titleOf(clash)}" already uses one of these names. Edit that entry instead.`); return; }
    const unsure = nameClashes(name, aliases);
    if (unsure.length > 0) { showNameClash(); setFormError(form, `"${titleOf(unsure[0])}" already uses one of these names. Open it, or tell the system this is a different ingredient (the button under the name box).`); el("ingredientNameInput").focus(); return; }
    setFormError(form, "");

    const data = {
        name, description, aliases, classificationId: classificationId === ADD_CLASS ? "" : classificationId, purpose,
        riskLevel: el("ingredientRiskInput").value,
        cautionNote: clean("ingredientCautionInput").replace(/^it\s+/i, "").replace(/\.$/, ""),
        commonUses: clean("ingredientUsesInput"),
        minAge,
        keyActive: el("ingredientKeyActiveInput").checked,
        highlights: readChecks(el("highlightTagsChecks")),
        chemicalDescription: el("ingredientChemInput").value.replace(/\s+/g, " ").trim().slice(0, 600),
        sources: sourceLines.slice(0, 10),
        umbrella: el("ingredientUmbrellaInput").checked,
        differentFrom: Array.from(differentIds).slice(0, 50),
        allergenTags: readChecks(el("allergenTagsChecks")),
        avoidForSkinTypes: avoidTypes,
        goodForSkinTypes: goodTypes,
        avoidForConditions: avoidConditions,
        goodForConditions: goodConditions,
        fitAuto: false,
        updatedAt: serverTimestamp()
    };
    // an admin who gives it a classification has verified it
    if (data.classificationId) Object.assign(data, { needsVerification: false, verificationNote: "" });

    const before = ingredients.find((i) => i.id === editingIngredientId);
    if (sourceUi) {
        const links = sourceUi.values();
        for (const f of SOURCE_LINK_FIELDS) {
            if (!(f.data in links)) continue;
            const had = before && before.sourceLinks && before.sourceLinks[f.key];
            if (links[f.data] || had) data[f.data] = links[f.data];
        }
    }
    const nowReviewed = !!before && before.source !== "" && before.source !== "admin" && !before.reviewed;
    if (nowReviewed) { data.reviewed = true; data.reviewedBy = reviewer(); data.reviewedAt = serverTimestamp(); }

    if (assisted && !editingIngredientId)
        Object.assign(data, { source: "aiassist", reviewed: true, reviewedBy: reviewer(), reviewedAt: serverTimestamp(), webSearched: assisted.sources.length > 0, model: assisted.model,
            sources: Array.from(new Set(assisted.sources.map((p) => `${p.title || p.site || "web page"} | ${p.url}`).concat(sourceLines))).slice(0, 10) });



    const unbacked = data.riskLevel === "harmful" && !(before && before.riskLevel === "harmful") ? evidenceProblem("harmful", data.sources) : "";
    if (unbacked) { setFormError(form, unbacked); el("ingredientSourcesInput").focus(); return; }

    setBusy(saveButton, true, "Saving...");
    try {
        if (editingIngredientId) {
            await updateDoc(doc(db, "ingredients", editingIngredientId), { ...data, techName: deleteField() });
            notify(nowReviewed ? "Ingredient saved and marked as reviewed." : "Ingredient saved.", "ok");
        } else {
            const folder = org.view.kind === "folder" ? org.view.name : "";
            await addDoc(collection(db, "ingredients"), { ...data, folder, addedBy: reviewer(), createdAt: serverTimestamp() });
            notify(folder ? `Ingredient added to "${folder}".` : "Ingredient added.", "ok");
        }
        modal.close();
        await loadIngredients();
    } catch (error) {
        console.error("Error saving ingredient: ", error);
        setFormError(form, "The ingredient was not saved. " + describeError(error));
    } finally {
        setBusy(saveButton, false);
    }
}




function onListClick(event) {
    const button = event.target.closest("button");
    if (!button) {

        if (event.target.closest("a, .detail-box")) return;
        const card = event.target.closest(".ingredient-card");
        if (card) toggleDetails(card.dataset.id);
        return;
    }
    const act = button.dataset.act, id = button.dataset.id || "";
    if (act === "write") {
        openIngredientForm(null);
        el("ingredientNameInput").value = button.dataset.name || "";
        el("ingredientDescInput").focus();
        return;
    }
    const item = everyIngredient.find((i) => i.id === id);
    if (!item) return;
    if (act === "edit") openIngredientForm(item);
    else if (act === "approve") approveIngredient(item, button);
    else if (act === "folder") org.chooseFolder(button, [item.id]);
    else if (act === "bin") org.toBin([item.id]);
    else if (act === "restore") org.restore([item.id]);
    else if (act === "purge") org.purge([item.id]);
}


async function approveIngredient(item, button) {
    if (button.disabled) return;
    const unbacked = item.riskLevel === "harmful" ? evidenceProblem("harmful", item.sources) : "";
    if (unbacked) { notify(`"${titleOf(item)}" was not approved. ${unbacked} Use Edit to add the page or to change the rating.`, "error"); return; }
    button.disabled = true;
    try {
        await updateDoc(doc(db, "ingredients", item.id), { reviewed: true, reviewedBy: reviewer(), reviewedAt: serverTimestamp() });
        notify(`"${titleOf(item)}" approved. The app now trusts this entry.`, "ok");
        await loadIngredients();
    } catch (error) {
        console.error("Error approving ingredient: ", error);
        notify("The ingredient was not approved. " + describeError(error), "error");
        button.disabled = false;
    }
}


async function clearBrokenUses() {
    const list = everyIngredient.filter((item) => item.usesBroken);
    if (list.length === 0) return;
    if (!(await askConfirm({
        title: `Clear the unreadable "Used in" text on ${many(list.length, "ingredient", "ingredients")}?`,
        message: "An older build of the app wrote text there that is not a description. Only that one box is emptied; everything else stays.",
        items: list.map(titleOf), confirmLabel: "Clear it"
    }))) return;
    try {
        await saveOrReload(list.map((item) => ({ ref: refOf(item), data: { commonUses: "", updatedAt: serverTimestamp() } })));
        notify(`Cleared on ${many(list.length, "ingredient", "ingredients")}.`, "ok");
        quick = "";
        await loadIngredients();
    } catch (error) { console.warn("Clear:", error); notify("Not cleared. " + describeError(error), "error"); }
}




function registerHelpers() {
    const ready = () => everyIngredient.length > 0;
    const showLabel = (on) => (on ? "Show all" : "Show");
    const reviewing = () => el("ingredientSourceFilter").value === "review";
    const setQuick = (name) => { quick = quick === name ? "" : name; el("ingredientSearchInput").value = ""; el("ingredientSourceFilter").value = ""; el("ingredientRiskFilter").value = ""; if (org.view.kind !== "all") org.show({ kind: "all" }); else fromFirstPage(); };

    registerAssist("counts", () => {
        if (!ready()) return [];
        const review = ingredients.filter(needsReview).length;
        if (review > 0) return [{ tone: "info", text: `Next: ${many(review, "ingredient the app's AI found waits", "ingredients the app's AI found wait")} for your review. Until then the app uses the warnings but never counts ${review === 1 ? "it" : "them"} as proof of safety.`, label: reviewing() ? "Show all" : "Show them", run: () => narrow(reviewing() ? "" : "review", "") }];
        return [{ tone: "ok", text: "Every ingredient has been checked by an admin." }];
    }, { notes: "notesList" });

    registerAssist("tools", () => {
        if (!ready()) return [];
        const parts = [];
        const typed = el("ingredientSearchInput").value.trim(), source = FILTERS.find((f) => f.value === el("ingredientSourceFilter").value), risk = el("ingredientRiskFilter").value, now = org.view;
        if (typed) parts.push(`search "${typed}"`);
        if (source && source.value) parts.push(source.label.toLowerCase());
        const classChoice = el("ingredientClassFilter");
        if (classChoice.value) parts.push(classChoice.value === NO_CLASS ? "needs classification" : classChoice.value === VERIFY ? "needs verification" : classificationName(classChoice.value));
        if (risk) parts.push(RISK_NAMES[risk].toLowerCase());
        if (now.kind === "folder") parts.push(`folder "${now.name}"`);
        if (now.kind === "bin") parts.push("the Recycle bin");
        if (quick) parts.push(QUICK[quick].label.toLowerCase());
        if (parts.length > 0) return [{ tone: "info", text: `Showing only: ${parts.join(" · ")}.`, label: "Show everything", run: () => narrow("", "") }];
        return [
            { text: `Sorted by ${sortNow().short}. Search also finds other spellings and words in the definition.` },
            { text: "Drag a card onto a folder or the bin. Ctrl+click picks several cards; Shift+click picks a range." }
        ];
    }, { notes: "notesList" });

    registerAssist("list", () => {
        if (!ready()) return [];
        if (org.view.kind === "bin") return [binIngredients.length > 0
            ? { tone: "info", text: `${many(binIngredients.length, "ingredient", "ingredients")} in the Recycle bin. The app leaves them out. Restore brings one back; Delete forever is final.` }
            : { tone: "ok", text: "The Recycle bin is empty." }];
        const lines = [];
        const count = (name) => ingredients.filter(QUICK[name].test).length;
        if (fieldChangeWaits()) lines.push({ tone: "warn", text: "The ingredient fields have not been changed yet: the classification list and the move of old INCI values into Also Known As are waiting.", label: "Look at it", run: runFieldChange, tip: "You see what it will do and confirm first. A backup is saved on this computer." });
        const unclassified = ingredients.filter(lacksClassOnly).length, noPurpose = count("noPurpose"), unverified = ingredients.filter(lacksVerified).length;
        if (unverified > 0) lines.push({ tone: "warn", text: `${many(unverified, "ingredient needs", "ingredients need")} verification: no official source identifies the name. Hover the chip for the reason.`, label: el("ingredientClassFilter").value === VERIFY ? "Show all" : "Show", run: () => { const select = el("ingredientClassFilter"); select.value = select.value === VERIFY ? "" : VERIFY; if (org.view.kind !== "all") org.show({ kind: "all" }); else fromFirstPage(); } });
        if (unclassified > 0) lines.push({ tone: "warn", text: `${many(unclassified, "ingredient needs", "ingredients need")} a classification. Until then the app shows no badge for ${unclassified === 1 ? "it" : "them"}.`, label: el("ingredientClassFilter").value === NO_CLASS ? "Show all" : "Show", run: () => { const select = el("ingredientClassFilter"); select.value = select.value === NO_CLASS ? "" : NO_CLASS; if (org.view.kind !== "all") org.show({ kind: "all" }); else fromFirstPage(); } });
        if (noPurpose > 0) lines.push({ tone: "warn", text: `${many(noPurpose, "ingredient has", "ingredients have")} no purpose yet. Until then the app shows no Purpose line for ${noPurpose === 1 ? "it" : "them"}.`, label: showLabel(quick === "noPurpose"), run: () => setQuick("noPurpose") });
        const broken = everyIngredient.filter((item) => item.usesBroken).length, review = ingredients.filter(needsReview).length, noNote = count("noNote"), unused = count("unused");
        if (broken > 0) lines.push({ tone: "warn", text: `${many(broken, "entry has", "entries have")} unreadable text in "Used in" (an older build of the app wrote it). It is hidden here.`, label: "Clear it", run: clearBrokenUses, tip: "You see the list and confirm first. Only that box is emptied." });
        const notReal = ingredientIssues(everyIngredient).length, twice = ingredientDuplicates(everyIngredient).length;
        if (notReal + twice > 0) lines.push({ tone: "warn", text: [notReal > 0 ? `${many(notReal, "entry is", "entries are")} not an ingredient (a note, joined names or label text)` : "", twice > 0 ? `${many(twice, "ingredient has", "ingredients have")} more than one entry` : ""].filter((t) => t).join("; ") + ".", label: "Clean up", run: openCleanUp, tip: "You see every entry with the reason and confirm first. Nothing is deleted." });
        if (review > 0) lines.push({ tone: "info", text: `${many(review, "AI-found entry waits", "AI-found entries wait")} for review.`, label: showLabel(reviewing()), run: () => narrow(reviewing() ? "" : "review", "") });
        if (noNote > 0) lines.push({ tone: "warn", text: `${many(noNote, "flagged ingredient has", "flagged ingredients have")} no caution note, so app users see the warning without a reason.`, label: showLabel(quick === "noNote"), run: () => setQuick("noNote") });
        const noEvidence = count("noEvidence");
        if (noEvidence > 0) lines.push({ tone: "warn", text: `${many(noEvidence, "ingredient is", "ingredients are")} rated Harmful without a regulator's page. Add the page (EU, ASEAN, FDA Philippines or US FDA) or lower the rating to Caution.`, label: showLabel(quick === "noEvidence"), run: () => setQuick("noEvidence") });
        if (unused > 0) lines.push({ text: `${many(unused, "ingredient is", "ingredients are")} not in any listed product yet.`, label: showLabel(quick === "unused"), run: () => setQuick("unused") });
        if (binIngredients.length > 0) lines.push({ text: `${many(binIngredients.length, "ingredient is", "ingredients are")} in the Recycle bin.`, label: "Open the bin", run: () => org.show({ kind: "bin" }) });
        if (fromProducts.length > 0) lines.push({ tone: "info", text: `${many(fromProducts.length, "ingredient that products in the inventory list has", "ingredients that products in the inventory list have")} no entry here yet. Most used: ${fromProducts.slice(0, 4).map((x) => x.name).join(", ")}.`, label: "Show them", run: () => narrow(FROM_PRODUCTS, "") });
        if (fdaBrands.length > 0) lines.push({ tone: "ok", text: `Brands checked on the FDA Philippines list (${fdaBrands.length}): ${fdaBrands.slice(0, 10).join(", ")}${fdaBrands.length > 10 ? ` and ${fdaBrands.length - 10} more` : ""}. The FDA list names products, not ingredients, so their ingredients arrive here when the products are scanned.`, label: "Open the inventory", run: () => { window.location.href = "../_Admin_Brand_Inventory/adminBrandInventory.html"; } });
        lines.push({ text: "A card shows the INCI name, the first alias and the classification. Click it for everything else; double-click to edit." });
        return lines;
    }, { notes: "notesList" });
}




function registerData() {
    registerTileDataset("curatorCounts", {
        label: "Counts", noun: "counts", nounOne: "count", valueNoun: "Number", selector: "#curatorStats .stat", watch: "#curatorStats",
        map: (tile) => ({ title: ((tile.querySelector(".stat-title") || {}).textContent || "").trim(), value: parseFloat(((tile.querySelector(".stat-value") || {}).textContent || "0").replace(/[^\d.]/g, "")) || 0, tone: "info" }),
        open: (tile) => tile.click()
    });
    registerDataset("ingredients", {
        label: "Ingredients", noun: "ingredients", nounOne: "ingredient",
        items: () => ingredients,
        map: (i) => ({
            id: i.id, title: titleOf(i), subtitle: firstAlias(i), meta: needsReview(i) ? "needs review" : RISK_NAMES[i.riskLevel || "auto"],
            tone: needsReview(i) ? "info" : toneOfRisk(i.riskLevel), value: productUseKnown ? usedInProducts(i) : undefined, valueLabel: "products"
        }),
        dimensions: [
            { id: "risk", label: "Risk level", of: (i) => i.riskLevel || "auto", keys: ["harmful", "caution", "safe", "auto"], labelOf: (k) => RISK_NAMES[k] || k, tone: toneOfRisk, pick: (k) => narrow("", k) },
            { id: "origin", label: "Where it came from", of: (i) => originLabel(i.source) || "Origin not recorded" },
            { id: "review", label: "Checked or not", of: (i) => (needsReview(i) ? "Waiting for review" : "Checked"), keys: ["Waiting for review", "Checked"], tone: (k) => (k === "Checked" ? "ok" : "info"), pick: (k) => narrow(k === "Checked" ? "" : "review", "") },
            { id: "allergen", label: "Allergen family", of: (i) => i.allergenTags.map((t) => labelOf(allOptions("allergens"), t)), none: "No allergen family" },
            { id: "skin", label: "Skin type to avoid it", of: (i) => i.avoidForSkinTypes.map((t) => labelOf(SKIN_TYPES, t)), none: "None" },
            { id: "used", label: "Used in a listed product", of: (i) => (usedInProducts(i) > 0 ? "In a listed product" : "Not in any product"), keys: ["In a listed product", "Not in any product"] },
            { id: "folder", label: "Folder", of: (i) => i.folder || null, none: "No folder", pick: (k) => org.show(k === "No folder" ? { kind: "all" } : { kind: "folder", name: k }) }
        ],
        open: (i) => openIngredientForm(i),

        bin: (rows) => org.toBin(rows.map((i) => i.id))
    });
}
