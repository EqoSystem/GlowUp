// node tests/brandCrawl.test.mjs  -  Quick fill's brand website scan (api/_brandCrawl.js + discover/readPages in
// api/official-page.js). No network: robots.txt, sitemaps and pages are written here, shaped like the real
// Maybelline Philippines site (30 Nov 2026) and a Shopify shop.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const crawl = require("../api/_brandCrawl.js");
const { discover, readPages } = require("../api/official-page.js").helpers;

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };

// ---------- robots.txt ----------
const ROBOTS = `User-agent: *
Disallow: /en$
Disallow: *q=*
Disallow: /en-ph/*
Disallow: */api/*
Allow: /en-ph/open-page
Sitemap: https://www.brand.example/sitemap.xml

User-agent: BadBot
Disallow: /`;
const robots = crawl.parseRobots(ROBOTS);
ok(robots.sitemaps.length === 1 && robots.sitemaps[0] === "https://www.brand.example/sitemap.xml", "the sitemap named in robots.txt");
ok(crawl.robotsAllows(robots, "/all-products/lip-makeup/lipstick/x"), "a product page is allowed");
ok(!crawl.robotsAllows(robots, "/en-ph/anything"), "Disallow: /en-ph/* closes that part");
ok(!crawl.robotsAllows(robots, "/search?q=lip"), "Disallow: *q=* closes a search");
ok(!crawl.robotsAllows(robots, "/en") && crawl.robotsAllows(robots, "/en-gb"), "$ ends the pattern");
ok(crawl.robotsAllows(robots, "/en-ph/open-page"), "the longer Allow wins");
ok(!crawl.robotsAllows(crawl.parseRobots("User-agent: *\nDisallow: /"), "/anything"), "a site closed to all robots");
ok(crawl.robotsAllows(crawl.parseRobots(""), "/x"), "no robots.txt asks nothing");
ok(!crawl.robotsAllows(crawl.parseRobots("User-agent: GlowUpAdmin\nDisallow: /shop\n\nUser-agent: *\nDisallow:"), "/shop/x"), "a group for our own robot name wins over *");

// ---------- sitemaps and which addresses are products ----------
const SITEMAP = `<?xml version="1.0"?><urlset>${[
    "/", "/about-us", "/all-products", "/all-products/eye-makeup", "/all-products/eye-makeup/brow",
    "/all-products/eye-makeup/brow/build-a-brow", "/all-products/eye-makeup/brow/superlock",
    "/all-products/eye-makeup/eye-liner/hyper-sharp-tip", "/all-products/face-makeup/blush", "/all-products/face-makeup/blush/fit-me-blush",
    "/makeup-tips/eye-makeup-tutorials/how-to-fill-in-brows", "/virtual-beauty-studio/foundation-finder", "/faq", "/media/pack.jpg"
].map((p) => `<url><loc>https://www.brand.example${p}</loc></url>`).join("")}<url><loc>https://other.example/all-products/x/y</loc></url></urlset>`;
const read = crawl.sitemapLocs(SITEMAP);
ok(!read.index && read.locs.length === 15, "15 addresses in the sitemap");
ok(crawl.sitemapLocs(`<sitemapindex><sitemap><loc><![CDATA[https://s.example/sitemap_products_1.xml?a=1&amp;b=2]]></loc></sitemap></sitemapindex>`).index, "an index of sitemaps");
ok(crawl.sitemapLocs(`<sitemapindex><sitemap><loc>https://s.example/a.xml?a=1&amp;b=2</loc></sitemap></sitemapindex>`).locs[0] === "https://s.example/a.xml?a=1&b=2", "&amp; decoded");
ok(crawl.sitemapRank("https://s.example/sitemap_products_1.xml") < crawl.sitemapRank("https://s.example/sitemap_blogs_1.xml"), "product sitemaps first");
const picked = crawl.pickProductUrls(read.locs, "https://www.brand.example/").map((u) => u.replace("https://www.brand.example", ""));
ok(JSON.stringify(picked) === JSON.stringify(["/all-products/eye-makeup/brow/build-a-brow", "/all-products/eye-makeup/brow/superlock", "/all-products/eye-makeup/eye-liner/hyper-sharp-tip", "/all-products/face-makeup/blush/fit-me-blush"]),
    "only the product pages: no categories, tutorials, try-on pages, files or other sites (an eyeliner named '-tip' stays): " + JSON.stringify(picked));
const shopify = crawl.pickProductUrls(["https://shop.example/products/velvet-tint", "https://shop.example/collections/lips", "https://shop.example/pages/about", "https://shop.example/products/velvet-tint/"], "https://shop.example");
ok(JSON.stringify(shopify) === JSON.stringify(["https://shop.example/products/velvet-tint"]), "a Shopify shop: /products/ pages, once each");

// ---------- links of a page (sites without a sitemap) ----------
const links = crawl.linksOf(`<a href="/collections/lips?page=2&sort=x">2</a><a href='/products/a#top'>A</a><a href="https://evil.example/x">x</a><a href="/img/a.png">p</a><a href="mailto:a@b.c">m</a>`, "https://shop.example/collections/lips");
ok(JSON.stringify(links) === JSON.stringify(["https://shop.example/collections/lips?page=2", "https://shop.example/products/a"]), "same-site links, page number kept: " + JSON.stringify(links));
ok(crawl.listingLinks(links).length === 1 && crawl.listingLinks(links)[0].endsWith("?page=2"), "the next page is a listing page");

// ---------- the ingredient statement ----------
const MNY = "2056730 - INGREDIENTS: AQUA / WATER / EAU • VP/VA COPOLYMER • ALCOHOL (F.I.L. N70023606/1).G2056968 - INGREDIENTS: AQUA / WATER / EAU • GLYCERIN • TRIISOPROPANOLAMINE ? [+/- MAY CONTAIN: CI 77266 [NANO] / BLACK 2 • CI 16035 / RED 40]. (F.I.L. N70025296/1).";
const tidy = crawl.tidyStatement(MNY);
ok(tidy === "AQUA / WATER / EAU • VP/VA COPOLYMER • ALCOHOL • AQUA / WATER / EAU • GLYCERIN • TRIISOPROPANOLAMINE • +/- MAY CONTAIN: CI 77266 (NANO) / BLACK 2 • CI 16035 / RED 40", "codes and brackets removed, both parts and the colourants kept: " + tidy);
ok(crawl.tidyStatement("Ingredients: Aqua, Glycerin, Mica.") === "Aqua, Glycerin, Mica", "a plain statement");
// 4 Dec 2026 (Maybelline US, Fit Me Matte + Poreless): a "Key Ingredients" blurb before the list, a batch code with no dash,
// and the formula code without brackets
const US = "Key Ingredients: Blurring Micro-Powders (silica): absorb oil. Fragrance-Free, Oil-Free: formulated for sensitive skin. Full Ingredient List: G853331 INGREDIENTS: AQUA / WATER / EAU CYCLOHEXASILOXANE GLYCERIN [+/- MAY CONTAIN / PEUT CONTENIR CI 77891 / TITANIUM DIOXIDE ] F.I.L. D166390/3";
const usTidy = crawl.tidyStatement(US);
ok(usTidy.startsWith("AQUA / WATER / EAU CYCLOHEXASILOXANE GLYCERIN") && !/Key|Blurring|Fragrance-Free|G853331|D166390/.test(usTidy), "blurb, batch code and formula code removed: " + usTidy);
ok(crawl.tidyStatement("Key ingredients: Hyaluronic acid and vitamin E for glow.") === "", "a blurb alone is not an ingredient statement");
ok(crawl.shadeOf("01-Soft Brown").code === "01" && crawl.shadeOf("130 BUFF BEIGE").code === "130" && crawl.shadeOf("N20 Warm").code === "N20" && crawl.shadeOf("BLACK").code === "", "shade numbers");

// ---------- one product page ----------
const PRODUCT = `<html><head><title>Build A Brow</title><meta property="og:site_name" content="Maybelline New York">
<meta property="og:image" content="https://www.brand.example/about-us/og_image.jpg">
<script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[{"position":1,"name":"Home"},{"position":2,"name":"Shop all"},{"position":3,"name":"Eyes"},{"position":4,"name":"Brow"},{"position":5,"name":"Build-A-Brow"}]}</script>
<script type="application/ld+json">{"@type":"Product","name":"Build A Brow","image":["https://www.brand.example/-/media/build-a-brow-packshot.png"],"brand":{"@type":"Brand","name":"Maybelline"},
"additionalProperty":[{"name":"Benefits","value":"2-in-1 brow pen + sealing gel."},{"name":"Ingredients","value":${JSON.stringify(MNY)}}]}</script></head><body>
<span class="shade-selector__item-name">01-Soft Brown</span><span class="shade-selector__tooltip">01-Soft Brown</span>
<span class="shade-selector__item-name">03-Neutral</span><span class="shade-selector__item-name">Build A Brow</span></body></html>`;
const page = crawl.readProductPage(PRODUCT, "https://www.brand.example/all-products/eye-makeup/brow/build-a-brow");
ok(page.isProduct && page.name === "Build A Brow" && page.brand === "Maybelline", "name and brand from the product record");
ok(page.category === "Brow" && page.path === "Shop all > Eyes > Brow", "category from the breadcrumb: " + page.category + " / " + page.path);
ok(page.imageUrl === "https://www.brand.example/-/media/build-a-brow-packshot.png", "the product's own picture, not the site's share picture");
ok(page.description === "2-in-1 brow pen + sealing gel.", "the description");
ok(page.ingredientsText === tidy, "the statement from the product record, tidied");
ok(JSON.stringify(page.shades.map((s) => [s.name, s.code])) === JSON.stringify([["01-Soft Brown", "01"], ["03-Neutral", "03"]]), "shades from the picker, once each, the product's own name dropped: " + JSON.stringify(page.shades));
ok(page.shades.every((s) => s.hex === ""), "no colour is invented for a shade the page shows without one");

// a picker that prints each shade's colour (Maybelline's lip pages): the colour in the same item, never the neighbour's
const PICKER = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Superstay Vinyl Ink"}</script></head><body style="background:#FFFFFF">
<li><span class="shade-selector__item-color"><svg><circle style="fill: #914B4B"/></svg></span><span class="shade-selector__tooltip">CHEEKY</span><span class="shade-selector__item-name">CHEEKY</span></li>
<li><span class="shade-selector__item-color"></span><span class="shade-selector__item-name">COY</span></li>
<li><span class="shade-selector__item-color"><svg><circle style="fill:#c33"/></svg></span><span class="shade-selector__item-name">RED-HOT</span></li></body></html>`;
const picker = crawl.readProductPage(PICKER, "https://www.brand.example/all-products/lip-makeup/liquid-lipstick/superstay-vinyl-ink");
ok(JSON.stringify(picker.shades.map((s) => [s.name, s.hex])) === JSON.stringify([["CHEEKY", "#914B4B"], ["COY", ""], ["RED-HOT", "#CC3333"]]),
    "printed colours paired with their own shade, none for a shade without one, not the page background: " + JSON.stringify(picker.shades));

const CATEGORY = `<html><head><title>Lip Makeup</title><script type="application/ld+json">{"@type":"ItemList","itemListElement":[]}</script></head><body><h1>Lip Makeup</h1><p>Find your shade.</p></body></html>`;
ok(!crawl.readProductPage(CATEGORY, "https://www.brand.example/all-products/lip-makeup").isProduct, "a category page is not a product");

const PRINTED = `<html><head><title>Velvet Tint | Glow</title><meta property="og:type" content="product"></head><body><h1>Velvet Tint</h1></body></html>`;
const printed = crawl.readProductPage(PRINTED, "https://glow.example/lip/velvet-tint", { colours: [{ name: "Rose", hex: "#AA3344" }], swatches: [], text: "Velvet Tint\nIngredients: Aqua, Glycerin, Mica, CI 15850.\nShipping" });
ok(printed.isProduct && printed.name === "Velvet Tint" && printed.ingredientsText === "Aqua, Glycerin, Mica, CI 15850", "a page without a product record: printed statement and title: " + JSON.stringify(printed));

const shop = crawl.fromShopify({ title: "Velvet Tint", vendor: "Glow", type: "Lip tint", description: "<p>Soft <b>matte</b></p>", options: [{ name: "Shade" }],
    variants: [{ option1: "01 Rose" }, { option1: "02 Plum" }, { option1: "01 Rose" }], featured_image: "//cdn.shopify.com/s/files/tint.jpg" });
ok(shop.name === "Velvet Tint" && shop.brand === "Glow" && shop.category === "Lip tint" && shop.description === "Soft matte", "Shopify record");
ok(shop.imageUrl === "https://cdn.shopify.com/s/files/tint.jpg" && shop.shades.length === 2 && shop.shades[0].code === "01", "Shopify picture and shades");
ok(crawl.fromShopify({ title: "One", variants: [{ title: "Default Title" }] }).shades.length === 0, "Shopify's 'Default Title' is not a shade");

// ---------- the whole scan, against a fake site (no network) ----------
const SITE = {
    "https://www.brand.example/": `<html><head><title>Brand</title></head><body><a href="/all-products">Shop</a></body></html>`,
    "https://www.brand.example/robots.txt": ROBOTS.replace("Disallow: */api/*", "Disallow: */api/*\nDisallow: /all-products/eye-makeup/brow/superlock"),
    "https://www.brand.example/sitemap.xml": SITEMAP,
    "https://www.brand.example/all-products/eye-makeup/brow/build-a-brow": PRODUCT,
    "https://www.brand.example/all-products/face-makeup/blush/fit-me-blush": PRODUCT.replace(/Build A Brow/g, "Fit Me Blush"),
    "https://www.brand.example/all-products/eye-makeup/eye-liner/hyper-sharp-tip": CATEGORY
};
const asked = [];
const fakeFetch = async (url) => {
    asked.push(url);
    const body = SITE[url];
    return body === undefined ? { status: 404, ok: false, headers: { get: () => null } } : { status: 200, ok: true, headers: { get: () => null }, text: async () => body };
};
const publicDns = async () => [{ address: "93.184.216.34", family: 4 }];
const found = await discover("https://www.brand.example/", { fetcher: fakeFetch, lookup: publicDns });
ok(found.ok && found.via === "sitemap" && found.products.length === 3 && found.robotsBlocked === 1, "discover: 3 product pages from the sitemap, 1 closed by robots.txt: " + JSON.stringify(found));
ok(!asked.some((u) => u.endsWith("/superlock")), "a page robots.txt closes is never fetched");
const results = await readPages(found.products, { fetcher: fakeFetch, lookup: publicDns });
ok(results.filter((r) => r.ok).length === 2 && results.find((r) => !r.ok).why === "not-product", "two products read, the category page reported, nothing stops: " + JSON.stringify(results.map((r) => r.why || r.name)));
const missing = await readPages(["https://www.brand.example/all-products/gone/x"], { fetcher: fakeFetch, lookup: publicDns });
ok(missing[0].ok === false && missing[0].why === "dead", "a removed page (404) is reported as failed");
const privateDns = async () => [{ address: "10.0.0.5", family: 4 }];
const inside = await discover("https://intranet.example/", { fetcher: fakeFetch, lookup: privateDns });
ok(!inside.ok && inside.why === "private", "a private or internal address is refused before anything is asked");
const closed = await discover("https://closed.example/", { lookup: publicDns, fetcher: async (url) => url.endsWith("robots.txt")
    ? { status: 200, ok: true, headers: { get: () => null }, text: async () => "User-agent: *\nDisallow: /" }
    : { status: 200, ok: true, headers: { get: () => null }, text: async () => "<html></html>" } });
ok(!closed.ok && closed.why === "robots", "a site closed to robots is not scanned");

// ---------- 4 Dec 2026 (owner PDF): maybelline.com product page shapes ----------
{
    const LIST = "AQUA / WATER, DIMETHICONE, ISODODECANE, ALCOHOL DENAT., BIS- PEG/PPG-14/14 DIMETHICONE, GLYCERIN, [+/- MAY CONTAIN CI 77891 / TITANIUM DIOXIDE, CI 77491, MICA";
    const ld = (o) => '<script type="application/ld+json">' + JSON.stringify(o) + "</script>";
    // two product records: a stub first, the full one (brand, offers, ingredient property) second
    const two = "<html><head><title>Super Stay Lumi-Matte | Maybelline</title>"
        + ld({ "@context": "https://schema.org", "@type": "Product", name: "Super Stay Lumi-Matte", isSimilarTo: [] })
        + ld({ "@context": "https://schema.org", "@type": "Product", name: "Super Stay Lumi-Matte", brand: { "@type": "Brand", name: "Maybelline" }, offers: { price: "15.99" },
            additionalProperty: [{ "@type": "PropertyValue", name: "Benefits", value: "Up to 30-hour wear" }, { "@type": "PropertyValue", name: "Ingredients", value: LIST }] })
        + "</head><body></body></html>";
    const r = crawl.readProductPage(two, "https://www.maybelline.com/face-makeup/foundation-makeup/super-stay-lumi-matte-foundation?variant=128");
    ok(/^AQUA \/ WATER, DIMETHICONE/.test(r.ingredientsText) && /MICA$/.test(r.ingredientsText), "the ingredient property of the second product record is read (" + r.ingredientsText.slice(0, 40) + ")");
    ok(r.brand === "Maybelline" && r.name === "Super Stay Lumi-Matte", "name and brand come from the fullest record");

    // an accordion that names its section only in an attribute; the visible text has the list without a heading
    const accordion = (open) => "<html><head><title>Lip Cream</title>" + ld({ "@type": "Product", name: "Lip Cream" }) + "</head><body>"
        + '<div class="key-ingredients"><p>Hyaluronic acid, vitamin E, shea butter, jojoba oil, rose oil and more</p></div>'
        + open + "<p>" + LIST + "</p></accordion-item></body></html>";
    const { pageParts } = require("../api/official-page.js").helpers;
    const readWith = (html) => crawl.readProductPage(html, "https://brand.example/p/lip-cream", pageParts(html, "https://brand.example/p/lip-cream")).ingredientsText;
    ok(/^AQUA \/ WATER/.test(readWith(accordion('<accordion-item showtext="Ingredients" hidetext="Ingredients">'))), "an accordion titled by its showtext attribute is read");
    ok(/^AQUA \/ WATER/.test(readWith(accordion('<accordion-item aria-label="Full ingredient list">'))), "an aria-label title is read");
    ok(/^AQUA \/ WATER/.test(readWith(accordion('<accordion-item id="tab-ingredients">'))), "an id like tab-ingredients is read");
    ok(!/Hyaluronic/i.test(readWith(accordion('<accordion-item id="tab-ingredients">'))), "the Key Ingredients blurb is not taken for the list");
    // a <details> or tab whose visible title is just "Ingredients", no colon
    const details = "<html><head>" + ld({ "@type": "Product", name: "Blush" }) + "</head><body><details><summary>Ingredients</summary><p>" + LIST + "</p></details></body></html>";
    ok(/^AQUA \/ WATER/.test(readWith(details)), "a <details> titled Ingredients (no colon) is read");
    // a page with no list: nothing is made up
    const none = "<html><head>" + ld({ "@type": "Product", name: "Blush" }) + '</head><body><div id="ingredients-tab"><p>See the pack.</p></div><a title="Ingredient glossary">Glossary</a><p>Soft, buildable, blendable, long-wearing, radiant colour.</p></body></html>';
    ok(readWith(none) === "", "a page without a list gives no list (" + readWith(none) + ")");
    // Rare Beauty's shape: a sales sentence with commas, then one list per shade: never a sentence, never a guessed shade
    const perShade = "<html><head>" + ld({ "@type": "Product", name: "Soft Pinch Liquid Blush" }) + '</head><body><aside class="modal modal--ingredients"><h2>Full Ingredients</h2>'
        + "<p>Made with our Botanical Blend of lotus, gardenia, and white water lily to help soothe, calm, and nourish skin.</p>"
        + "<p>GRACE:</p><p>Isododecane, Silica, Dimethicone, Methyl Trimethicone, Mica, Tocopherol</p><p>BLISS:</p><p>Isododecane, Silica, Dimethicone, Mica, Diphenyl Dimethicone, CI 77491</p></aside></body></html>";
    ok(readWith(perShade) === "", "a sales sentence or one shade picked from several is not taken (" + readWith(perShade) + ")");
    const oneShade = perShade.replace(/<p>BLISS:<\/p><p>[^<]*<\/p>/, "");
    ok(/^Isododecane, Silica/.test(readWith(oneShade)), "the single list after the sales sentence is read (" + readWith(oneShade).slice(0, 30) + ")");
    ok(!crawl.looksLikeList("Made with our Botanical Blend of lotus, gardenia, and white water lily to help soothe, calm, and nourish skin.") && crawl.looksLikeList(LIST), "a sentence is not a list; a list is");
}

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
