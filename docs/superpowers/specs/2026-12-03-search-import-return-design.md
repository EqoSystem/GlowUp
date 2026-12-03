# Bring back "Search and import" - design (approved 3 December 2026)

## Intent
The owner wants the Search and import panel back on Brand & Product Inventory and Ingredient Curator, with several
picks at once, a quick view of what each entry holds before importing, instant search, a rate limit and no overlap.

## Goals
- Inventory: search box with All (default) / Brand / Product buttons beside it. Brand shows only brands, Product only products.
- Product result: tick box and View (picture if any, type, barcode, FDA number, ingredients, source).
- Brand result: tick the whole brand, or View to list its products, each with its own tick box and View.
- Ticks stay across searches; one Import batch; everything saved as Pending (existing import path).
- Curator: same panel for ingredient names (no Brand/Product buttons): tick several, view, import as Pending.
- Local data is loaded when the page opens; searching and viewing local entries downloads nothing.
- "Search online" under the results asks Open Beauty Facts (inventory) only when pressed; on failure local results stay.
- Rate limit: 20 searches per 10 s, 5 online searches per minute, with a message naming the wait.
- No overlap or misalignment at 390, 768 and 1440 px.

## Non-goals
- No change to Add New Brand, Find Ingredient, Quick fill, the Review queue, Firestore rules or the app.
- No new data source. The browser rate limit stops accidental flooding, not deliberate abuse.
- No deploy until the owner says so.

## Approaches
1. Restore the removed panel and reuse searchImport.js (chosen): the import path already feeds the Review queue.
2. Write a new panel: duplicates that path. Rejected.
Search data: local only / local then "Search online" (chosen) / both at once (slow). 

## Constraints
docs/NAVIGATION_RULES.md; docs/SOURCES_REGISTER.md updated where a source's use changes; make-up and face products only;
entries are only ever created Pending. Importing may still go online to fill missing details.

## Local data
fdaCatalogue.json, obfMakeup.json, obfCategories.json, inciNames.json (all shipped in _Shared/data).

## Left to the builder
Markup, file layout, test scenarios.

## Change, same day (owner)
Barcode search removed from the inventory panel. A pasted https website link is read with the existing brand website scan;
its products show in the same results. Limit: 5 links per minute.
