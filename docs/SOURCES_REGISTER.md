# GlowUp sources register

One place that lists **everything GlowUp uses or relies on** (data, regulations, tools, rules) and where it comes from, so the paper's
Review of Related Literature, Related Systems and Studies (foreign and local) can be updated later without hunting through the code.

**How to keep it:** whenever a data source, an outside service, a library or an ingredient/skin rule is added to the app or the website, add a row here
in the same change. Never write a citation you have not seen: put the topic under "Literature to find" instead.

**Checked** = what I could read myself in a session (licence file or documentation). "From memory" means it still has to be opened and confirmed
before it goes into the paper.

## A. Data the app and website read

| What we use it for | Source | Origin | Licence / terms | Where in GlowUp | Checked |
|---|---|---|---|---|---|
| An ingredient's official EU INCI name, its other names, its functions (Purpose), CAS/EC numbers and any EU restriction | CosIng Checker (cosingchecker.com), an unofficial index of the EU CosIng database, API `/api/v1/ingredients/?q=` | Foreign (index of EU data) | CC BY 4.0: credit "CosIng Checker" (shown as "Data: CosIng Checker (CC BY 4.0)"); labelled Unofficial, the official CosIng page stays the reference | Website: Ingredient Curator look-up (fills empty boxes of a new or incomplete entry, exact INCI names only) and the Sources finder (`api/source-link.js`, `adminIngredientCurator.js`) | Yes: API answer and the site's CC BY 4.0 footer seen 29 Nov 2026 |
| Which ingredient a pasted link is about (Ingredient Curator, "Import from URL"); the link itself is kept as a reference | Link formats of EU CosIng (ec.europa.eu, `/cosing/details/<id>`), CosIng Checker, PubChem (`/compound/<CID or name>`) and COSMILE Europe (cosmileeurope.eu, `/inci/detail/<id>/<name>/` and its translations) | Foreign (EU, US) | Only the ADDRESS is read; no page is fetched or scraped. The values then come from the CosIng Checker, PubChem and BEAUTEE rows (a CosIng id is turned into its INCI name with the BEAUTEE list; a PubChem CID into its names with PUG REST synonyms) | `_Admin_Ingredient_Curator/ingredientSources.js` (tested in `tests/ingredientSources.test.mjs`), `adminIngredientCurator.js` | COSMILE address format seen in search results 2 Dec 2026 (e.g. https://cosmileeurope.eu/inci/detail/9443/niacinamide/); the COSMILE pages and their terms were not opened. CosIng and PubChem formats: from memory |
| A product's name, kind, printed ingredient statement and shade names; a shade colour only from that page: a colour code it prints, the median colour of the brand's own swatch picture, or a colour the admin picks on screen from it (all marked Needs review) | The product page on the brand's own website, one link pasted by an admin; read with Google Gemini (existing key, no web search) and checked against the page text | Depends on the brand | Each brand's website terms; one admin-started read per page, nothing stored but the values the admin saves, with the page as the source | Website: Add Product, Quick fill with a link (`api/official-page.js`, `_Admin_Brand_Inventory/productQuickFill.js`) | Tested on written pages; one real store page read 29 Nov 2026 (ingredients found in its page data) |
| Approximate screen colour of a shade the brand's page names without a colour (an AI estimate, not a measured colour; labelled "estimate" or "seller swatch", never ticked by itself, marked Needs review) | Google Gemini with Google Search (existing key), `api/product-list.js` mode shades; the Makeup API first for the brands it has | Foreign | Google Gemini API terms; Makeup API free. Admin-started, only the product name, brand, kind and shade names are sent | Website: Quick fill review panel (`_Admin_Brand_Inventory/shadeAutoFill.js`, `reviewPanel.js`), 4 Dec 2026 | Not tested against the live AI |
| A brand's make-up products from its own website: product pages, name, picture, category (breadcrumb), description, printed ingredient statement, shade names and the shade colours its shade picker prints | The brand's own website pasted by an admin (for example https://www.maybelline.com.ph/): its robots.txt, its sitemap (or its shop and category pages and their next-page links) and each product page's own product record (schema.org JSON-LD `Product`, `BreadcrumbList`; Shopify `<page>.js`). Read by rules, no AI | Depends on the brand | Each brand's website terms; robots.txt obeyed; six pages a call, admin-started, nothing saved until the admin imports (Pending, every value Detected) | Website: Add Product, Quick fill with a brand website (`api/_brandCrawl.js`, `api/official-page.js` modes discover/pages, `_Admin_Brand_Inventory/siteScan.js`); Add New Brand, Find Brand with the brand's website (`_Admin_Brand_Inventory/brandFind.js`, 3 Dec 2026) | Yes: Maybelline Philippines scanned 30 Nov 2026 (36 product pages found, 32 read, 4 removed pages answered 404; 149 of 180 shades with a printed colour) |
| Is a make-up product registered in the Philippines (notification number, brand list, FDA match) | FDA Philippines product notification portal (the shipped copy is `_Shared/data/fdaCatalogue.json`) | Local (PH) | Public government portal; used with an honest app name | Website: Quick fill, Batch Lookup, auto-approve of FDA-confirmed scans; Add New Brand, Find Brand by name (`brandFind.js`: its products, and Market "Philippines" when the brand is on the list, 3 Dec 2026). App: FDA badge and source buttons | From memory (see `docs/` and memory notes: portal refuses default user agent) |
| Product names, brands, barcodes and ingredient lists for 1,075 make-up products | Open Beauty Facts data dump (`_Shared/data/obfMakeup.json`, built by `tools/buildObfMakeup.mjs`) and its live API | Foreign (community, France-based) | ODbL: credit "Open Beauty Facts contributors", share-alike for the database | Website: first look-up in Batch Lookup / Quick fill; Add New Brand, Find Brand by name (`brandFind.js`, 3 Dec 2026); app: barcode look-up and second opinion | Yes (dump downloaded 24 Nov 2026) |
| Barcode to product title and brand (no ingredients) | UPCitemdb free trial API, through `api/upc-lookup.js` | Foreign | Trial service: 100 look-ups a day, 6 a minute | Website: Quick fill, Batch Lookup | Yes (limits read in code comments) |
| Ingredient chemistry: other names, description, compound page | PubChem PUG REST (US National Library of Medicine, NIH) | Foreign | Public domain US government data; usage limits apply | Website: Ingredient Curator (Assist, PubChem page in Sources); `api/mcp.js` ingredient_lookup | From memory |
| Ingredient identifiers: INCI name, CosIng id, CAS, EC number, PubChem id | BEAUTEE "Cosmetic Ingredients Dataset (Lite)", github.com/beauteeru/cosmetic-ingredients-dataset | Foreign (Russia) | MIT | `_Shared/data/ingredientRefs.json` (PubChem ids); since 30 Nov 2026 also `_Shared/data/inciNames.json` (28,280 INCI names with their CosIng ids, built by `tools/buildInciNames.mjs`): the INCI parser of the Add Product form checks every pasted name against it (`_Shared/inciNames.js`) | Yes (LICENSE and README read 24 and 30 Nov 2026) |
| An ingredient's official functions, CAS number and chemical description when the current CosIng index has no exact entry (the classification fallback) | EU Inventory of cosmetic ingredients (Commission Decision 96/335/EC as amended by 2006/257/EC), bulk copy: NORMAN Suspect List Exchange S13 EUCOSMETICS, https://zenodo.org/records/3959386 (file `EUCOSMETICS_Decision_96-335-EC_all.csv`, md5 bad1fa052314a3b2260d0cfacea751df) | Foreign (EU) | CC BY 4.0 (credit NORMAN S13 / UBA, University of Athens). Dated 2006: newer ingredients are not in it | `tools/classifyIngredients.mjs` (one-time run, 30 Nov 2026), class table `_Shared/cosingClassMap.js` | Yes: Zenodo record and CSV header read 30 Nov 2026. The EUR-Lex text of the Decision did not load for the automated reader: open it by hand before citing it in the paper |
| Which GlowUp classification an official function means (e.g. VISCOSITY CONTROLLING -> Thickener) and its plain-words Purpose | Project rule table built on the CosIng function names | Project | Project | `_Shared/cosingClassMap.js` (tested in `tests/cosingClassMap.test.mjs`); used by the Curator's automatic pass and `tools/classifyIngredients.mjs` | Project record |
| A link to the Cosmetic Ingredient Review (CIR) status report of an ingredient | Cosmetic Ingredient Review, cir-reports.cir-safety.org, as linked from the PubChem compound page (Use Classification section) | Foreign (US) | Public pages | `sources[]` of ingredients classified by `tools/classifyIngredients.mjs` (only when PubChem names exactly that ingredient) | Partly: the link was read in PubChem's data 30 Nov 2026; the CIR pages themselves were not opened |
| Ingredient flags: fragrance / EU allergen, drying alcohol, comedogenic rating (0 to 5), fungal-acne substrate, usual function | CureSkin "Indian Skincare Ingredient Flags" (Indian Skincare Decoder, 2026), github.com/cureskin/indian-skincare-ingredient-flags, cureskin.com/indianskincaredecoder/dataset | Foreign (India); built from Indian marketplace products and published dermatology references | CC BY 4.0: attribution required (credit is stored in the data file and in each flagged ingredient's Sources) | Website: automatic flags, empty Purpose fill (`_Shared/ingredientFit.js`) | Yes (LICENSE and README read 24 Nov 2026). Its own underlying references (Malassezia substrate lists, comedogenicity ratings) still have to be opened and cited |
| A product's picture on AR Try-On's recommendation cards | The `imageUrl` an admin or an import saved with the product (the brand's own website or the page the product was imported from); the phone downloads it over https when the card is shown, keeps it in memory for that visit only, and sends nothing about the user | Depends on the brand | Each website's terms; pictures are shown, not stored or changed | App: `AR/RecommendedShadeCard.cs` (since 1 Dec 2026) | Project record: 69 of 143 Active products with shades had a picture link on 1 Dec 2026 (read from Firestore) |
| Allergen families, skin types, 30 skin conditions (15 chronic users can choose, 15 general) | Official GlowUp lists in `_Shared/listRules.js` (`config/lists`) | Project decision, panel-approved lists | Own work | Website list manager; app onboarding and matching | Project record (commit 064abe2) |

## B. Regulations and standards the rules lean on

| Rule in GlowUp | Source | Origin | Where | Checked |
|---|---|---|---|---|
| The brand website scan opens only what a site's robots.txt allows (the longest matching rule wins, Allow on a tie; no robots.txt asks nothing) | Robots Exclusion Protocol, RFC 9309 (IETF, 2022) | Foreign (IETF standard) | `api/_brandCrawl.js` (parseRobots, robotsAllows) | From memory: open https://www.rfc-editor.org/rfc/rfc9309 before citing |
| A product page's name, picture, brand, breadcrumb and properties are read from its structured data | schema.org vocabulary (`Product`, `BreadcrumbList`, `additionalProperty`) and the Sitemaps protocol (sitemaps.org) | Foreign (open vocabularies) | `api/_brandCrawl.js` (readProductPage, sitemapLocs) | Seen in use on maybelline.com.ph pages 30 Nov 2026; the specifications themselves from memory |
| 26 fragrance allergens that must be named on a label (linalool, limonene, citral, eugenol, ...) | EU Cosmetics Regulation (EC) No 1223/2009, Annex III, and later amendments | Foreign (EU) | `_Shared/ingredientFit.js` (EU_FRAGRANCE_ALLERGENS) | From memory: open the regulation and the latest amendment before citing: Regulation (EU) 2023/1545 (https://eur-lex.europa.eu/eli/reg/2023/1545) extends the list to more than 80 fragrance allergens, and `ingredientFit.js` still holds the 26 |
| Skin sensitiser classification (formaldehyde releasers, isothiazolinones, lanolin) | EU CosIng database, SCCS opinions, ECHA classification (H317 "may cause an allergic skin reaction") | Foreign (EU) | `_Shared/ingredientFit.js`, ingredient field `frequentUseAllergy` | From memory |
| Cosmetic products must be notified with the Philippine FDA | Republic Act 9711 (FDA Act of 2009) and ASEAN Cosmetic Directive | Local (PH) and regional | Why the app checks FDA status | From memory: confirm article numbers |
| Health and allergy data of a person is kept only with their consent | Data Privacy Act of 2012 (Republic Act 10173) | Local (PH) | Terms page second box (`healthConsentAtUnix`), "nothing about the profile goes to the AI" rule | From memory: confirm applicable sections |
| Barcode check digit (EAN-8, UPC-A, EAN-13, GTIN-14) | GS1 General Specifications | Foreign (standard) | `gtinValid` in `_Shared/smartAdd.js`, `_Shared/gs1Hint.js` | From memory |

## C. Rules written by the project (need a published reference each)

| Rule | Where | Literature to find |
|---|---|---|
| INCI parser: a label's own words for a few names count as the same ingredient: AQUA, EAU, AGUA, WASSER = water; PARFUM, PERFUME = fragrance; IRON OXIDES = CI 77491. A name not on the INCI list gets an official spelling only when exactly one is one or two letters away (a typo); otherwise nothing is suggested | `_Shared/inciNames.js` (LABEL_WORDS, suggest) | From memory: the EU INCI glossary (Commission Decision (EU) 2019/701) uses AQUA and PARFUM; confirm before citing |
| Minimum account age 13; 13 to 17 with a parent or guardian's OK (self-declared on the Terms); the birthday calendar offers no date younger than 13 | `Onboarding/OnboardingStep1FlowController.cs`, `Onboarding/DatePickerPopup.cs`, `firestore.rules` (`userAgeOk`), Terms section 2; notes in `docs/AGE_POLICY_DEFENSE.md` | Age at which make-up use starts (teammate's RRL: around 11 to 13); a source for 13 as a usual minimum age for app accounts. Not cited yet |
| Sulfate cleansers irritate dry, sensitive, eczema and rosacea skin | `_Shared/ingredientFit.js` | Dermatology reviews on surfactants and the skin barrier |
| Denatured alcohol, menthol and camphor irritate sensitive and rosacea skin | same | Reviews on rosacea triggers and irritant contact dermatitis |
| Pore-clogging esters and butters for acne-prone and oily skin; yeast-feeding oils for folliculitis | same | Comedogenicity rating studies; Malassezia (fungal acne) folliculitis reviews |
| Parabens, lanolin, essential oils, nut oils as allergen families | same, `listRules.js` | Contact allergy to cosmetic ingredients (patch-test studies), fragrance allergy |
| Sensitive skin shown in different ways (redness, stinging, itching, breakouts, tightness, reacts to products) | `Scan/SensitiveReactions.cs` | Sensitive skin subtypes and the Baumann Skin Type system (from memory: four kinds of sensitive skin: acne, rosacea, burning/stinging, contact allergy) |
| An unflagged ingredient is never called safe | engine and website | Wording of regulator and CIR safety assessments |
| Since 1 Dec 2026 (owner QA: "always Tan"): the selfie tone is the **Individual Typology Angle** ITA = arctan((L* - 50) / b*) x 180/pi of the skin in CIE Lab, sorted into six classes at 55, 41, 28, 10 and -30 degrees. Class I to VI are matched to Fair, Light, Medium, Tan, Deep, Dark: that match is the project's own. The skin is read on the forehead and both cheeks (face mesh points 151, 50, 280 from the phone's MediaPipe face finder), glare, shadow and hair are left out, and the light's colour is reduced from the brightest area around the face (white patch, limited to 0.8 to 1.25). No tone is given when the photo is too dark, too bright, unevenly lit or not skin. ITA was made for skin meters under standard light, not phone cameras: the user keeps the last word | `Onboarding/SkinToneMatch.cs`, `SkinToneSelfie.cs`, tests `Editor/Tests/SkinToneSelfieTests.cs` | Formula and the six thresholds: Schneider, Menezes, Mecenas, Knob, Araujo, Musse, "True to Tone? Quantifying Skin Tone Fidelity and Bias in Photographic-to-Virtual Human Pipelines", arXiv:2604.02055 (2026), section 3.4.2, https://arxiv.org/abs/2604.02055 (read 1 Dec 2026). The original ITA paper (Chardon et al., 1991) is only known through search summaries: under "Literature to find". CIE 1976 L*a*b* (from memory). The "white patch" light correction: from memory, find a citation |
| Since 1 Dec 2026 (owner QA #6): AR Try-On's "Recommended for you" shows real products and listed shades only, one product per brand (five or more brands when the data has them), for the part of the face of the chosen product, after the same profile checks as the dashboard's recommendations (no ingredient flagged, age, a fully checkable ingredient list; a missing list is never taken as safe). For foundation, skin tint, BB/CC cream and concealer the shade shown is the listed one whose ITA falls in the user's saved tone (same classes as the selfie row above); for lips, cheeks, eyes and brows no tone claim is made (no data says which colour suits which tone). Undertone is not used (not in the profile yet) | `Scan/ShadeRecommender.cs`, `Scan/ProductRecommender.cs`, `AR/ArTryOnFlowController.cs`, tests `Editor/Tests/ShadeRecommenderTests.cs` | Same ITA source as the row above. Literature to find: a study on matching foundation shades to measured skin colour |
| Before 1 Dec 2026: the nearest of six skin tones by CIE Lab colour distance to the TILE colours, from the middle of a selfie (replaced: the tile colours are not skin measurements, so light skin came out Tan) | `Onboarding/SkinToneMatch.cs` (`Nearest`, still used for tile colours only) | CIE 1976 L*a*b* colour space (from memory) |
| "Find missing details": the AI web search looks a product up by name and brand and brings back brand, category and ingredient list marked Needs review, with the page it came from | `Admin/CaptureReader.cs` (FillMissing), `Scan/ProductAiAdvisor.cs` | Grounded AI search for product data; the Open Beauty Facts and related-systems items in section E |
| The app has ONE skin tone list of six (Fair, Light, Medium, Tan, Deep, Dark), kept in `SkinToneMatch.Names` and read by Step 3, the selfie match, the profile page and shade advice. It is the project's own simplification for make-up shade matching: it is NOT an official standard (see the skin tone references in section E) | `Onboarding/SkinToneMatch.cs`, `Scan/ShadeAdvisor.cs`, `Onboarding/OnboardingStep5FlowController.cs` | Fitzpatrick scale, Monk Skin Tone Scale and the Philippine Fitzpatrick studies (section E here; the 2025 to 2026 scale comparisons in `Paper_Revisions_2026-11-22.md` section 2); the app's six names are only loosely matched to them |
| A pending product that arrived with no ingredient list gets one looked up on the web by itself (AI web search, once per product, up to 3 each time an admin opens Brand and Inventory). The result is never written into the product: it is queued in "Web ingredient lists to review" with the page it came from, and only a page the search really opened counts; ingredient databases (INCIDecoder, EWG, CosDNA, CosIng) are refused as a source | `api/product-list.js`, `_Shared/productListFill.js`, `adminBrandInventory.js` (autoFillLists) | Grounded AI search for product data; the Open Beauty Facts and related-systems items in section E; the Open Beauty Facts warning that its own ingredient parser is not reliable |
| A flat camera picture (dim room, pale print, shiny pack) gets its contrast stretched for the text reader only: the darkest and brightest 2% become black and white, everything between is spread out; a picture with good contrast (spread 150 of 255 or more) or almost nothing in it is left alone. The kept pictures and the shade colour are never changed | `Scan/ScanContrast.cs`, `Scan/SmartScanFlowController.cs` | Histogram (contrast) stretching as OCR pre-processing; studies on OCR of product labels under poor light. Not cited yet |
| AR Try-On has no part or texture chips (29 Nov 2026). The part of the face follows from the kind of product; the texture from the website's Finish, then what the scan read, then the usual texture of the kind (gloss: glossy; highlighter: shimmer; foundation, concealer, powder, contour, brow, liner, mascara: matte; anything else: satin). A primer or setting spray shows no colour. One line says which part and texture are shown and where the texture came from | `AR/ArTexturePreference.cs`, `AR/ArTryOnFlowController.cs`, `Scan/ShadeAdvisor.cs` (HasNoColour), website Finish box | The usual textures are the project's own simplification from how the kinds are sold; a make-up product category source is still to be found. Not cited yet |

## D. Tools and services (Related Systems)

| Tool | Used for | Origin | Licence / terms | Checked |
|---|---|---|---|---|
| Unity 2022.3 (IL2CPP, Android) | The app | Foreign | Unity terms | Project record |
| Firebase Authentication and Cloud Firestore | Accounts, shared database (free plan only) | Foreign (Google) | Firebase terms | Project record |
| Vercel (static site and `api/` functions) | Website hosting and server functions | Foreign | Vercel terms (free plan) | Project record |
| Google Gemini API (web search grounding) | Sourced ingredient flags, app AI look-ups | Foreign (Google) | Gemini API terms; key stays server-side (`api/app-ai.js`, `api/ingredient-fit.js`) | Project record |
| Tavily search API (optional, `TAVILY_API_KEY`) | Finding regulator and medical pages for the two-step sourced flags | Foreign | Tavily terms; call written from memory and not yet tested | Not tested |
| Google ML Kit text recognition | Reading ingredient text on the phone | Foreign | ML Kit terms | Project record |
| Google ML Kit text recognition: each line's angle (`Text.Line.getAngle()`: degrees, clockwise positive, -180 to 180) | AI Smart Scan reads a pack held at any angle: the picture is turned 0, 90, 180 or 270 degrees, chosen from the angles the reader reports and from which turn reads most (`Scan/ScanOrientation.cs`, `GlowUpFrameReader.java`) | Foreign (Google) | ML Kit terms | Yes: API reference page developers.google.com/android/reference/com/google/mlkit/vision/text/Text.Line read 29 Nov 2026 |
| ARCore, MediaPipe Face Landmarker, MediaPipe hand gestures | Live AR try-on, finger signs | Foreign | Apache 2.0 for MediaPipe (from memory); ARCore terms | Project record |
| MobileNet picture model | Recognising a pack by its look | Foreign | Apache 2.0 (from memory) | Project record |
| Makeup API (makeup-api.herokuapp.com) | Shades and colours (allowed by the site's CSP) | Foreign | Free API | From memory |
| ZXing and Tesseract.js (in the browser) | Barcode and label reading on the website | Foreign | Apache 2.0 (from memory) | From memory |
| Android document picker (`ACTION_OPEN_DOCUMENT`) | "Import file" on the staff scanner: only the chosen file is handed over, no storage permission | Foreign (Google) | Android platform API | Project record |
| Office Open XML (.docx, .xlsx) and PDF text streams, read with .NET `System.IO.Compression` | "Import file": product lists from Word, Excel and text PDFs (a scanned PDF has no text and is refused) | Standards (ECMA-376, ISO 32000), written from memory | Open formats | Not checked against the standards text |
| GitHub Releases (repository `EqoSystem/GlowUp`, public) | Hosting the Android app download: the landing page's Download button and QR code link to `releases/latest/download/GlowUp.apk`; published with `npm run release` (`tools/releaseApk.mjs`, GitHub CLI) | Foreign | GitHub terms; free for public repositories | Project record (repository is public, account can push: checked 28 Nov 2026) |
| qrcode-generator 1.4.4 (Kazuhiko Arase, loaded from cdn.jsdelivr.net) | QR codes: "Use my phone" (`_Shared/phoneLink.js`) and the landing page's download QR (`_Landing/landing.js`) | Foreign | MIT (from memory) | From memory |

## E. Related literature and studies, 2024 to now (found by web search, 24 and 25 Nov 2026)

Rule of the register: only items whose **title and link were returned by a search** are listed. Authors, volume and DOI were NOT checked: open each link and copy the
full reference from the page itself before it goes into the paper. "Supports" says which part of GlowUp the item can back up.

### Foreign studies and regulations (2024 or later)

| Year | Item (as the search returned it) | Link | Supports in GlowUp |
|---|---|---|---|
| 2024 | "Contact sensitization to fragrance mix I and fragrance mix II among European dermatitis patients: A systematic review" (Botvid et al., Contact Dermatitis, per the search summary) | https://cris.fau.de/publications/325469756 | Fragrance as an allergen family; why the app flags it |
| 2024 | "Fragrance Contact Allergy – A Review Focusing on Patch Testing" (Sukakul, Bruze, Svedman; Acta Dermato-Venereologica, per the search summary) | https://pmc.ncbi.nlm.nih.gov/articles/PMC11334351/ | Same; limits of a "fragrance" label |
| 2024 | Systematic review of cosmetic contact allergens: patch-test positivity 13% to 100% over 13 studies (reported by HealthDay; the journal article itself still has to be found) | https://www.healthday.com/dermatology-special/patch-test-positivity-rate-varies-from-13-to-100-percent-for-cosmetics | Common cosmetic allergens (nickel, fragrance mix I, cobalt, PPD, balsam of Peru) |
| recent | "What is New in Contact Allergy To Cosmetics for Physicians, Cosmetologists, and Cosmetic Users?" (PMC review; year to confirm on the page) | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12552389/ | Patch testing as the reference method; why the app is a screening aid, not a diagnosis |
| 2025 | Annals of Dermatology review noting Baumann's four sensitive-skin types: allergic, rosacea, acne, stinging (per the search summary; title to confirm) | search again: "Baumann sensitive skin four types allergic rosacea acne stinging Annals of Dermatology 2025" | Same |
| 2025 | Frontiers in Medicine paper with expert recommendations on diagnostic criteria for sensitive skin (title to confirm) | https://pmc.ncbi.nlm.nih.gov/articles/PMC12419229 | Same |
| 2025 | Review in Journal of Fungi on Malassezia folliculitis ("fungal acne"): antifungals are the mainstay, relapses are common, often misdiagnosed as acne | https://mdpi.com/2309-608X/11/9/662 | Fungal-acne flag (folliculitis) from the CureSkin table |
| 2026 | "Malassezia Folliculitis Presentation, Diagnosis, and Treatment: A Review of Fungal Acne" (Journal of Drugs in Dermatology) | https://jddonline.com/articles/malassezia-folliculitis-presentation-diagnosis-treatment-review-of-fungal-acne-S1545961626P9751X | Same |
| 2024 | "Skin Tone Estimation under Diverse Lighting Conditions" (Mbatha et al., Journal of Imaging, DOI 10.3390/jimaging10050109, per the search summary): a CNN on the 10-point Monk Skin Tone Scale; accuracy is uneven across tones | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11122461/ | The selfie "Find my tone" panel and its limits (lighting changes what a camera sees) |
| 2024 | "Colorimetric skin tone scale for improved accuracy and reduced perceptual bias of human skin tone annotations" (arXiv preprint) | https://arxiv.org/pdf/2410.21005 | Measuring tone by colour, not by eye |
| 2025 | Frontiers in Virtual Reality consumer study of cosmetic try-on apps: informativeness drives intention to use (title to confirm) | search again: "Frontiers in Virtual Reality cosmetic try-on app informativeness playfulness intention" | Why AR Try-On is a feature users value |
| 2025 to 2026 | "Mobile Application That Uses Retrieve Augment Generate with Computer Vision to Detect Potentially Harmful Cosmetic Ingredients for People with Skin Conditions" (IADT thesis, not peer reviewed) | https://onshow.iadt.ie/sites/default/files/2026-05/Laura%20Hofmanova%20Thesis.pdf | A related system: OCR plus AI to flag ingredients for skin conditions |
| 2025 | PMC review of AI-driven personalised skincare (early platforms used questionnaires; newer ones use more data) | https://pmc.ncbi.nlm.nih.gov/articles/PMC12085869/ | Related systems: personalised recommendation |
| live page | Open Beauty Facts project pages: crowd-sourced data under ODbL, nightly exports, a warning that its experimental ingredient parser is not reliable for allergens | https://wiki.openfoodfacts.org/Open_Beauty_Facts and https://openfoodfacts.github.io/openfoodfacts-server/reference/api-tutorials/scanning-cosmetics-pet-food-and-other-products | Why Open Beauty Facts lists are "Detected", never "Checked", and an admin reviews them |

### Local (Philippines)

| Year | Item (as the search returned it) | Link | Supports in GlowUp |
|---|---|---|---|
| 2025 | FDA Philippines Circular No. 2025-002 (March 2025) amending the ASEAN Cosmetic Directive; reported by a third-party news site, so confirm on the official page | https://www.fda.gov.ph (cosmetics circulars) | Why the app checks FDA status; ingredient restrictions |

### Skin tone references, 2024 or later (added 24 Nov 2026, found by web search; open each link and copy the full reference)

| Year | Item (as the search returned it) | Link | Supports in GlowUp |
|---|---|---|---|
| 2025 | Prevalence, epidemiology and clinical characteristics of melasma (Philippine Medical Association PDF): Filipino patients mostly Fitzpatrick type IV | https://www.philippinemedicalassociation.org/wp-content/uploads/2025/08/1-Prevalence-Epidemiology-and-Clinical-Characteristic-of-Melasma.pdf | Filipino skin tones sit mostly in the middle and darker tiles (Medium, Tan, Deep) |

Finding of the search: no national skin tone classification for Filipinos exists; Philippine studies use the Fitzpatrick scale. The six tones of the app are therefore the project's own list. They are not "official": the paper should say so and cite the scales above as the nearest standards.

### Still missing (search again before the paper is finished)
- A Philippine **peer-reviewed study from 2024 or later** on cosmetic allergy or contact dermatitis: none came up. Try PubMed and the Journal of the Philippine Dermatological Society archive.
- A **peer-reviewed accuracy study of OCR on cosmetic ingredient labels** (2024 or later): none came up, only app store listings and one thesis.
- A **peer-reviewed study of Open Beauty Facts data quality**: none came up.
- A **Philippine thesis or study on a skincare or cosmetic ingredient app** (2024 or later): only press and product pages came up.
- A **Filipino skin tone or skin type study**: searched 24 Nov 2026: none for a classification; only Fitzpatrick-based clinical studies (see the skin tone references).
- The **original ITA paper** ("Chardon et al., 1991" in search summaries; authors, title and journal not yet seen) and the Del Bino studies that refined its classes: PubMed and PMC pages did not load for the automated reader on 1 Dec 2026. Open them by hand before citing; until then the thresholds are cited from arXiv:2604.02055.
- A citation for the **"white patch" (max-RGB / Retinex) white balance** used to reduce the light's colour in the selfie reading.
- The **underlying references of the CureSkin flags** (Malassezia substrate lists, comedogenicity ratings): open the CureSkin page and cite those directly.

## G. Panel questions: evidence noted for the paper (searched 25 Nov 2026, paper NOT yet edited)

Dermalytics API: GlowUp does not use it (no mention in code or documents). A web search did not confirm what it is.

### G1. Why an admin checks more than one website (project record, first-hand)

No single source holds everything a product record needs:

| Source | Gives | Does not give | Measured limit |
|---|---|---|---|
| FDA Philippines portal | Notification (registration), brand, product name, variants, company, validity | Ingredient list | No documented public API; refuses default client names (HTTP 403, 11 Oct 2026); rate limit (HTTP 429); 12 to 30 s a search |
| Open Beauty Facts | Barcode, name, brand, some ingredient lists | Official status; completeness | Edited by volunteers; about 1 in 100 name searches matched for the Philippine brand list (12 to 13 Oct 2026) |
| UPCitemdb (trial) | Product title and brand from a barcode | Ingredient list | 100 look-ups a day, 6 a minute |
| Brand's own site | Ingredient list of that market's pack | Philippine registration; many brands publish no list | Some refused automated reading (HTTP 403 or 404); US or UK pages may differ from the Philippine pack |
| PubChem, EU CosIng, EU regulation | What an ingredient is, or whether it is restricted | Which ingredients are in a product | See `DATA_SOURCE_POLICY.md` |

Brand list result (13 Oct 2026): of 391 catalogue entries, 95 had an ingredient list and 296 did not.

Reducing the work, already built: Quick fill, Batch Barcode Lookup (up to 100 codes), file import (PDF, Excel, Word, CSV, TXT), queued web ingredient lists, phone capture with batch mode. Time saved has NOT been measured (`AUTOMATION_AUDIT.md` section 7): do not claim a figure before timing one-by-one entry against batch entry.

### G2. Why automated programs are refused by websites (literature; open each link before citing)

These study AI crawlers and web publishers in general, NOT cosmetic brand sites. Items marked "company or news" are not peer reviewed. A refusal can also come from a missing public API, a rate limit or a script-only page, so do not say every official site blocks AI.

| Year | Item (as the search returned it) | Link |
|---|---|---|
| 2024, revised later | "Somesite I Used To Crawl: Awareness, Agency and Efficacy in Protecting Content Creators From AI Crawlers" (Liu et al., arXiv) | https://arxiv.org/html/2411.15091v2 |
| 2025 | "Is Misinformation More Open?" (Steinacker-Olsztyn, Gosain, Dao, arXiv): robots.txt blocking of AI crawlers by reputable sites rose from 23% (Sept 2023) to nearly 60% (May 2025), per the search summary | https://arxiv.org/html/2510.10315v3 |
| 2025 | Cloudflare press release: choice to allow or deny AI crawlers on new domains (company) | https://cloudflare.com/press-releases/2025/cloudflare-just-changed-how-ai-crawlers-scrape-the-internet-at-large |
| 2025 | MIT Technology Review: Cloudflare blocks AI bots by default (news) | https://www.technologyreview.com/2025/07/01/1119498/cloudflare-will-now-by-default-block-ai-bots-from-crawling-its-clients-websites/ |

### G3. Label reading and related systems (added to section E topics)

| Year | Item (as the search returned it) | Link |
|---|---|---|
| 2025 | Harmful ingredient detection from cosmetic products, mobile OCR (Sayallar and Sayar, Signal, Image and Video Processing) | https://unpaywall.org/10.1007%2FS11760-025-03923-0 |
| recent | "Real-time food allergen detection using OCR-enhanced machine learning techniques" (PeerJ Computer Science; food, not cosmetics) | https://peerj.com/articles/cs-3338 |

### G4. Where the other lists are backed

- Skin tone, skin type, chronic conditions, AR finishes: `Paper_Revisions_2026-11-22.md` section 2. Studies in this register follow the same limit: 2024 or later.
- Sensitivities and allergens: section E.

### G5. Gaps (no suitable source found yet)

- Barcode scanning against manual typing in a consumer app: only clinical and vendor material came up.
- Batch upload against one-by-one entry (time, errors): only vendor material came up. Our own timed test would be the strongest evidence.
- Fragmented or inconsistent cosmetic product data: only advocacy and news (PIRG, Bloomberg 2024), no peer-reviewed study.
- Philippine study on any of the above: none found.

## F. Changes to this register
- 3 Dec 2026: the Search and import panel is back on Brand and Product Inventory and on Ingredient Curator (owner). No new source. Searching and View read only the copies already listed in A: the FDA Philippines list, the Open Beauty Facts make-up copy and the BEAUTEE INCI list. "Search online" asks the live Open Beauty Facts API (inventory) or the look-ups already listed (Curator) only when pressed. Limit: 20 searches per 10 seconds, 5 online searches per minute, in the browser. A website link pasted in the inventory panel is read by the brand website scan already listed (robots.txt, sitemap, shop pages; rules only, no AI); barcode search was taken out of the panel.
- 3 Dec 2026: Ingredient Curator Review queue has By product / By ingredient views, a search, and "Fill missing details" (owner). No new source: it uses the Curator look-up already listed (EU CosIng index, PubChem, reference table, name rules). It fills empty boxes only, never a risk level, and every entry stays waiting for review.
- 2 Dec 2026: Ingredient Curator "Import from URL" and "Search INCI database" in the Add / Edit window (owner). New row in A for reading which ingredient a link names (no page is fetched); search uses the BEAUTEE INCI list on the website and the CosIng Checker index for other names (existing rows). No paid API, no AI, no risk level set. The "Search and import" panels were removed from both pages; their sources stay in use elsewhere.
- 30 Nov 2026 (latest): every "Needs classification" ingredient was resolved in the live database by `tools/classifyIngredients.mjs` (owner QA). Functions from CosIng (CosIng Checker row, section A) or, when it has no exact entry, from the EU 2006 inventory (new row); identity checked in PubChem (CAS and INCI name must agree; existing row); CIR links taken from PubChem (new row); class from the function by the project table (new row). Nothing about risk is set. Entries no source identifies are marked `needsVerification`.
- 30 Nov 2026 (later): INCI parser in the Add Product form. Pasted labels are read with the batch and formula codes removed and the "May contain" group kept; each name is checked against the BEAUTEE INCI list (section A row extended, `_Shared/data/inciNames.json`) with a typo suggestion; label words rule in section C. No paid API and no network call: the CosIng Checker index was tried for this and answered with errors and 20-second waits on 30 Nov 2026, so it stays only in the Curator look-up.
- 30 Nov 2026: Quick fill scans a brand's whole website (section A row; robots.txt RFC 9309 and schema.org / sitemaps rows in section B). Pages are read by rules, not by Gemini; a single product link now tries the same rules first and uses Gemini only when they miss the name or the ingredients (and keeps the rules' result if Gemini fails). Products imported from a scan carry `source: "brand-site"`.
- 29 Nov 2026 (fifth): AI Smart Scan reads packs at any angle (ML Kit line angle row, section D; checked on Google's API reference) and stretches the contrast of flat pictures (section C). AR Try-On chooses part and texture from the product (section C); new optional `products.finish` field set on the website. No new outside service.
- 29 Nov 2026 (fourth): row for CosIng Checker (section A). It was already used by the Sources finder without a row; now the Curator look-up also fills Also Known As and Purpose from it, by itself when a new name is typed. Only an exact INCI name counts (an everyday name is matched through PubChem's other names); the risk level is never set from it.
- 29 Nov 2026 (third): shade colours from the brand's swatch pictures (`_Shared/swatchColour.js`: median colour of the middle of the picture, see-through and white pixels left out) and the browser's own screen colour picker (EyeDropper, Chrome and Edge). No new source: both read the same brand page; every such colour is marked Needs review.
- 29 Nov 2026 (later): row for "Fill from the brand's page" (section A): the brand's own product page as a source, read with the existing Gemini key. A value not printed on that page is dropped; shade colours only from colour codes on the page. Quick fill says whether the page is on the brand's saved official website.
- 29 Nov 2026: Add Product form reads a pasted ingredient label by itself (`_Shared/ingredientPaste.js`: headings, "May contain" lists, 1,2-Hexanediol, footnotes) and, on Save, adds the names the Curator does not know as Pending Curator entries using the existing PubChem row and the built-in rules (`draftIngredient.js`, as Search and import does). No new source; no risk level is set automatically.
- 28 Nov 2026: rows for GitHub Releases (app download) and qrcode-generator (already used by "Use my phone", now also the landing page QR).
- 25 Nov 2026 (later): studies from 2023 and earlier removed from sections E and G (owner's rule: 2024 or later). Laws and standards in section B stay.
- 25 Nov 2026: section G added (panel questions: batch upload, many websites, blocked bots, label reading, gaps). Paper not edited.
- 24 Nov 2026: created. Covers everything added up to app v0.98.5 and the website deploy of 24 Nov 2026, plus the Sensitive reactions work.
- 24 Nov 2026 (later): section E filled with 2023-or-later literature found by web search (titles and links only; full references still to be copied from each page); rows added for the Find my tone panel, the Find missing details button and the Sensitive reactions panel.
- 24 Nov 2026 (third): skin tone references added (and the finding that the six-tone list is the project's own); rows for the one-tone-list rule, the Android document picker and the file formats read by Import file.
- 24 Nov 2026 (fourth): row for the automatic ingredient list look-up of products that arrive without one (`api/product-list.js`).
- 24 Nov 2026 (fifth): the Ingredient Curator now writes ingredient details by itself (other names, chemical description, classification, purpose, flags) from PubChem, the CureSkin/BEAUTEE reference table and the built-in rules; no new source, no risk level set automatically (`autoDetails` in `adminIngredientCurator.js`).

## Used in the revised paper (25 November 2026), not listed above

APA entries as printed in the References of GlowUp_FinalPaper_REVISED_2026-11-25.

- Brzozowska, J. M. (2025). Baumann Skin Type Questionnaire (BSTQ): Creation and validation of the Polish language version – part one. Advances in Dermatology and Allergology, 42(2), 190–196. https://doi.org/10.5114/ada.2025.149544
- Chalupczak, N. V., & Lipner, S. R. (2025). Malassezia folliculitis: An underdiagnosed mimicker of acneiform eruptions. Journal of Fungi, 11(9), Article 662. https://doi.org/10.3390/jof11090662
- Cook, C. M., Howard, J. J., Rabbitt, L. R., Shuggi, I. M., Sirotin, Y. B., Tipton, J. L., & Vemury, A. R. (2024). Colorimetric skin tone scale for improved accuracy and reduced perceptual bias of human skin tone annotations [Preprint]. arXiv. https://arxiv.org/abs/2410.21005
- Kına, E. (2025). Real-time food allergen detection using OCR-enhanced machine learning techniques. PeerJ Computer Science, 11, Article e3338. https://doi.org/10.7717/peerj-cs.3338
- Leng, M., Qi, P., Li, R., Gong, F., & Wei, Z. (2025). Burden of immune-related skin diseases worldwide, 1991–2021: Insights and prediction from the Global Burden of Disease Study. Frontiers in Immunology, 16, Article 1668840. https://doi.org/10.3389/fimmu.2025.1668840
- Micheletto, V., Accardi, S., Fici, A., Piccoli, F., Rossi, C., Bilucaglia, M., Russo, V., & Zito, M. (2025). Enjoy it! Cosmetic try-on apps and augmented reality, the impact of enjoyment, informativeness and ease of use. Frontiers in Virtual Reality, 6, Article 1515937. https://doi.org/10.3389/frvir.2025.1515937
- Pandhi, D., Inamadar, A. C., Saraswat, A., De, A., Parthasaradhi, A., Chandrasekhar, B. S., Kohli, M., Shenoy, M., Rajagopalan, M., Banodkar, P., Panda, S., Poojary, S., Thakor, P., Shah, R., & Rayasam, S. (2025). Spectrum of sensitive skin in India: A collaborative expert position statement. Frontiers in Medicine, 12, Article 1625172. https://doi.org/10.3389/fmed.2025.1625172

## Added to the paper, 25 November 2026 (second round: new features)

Journal items and the NIST report were checked against Crossref, the preprint against arXiv, the NPC advisory against its PDF. The FDA portal and Open Beauty Facts entries are web pages that were not opened in this pass. Open each before the defense.

- Benthem de Grave, R., Bull, C. N., Monjardino de Souza Monteiro, D., Margariti, E., McMurchy, G., Hutchinson, J. W., & Smeddinck, J. D. (2024). Smartphone apps for food purchase choices: Scoping review of designs, opportunities, and challenges. Journal of Medical Internet Research, 26, Article e45904. https://doi.org/10.2196/45904
- Çiftlikçi, M. S., Çakmak, Y., Kalaycı, T. A., Abut, F., Akay, M. F., & Kızıldağ, M. (2025). A new large language model for attribute extraction in e-commerce product categorization. Electronics, 14(10), Article 1930. https://doi.org/10.3390/electronics14101930
- Food and Drug Administration Philippines. (n.d.). FDA verification portal. https://verification.fda.gov.ph/
- Kyyrö, E., & Fränti, P. (2026). Using the consistency of LLM for better attribute value extraction. Applied Computing and Intelligence, 6(2), 173–185. https://doi.org/10.3934/aci.2026010
- Liu, A. (2026). Accuracy and reliability of large language models in cosmetic chemistry and skin health: A benchmarking study [Preprint]. arXiv. https://arxiv.org/abs/2608.14631
- Marques, P., Váz, P., Silva, J., Martins, P., & Abbasi, M. (2025). Real-time gesture-based hand landmark detection for optimized mobile photo capture and synchronization. Electronics, 14(4), Article 704. https://doi.org/10.3390/electronics14040704
- National Privacy Commission. (2024). Guidelines on child-oriented transparency (NPC Advisory No. 2024-03). https://privacy.gov.ph/wp-content/uploads/2024/12/Advisory-2024.12.17-Guidelines-on-Child-Oriented-Transparency-w-SGD.pdf
- Open Food Facts. (n.d.). Open Beauty Facts. https://wiki.openfoodfacts.org/Open_Beauty_Facts
- Temoshok, D., Fenton, J. L., Choong, Y.-Y., Lefkovitz, N., Regenscheid, A., Galluzzo, R., & Richer, J. P. (2025). Digital identity guidelines: Authentication and authenticator management (NIST Special Publication 800-63B-4). National Institute of Standards and Technology. https://doi.org/10.6028/NIST.SP.800-63B-4

## Added to the paper, 25 November 2026 (third round: replacing pre-2024 and unverifiable references)

These replaced Adawiyah; An et al. (2023); Kim & Lee (2022); Patel & Shah (2021); Gulati et al. (2023); Syu et al. (2023); Velasco et al. (2023) and the 2021 to 2023 FDA items. Journal and conference items were checked against Crossref, the preprint against arXiv. The FDA circular title and address are as a web search returned them; the page refused the automated fetch and must be opened by hand. Diloy et al. (2023, MakeApp) stays: no local replacement of 2024 or later was found.

- Food and Drug Administration Philippines. (2024). FDA Circular No. 2024-005: Updates and amendments to the ASEAN Cosmetic Directive (ACD) as adopted during the 38th ASEAN Cosmetic Committee (ACC) meeting and its related meetings. https://www.fda.gov.ph/fda-circular-no-2024-0005-updates-and-amendments-to-the-asean-cosmetic-directive-acd-as-adopted-during-the-38th-asean-cosmetic-committee-acc-meeting-and-its-related-meetings/
- Lanitha, B., R, A., V R, J., P P, P., & P, S. (2026). A smart virtual makeup try-on and recommender system using artificial intelligence and augmented reality. In 2026 International Conference on Intelligent Processing, Hardware, Electronics, and Radio Systems (CIPHER) (pp. 1–6). IEEE. https://doi.org/10.1109/cipher70417.2026.11523751
- Liu, H.-I., Galindo, M., Xie, H., Wong, L.-K., Shuai, H.-H., Li, Y.-H., & Cheng, W.-H. (2024). Lightweight deep learning for resource-constrained environments: A survey [Preprint]. arXiv. https://arxiv.org/abs/2404.07236
- Nirupama, & Virupakshappa. (2024). MobileNet-V2: An enhanced skin disease classification by attention and multi-scale features. Journal of Imaging Informatics in Medicine, 38(3), 1734–1754. https://doi.org/10.1007/s10278-024-01271-y
- Supe, A. S., Agaskar, V. A., Mestry, R. R., & Rokade, K. B. (2025). DermaTech: Skincare product recommendation system based on machine learning and deep learning. Cureus Journal of Computer Science. https://doi.org/10.7759/s44389-025-03706-1
- Torthienchai, N., & Chuaikaew, K. (2025). The influence of artificial intelligence in product recommendation systems and brand value on consumer purchase intention on marketplace e-commerce platforms. International Journal of Innovative Research and Scientific Studies, 8(6), 2549–2556. https://doi.org/10.53894/ijirss.v8i6.10138
- Vinutha, M., Dayananda, R. B., & Kamath, A. (2024). Personalized skincare product recommendation system using content-based machine learning. In 2024 4th International Conference on Intelligent Technologies (CONIT) (pp. 1–6). IEEE. https://doi.org/10.1109/conit61985.2024.10626458

## Reference check, 25 November 2026 (links of four references)

- Added (replaces Thakur): Hasibuan, D. A. F. (2025). The impact of perceived usefulness, convenience, and perceived augmentation on purchase intention: A study of virtual try-on for cosmetic products. Journal The Winners, 26(2), 133–146. https://doi.org/10.21512/tw.v26i2.13634 (journal page and Crossref record read; abstract only).
- Removed: Thakur (2024), JETIR2311461. The link holds another paper (Vaidya et al., "Cosmetic Consumption Amongst the Youth In India", November 2023).
- Removed, no replacement: Santiago-Rivera (2025). No trace of the article or journal in web search or Crossref; the link was only the Watsons home page (HTTP 403 to automated fetch).
- Corrected: Gallardo et al. (2024) is in Isabela State University Linker: Journal of Engineering, Computing and Technology, 1(1), 108–114. The study classifies skin and non-skin samples, not skin tones. https://ejournals.ph/article.php?id=30971
- Confirmed: Nguyen & Akter (2025), abstract and index record only. https://ideas.repec.org/a/bfy/oajhmn/v11y2025i1p26-35id2621.html

## Quick fill skin decisions (26 November 2026)

Pages below were opened and read on 26 November 2026. A page supports that the substance is an allergen or irritant. Which GlowUp skin types
and conditions a rule then ticks is GlowUp's own mapping, not dermatologist-validated, and not every ticked row is named on the page.

| Rule or data | Page | What it supports | Used in |
|---|---|---|---|
| Fragrance | https://dermnetnz.org/topics/fragrance-allergy | Fragrance allergy is an allergic contact dermatitis | `_Shared/ingredientFit.js` |
| Parabens | https://dermnetnz.org/topics/contact-reactions-to-cosmetics | Lists parabens among preservatives causing cosmetic reactions | same |
| Sulfates (detergents as irritants) | https://dermnetnz.org/topics/irritant-contact-dermatitis | Soaps and detergents are common irritants. Studies on SLS in atopic skin disagree | same |
| Formaldehyde and releasers | https://dermnetnz.org/topics/formaldehyde-allergy | Formaldehyde is a sensitiser and irritant | same |
| Lanolin | https://dermnetnz.org/topics/contact-reactions-to-lanolin | Lanolin contact allergy. Does not support the acne or oily-skin ticks | same |
| Essential oils | https://dermnetnz.org/topics/allergic-contact-dermatitis-to-essential-oils | Allergic contact dermatitis to essential oils | same |
| Isothiazolinones | https://dermnetnz.org/topics/methylisothiazolinone-allergy | Methylisothiazolinone allergy | same |
| Alcohol and rosacea | https://www.rosacea.org/patients/skincare | Patient survey: alcohol 66 percent, fragrance 30, menthol 21 named as irritants | same |
| Menthol, camphor and rosacea | https://www.aad.org/public/diseases/rosacea/triggers/tips | Lists alcohol, camphor, fragrance and menthol | same |
| Nut-derived oils | no page read | Allergen tag by botanical name only | same |
| Pore-clogging esters and butters | no medical page read | The app says "no source page for this rule yet"; the CureSkin rating above covers listed names | same |
| Skin hazard codes H315 (irritation) and H317 (allergic skin reaction) | PubChem PUG View "GHS Classification" (ECHA C&L notifications), https://pubchem.ncbi.nlm.nih.gov | Self-reported hazard of the pure substance, not of the amount in make-up. GlowUp uses a code at 50 percent of notifiers or more. H315 ticks Sensitive and irritant contact dermatitis; H317 ticks Sensitive and allergic contact dermatitis (GlowUp's mapping) | `_Shared/fitReasons.js` (website Quick fill) |
| Page-load AI flag search switched off | `api/ingredient-fit.js` no longer called by the Ingredient Curator | No daily AI search used for skin flags | `_Admin_Ingredient_Curator` |


## Redesign plan build (27 November 2026)

| What | Source or rule | Where | Checked |
|---|---|---|---|
| One-click Search and import: find the product, read its list, match with the Curator, apply the rules | No new source. It chains the sources already listed in A: FDA Philippines list, Open Beauty Facts, UPCitemdb, PubChem (names and H315/H317 hazard codes), CureSkin and BEAUTEE tables, GlowUp's name rules | `_Shared/importChain.js`, `_Admin_Brand_Inventory/searchImport.js` | Project record |
| Three results per ingredient: Flagged (an allergen family, a skin type caution or a caution/harmful risk level), No rule matched (identified, nothing matched; never called safe), Not identified (no Curator entry and no PubChem page) | Project rule: fixed rules with sources decide, not AI; the same input gives the same answer | `_Shared/importChain.js` (judgeEntry); app wording in `StatusPillView`, `IngredientRowView`, `ProductAnalysisEngine` | Project record |
| User words on the result: Avoid (declared allergy), Caution (skin type or reaction rule), Neutral, Not checked; "A guide for buying decisions. Not medical advice." replaces "Consult a dermatologist for the best treatment." | Project rule (redesign plan, 27 Nov 2026): cautions only, no treatment advice | `ProductScope.DermatologistLine`, `ProductScope.CurrentWording` | Project record |
| Send for Review reports: barcode, brand, product name, ingredient text read on the phone, note; text only | Text read with Google ML Kit text recognition and barcode scanning on the phone (already used by AI Smart Scan); stored in `supportReports` with category "New product" | App `Scripts/Review/SendForReviewController.cs`; rules `firestore.rules` (supportReports) | Project record |
| Chronic skin conditions removed from onboarding and the website | Owner decision, 27 Nov 2026: no basis or use in the application. Saved values are ignored by the app and kept unchanged in the database | App Step 2, Step 5, account panel, Settings; website ingredient form, user view, suggestions | Project record. NOTE for the paper: Objective 3 names skin conditions; the paper text must be checked against this decision |
- 3 Dec 2026: products have an "Other names" box; the app also reads those names from the pack. Rule (owner): a blank Finish becomes Matte when the product name has the word "matte" and no other texture word (website `importFormat.js` finishOf, app `ProductFinish.Of`). No outside source.
- 4 Dec 2026: Send for Review camera controls. Auto focus on/off uses Unity's `WebCamTexture.autoFocusPoint` (already used by the AI Smart Scan focus lock). Auto brightness on/off and "measure the light where tapped" use the Android camera API `android.hardware.camera2.CaptureRequest` keys `CONTROL_AE_LOCK` and `CONTROL_AE_REGIONS` (with `CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE`, `CONTROL_MAX_REGIONS_AE`, `SENSOR_INFO_ACTIVE_ARRAY_SIZE`), checked by compiling against the Android SDK `android-34/android.jar` that ships with Unity 2022.3.62f3; no outside service. App `Scripts/Scan/CameraExposureControl.cs`, `Plugins/Android/GlowUpTorch.java`. Not yet tested on a phone.
- 4 Dec 2026: real-time on the website and in the app stays Firestore live listeners (`onSnapshot` / `Listen`), no WebSocket server: Vercel functions cannot keep a connection open and the project uses free tiers only. Importing a user's "New product" report now also writes a note to that user's `users/{uid}/notifications` (website `searchImport.js`).
