# Search and Import Return Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Search and import panel is back on Brand & Product Inventory and Ingredient Curator, local-first, with Brand/Product views, quick View, multi-pick and a rate limit.

**Architecture:** Pure search logic in `_Shared/localSearch.js` (node-tested). The inventory panel's markup returns and `searchImport.js` drives it with its existing import path. The Curator gets `curatorSearch.js` over the shipped INCI list. View opens inline under its row, so no new overlay.

**Tech Stack:** Plain static HTML/CSS/ES modules, node tests, the `tests/responsive` headless rig.

**Spec:** `docs/superpowers/specs/2026-12-03-search-import-return-design.md`

## Global Constraints
- Rate limit: 20 searches per 10 s; 5 online searches per minute; the message names the wait in seconds.
- Local search and View make no network request after page load. Online only from "Search online".
- Everything imported is Pending. No change to Add New Brand, Find Ingredient, Quick fill, Review queue, rules, app.
- No overlap at 390, 768, 1440 px. `docs/NAVIGATION_RULES.md` applies. No tooltips added (`data-hint` / `data-tip`).
- Files under `GlowUp-Admin_AI_Testing/`. No deploy.

## Review Focus
- Search pressed before local data finished loading: waits, never says "Nothing found".
- Local data file fails to load: says so with Retry.
- A brand ticked whole while some of its products are already listed: those are not picked.
- Online search fails or returns nothing: local results and ticks stay.
- A new search while ticks exist: the batch keeps them.

---

### Task 1: Local search logic
**Files:** Create `_Shared/localSearch.js`, `tests/localSearch.test.mjs`
**Produces:**
- `createRateLimit(max, windowMs, now = Date.now)` -> `() => 0 | secondsToWait` (a refused call is not counted)
- `matchProducts(all, typed)` -> candidates whose brand+name hold every typed word, or whose barcode equals the typed digits
- `groupBrands(candidates, typed)` -> `[{ brand, products }]`, brands whose name holds the typed text, A to Z
- `matchInci(namesText, typed, most = 50)` -> `[{ name, id }]`, names starting with the text first; needs 2+ characters

- [ ] Write tests: 20 calls pass and the 21st returns 10 at the same instant, passes after 10 000 ms; word order free; barcode match ignores leading zeros; brand grouping ignores case; INCI prefix first, 1 character returns []
- [ ] `node tests/localSearch.test.mjs` fails; implement; passes; commit

### Task 2: Inventory panel
**Files:** Modify `_Admin_Brand_Inventory/adminBrandInventory.html`, `searchImport.js`, `adminBrandInventory.js` (deps), `_Shared/quickFill.js`, `adminBrandInventory.css`
**Consumes:** Task 1.
**Produces:** `quickFill.localProducts()` -> `Promise<candidate[]>` (FDA catalogue + OBF copy, merged; rejects when a file did not load); `quickFill.onlineProducts(text, getToken)` -> `Promise<candidate[]>` (rejects on failure).
- [ ] Restore `#siPanel` markup (from `372951a^`) around the existing file/progress parts; add `All | Brand | Product` segmented buttons (`[data-si-mode]`, `aria-pressed`) beside `#siQuery`, and `#siOnline`
- [ ] Remove the `siEl` stand-ins and the `.si-host` hiding rule
- [ ] `search()` uses local data only; brand rows with tick (all not-yet-listed products) and View (product list); product rows with tick and View (inline detail row: picture if any, type, barcode, FDA number, ingredients, source links)
- [ ] `#siOnline` adds online results to the shown ones; failure keeps them and says so
- [ ] Rate limits; preload on mount; commit

### Task 3: Curator panel
**Files:** Create `_Admin_Ingredient_Curator/curatorSearch.js`; modify `adminIngredientCurator.html`, `.js`, `.css`
**Consumes:** Task 1; `draftIngredient`, `ingredientRecord`.
**Produces:** `mountCuratorSearch({ curator(), add(name, signal), reload() })`
- [ ] Panel `#curSiPanel`: box, Search, results with tick and View (INCI name, CosIng number and link, Curator entry's purpose/definition when listed), batch bar, progress with Cancel
- [ ] Listed names are marked and cannot be ticked; import reuses the removed `importNames` rules from `372951a^`
- [ ] "Search online" for a name the local list lacks: `draftIngredient(name, { strict: true })`
- [ ] Commit

### Task 4: Layout and checks
**Files:** Create `tests/responsive/searchImport.scenario.mjs`; modify `tests/responsive/redesign.scenario.mjs`, `docs/SOURCES_REGISTER.md`
- [ ] Scenario at 390/768/1440: segment filtering, View, brand tick, batch kept across searches, no outside request on local search, rate-limit message, no sideways scroll, no overlapping controls in the panel; screenshots looked at
- [ ] Replace the "panel is removed" checks in redesign
- [ ] Update sources register where-used; run node tests and inventory/curator scenarios; commit
