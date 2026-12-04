// Brand website crawl for Quick fill (30 Nov 2026, owner QA): an admin pastes a brand's OWN website (for example
// https://www.maybelline.com.ph/) and gets that site's make-up products as a list to review and import.
// Used by api/official-page.js (the file name starts with "_", so Vercel does not make it a function of its own).
//
// How it works, and why it stays honest:
//   1. robots.txt is read first and obeyed (RFC 9309): a page the site asks robots not to open is reported, never fetched.
//   2. Product pages are found in the site's sitemap(s); a site without one is walked from its home page through its
//      shop / category pages (and their "next page" links), a limited number of pages.
//   3. Each product page is read by RULES, not by an AI: the page's own product record (JSON-LD "Product", which shops
//      publish for search engines), its breadcrumb trail, its shade picker and its printed ingredient statement.
//      Nothing is written that is not on the page. Gemini is not used here (it stays for ONE link, where it is checked).
//   4. Everything here is pure (no network): official-page.js fetches with its safe fetcher (https only, public addresses
//      only, every redirect checked) and hands the text in. Tested in tests/brandCrawl.test.mjs.

const MAX_PRODUCTS = 300, MAX_SHADES = 100, MAX_STATEMENT = 6000;

const decode = (text) => String(text || "")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; })
    .replace(/&#(\d+);/g, (m, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; })
    .replace(/&bull;/gi, "•").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, "\"").replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
const clean = (v, n) => decode(String(v == null ? "" : v)).replace(/<[^>]*>/g, " ").replace(/[\x00-\x1f<>`]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

// ---------- robots.txt ----------
/** { groups: [{ agents, rules: [{ allow, path }] }], sitemaps: [] } */
function parseRobots(text) {
    const groups = [], sitemaps = [];
    let current = null, lastWasAgent = false;
    String(text || "").split(/\r?\n/).forEach((line) => {
        const bare = line.replace(/#.*$/, "").trim();
        const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(bare);
        if (!m) return;
        const field = m[1].toLowerCase(), value = m[2].trim();
        if (field === "sitemap") { if (/^https?:\/\//i.test(value)) sitemaps.push(value); return; }
        if (field === "user-agent") {
            if (!current || !lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
            current.agents.push(value.toLowerCase());
            lastWasAgent = true;
            return;
        }
        lastWasAgent = false;
        if (!current) return;
        if ((field === "allow" || field === "disallow") && value) current.rules.push({ allow: field === "allow", path: value });
    });
    return { groups, sitemaps };
}

const patternOf = (path) => new RegExp("^" + path.replace(/[.+?^${}()|[\]\\]/g, (c) => (c === "$" ? "$" : "\\" + c)).replace(/\*/g, ".*").replace(/\\\$$/, "$"));

/** May "path?query" be fetched? The group for our agent, else "*"; the longest matching rule wins, Allow on a tie. */
function robotsAllows(robots, pathAndQuery, agent = "glowupadmin") {
    if (!robots || !robots.groups.length) return true;
    const mine = robots.groups.filter((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
    const group = mine.length ? mine : robots.groups.filter((g) => g.agents.includes("*"));
    let best = null;
    group.forEach((g) => g.rules.forEach((rule) => {
        let re;
        const path = rule.path.startsWith("/") || rule.path.startsWith("*") ? rule.path : "/" + rule.path;
        try { re = patternOf(path); } catch (error) { return; }
        if (!re.test(pathAndQuery)) return;
        if (!best || path.length > best.length || (path.length === best.length && rule.allow)) best = { length: path.length, allow: rule.allow };
    }));
    return best ? best.allow : true;
}

// ---------- sitemaps ----------
/** { index: true when it lists other sitemaps, locs: [addresses] } */
function sitemapLocs(xml) {
    const text = String(xml || "");
    const locs = [];
    text.replace(/<loc>\s*(?:<!\[CDATA\[)?\s*([\s\S]*?)\s*(?:\]\]>)?\s*<\/loc>/gi, (m, loc) => { locs.push(decode(loc).trim()); return ""; });
    return { index: /<sitemapindex[\s>]/i.test(text), locs };
}

// a child sitemap about products comes first (Shopify: sitemap_products_1.xml); blog / page / image sitemaps last
// (the word "sitemap" itself is left out first: it contains "item")
const sitemapRank = (url) => { const u = String(url).replace(/sitemap/gi, ""); return /product|catalog|shop|item/i.test(u) ? 0 : /blog|article|post|page|image|video|news|store|location/i.test(u) ? 2 : 1; };

// ---------- which addresses are product pages ----------
const NOT_PRODUCT = /(^|[\/-])(blogs?|(?:make-?up|beauty)-tips|tutorials?|articles?|news|about(-us)?|faqs?|contact(-us)?|privacy|terms|policy|policies|careers?|stores?|store-locator|locator|help|account|login|register|cart|checkout|search|sitemap|press|stor(y|ies)|virtual-[a-z-]*|try-on|finder|quiz|landing|pages?|trends?|promos?|events?|campaigns?|make-up-make-change|safety-promise|wishlist|gift-cards?)([\/-]|$)/i;
const FILE = /\.(jpe?g|png|gif|webp|svg|pdf|xml|txt|json|js|css|mp4|zip)$/i;
const PRODUCT_SEGMENT = /^(products?|all-products|shop|shop-all|p|item|items)$/i;

const pathParts = (url) => { try { return new URL(url).pathname.split("/").filter(Boolean); } catch (error) { return []; } };
const sameHost = (url, host) => { try { const h = new URL(url).hostname.toLowerCase(); return h === host || h === "www." + host || "www." + h === host; } catch (error) { return false; } };
const bareHost = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch (error) { return ""; } };

/** The product pages among a site's addresses: same site, no files, no articles; under a shop path when the site has one,
 *  and only the deepest pages (a category page has products under it; a product page has none). */
function pickProductUrls(urls, siteUrl) {
    const host = bareHost(siteUrl);
    const seen = new Set();
    const all = [];
    (urls || []).forEach((raw) => {
        let u;
        try { u = new URL(raw); } catch (error) { return; }
        if (u.protocol !== "https:" || !sameHost(u.href, host) || FILE.test(u.pathname)) return;
        u.hash = ""; u.search = "";
        const key = u.href.replace(/\/$/, "");
        if (seen.has(key)) return;
        seen.add(key);
        all.push(key);
    });
    const shopify = all.filter((u) => /\/products\/[^/]+$/.test(new URL(u).pathname));
    if (shopify.length) return shopify.slice(0, MAX_PRODUCTS);
    const usable = all.filter((u) => !NOT_PRODUCT.test(new URL(u).pathname));
    const underShop = usable.filter((u) => pathParts(u).some((p) => PRODUCT_SEGMENT.test(p)));
    const pool = underShop.length ? underShop : usable;
    const leaves = pool.filter((u) => pathParts(u).length >= (underShop.length ? 2 : 1) && !pool.some((other) => other !== u && other.startsWith(u + "/")));
    return leaves.slice(0, MAX_PRODUCTS);
}

// ---------- a site without a sitemap: its links ----------
/** Same-site https links of a page (no files); a "page=N" query is kept, other queries are dropped. */
function linksOf(html, pageUrl) {
    const host = bareHost(pageUrl), out = new Set();
    String(html || "").replace(/<a\b[^>]*\shref\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, q, a, b) => {
        try {
            const u = new URL(decode(a ?? b ?? ""), pageUrl);
            if (u.protocol !== "https:" || !sameHost(u.href, host) || FILE.test(u.pathname)) return "";
            const page = u.searchParams.get("page") || u.searchParams.get("p");
            u.hash = ""; u.search = page && /^\d{1,3}$/.test(page) ? "?page=" + page : "";
            out.add(u.href);
        } catch (error) { /* not an address */ }
        return "";
    });
    return Array.from(out);
}
const LISTING = /(^|[\/-])(products?|all-products|shop|shop-all|collections?|category|categories|catalog|make-?up|lips?|eyes?|face|cheeks?|brows?|nails?|bestsellers?|new(-arrivals)?)([\/-]|$)|\?page=\d+$/i;
/** Which of a page's links are listing pages worth opening (shop, collections, categories, a next page). */
const listingLinks = (links) => links.filter((u) => { try { const x = new URL(u); return LISTING.test(x.pathname + x.search) && !NOT_PRODUCT.test(x.pathname) && !/\/products\/[^/]+\/?$/.test(x.pathname); } catch (error) { return false; } });

// ---------- reading ONE product page ----------
function ldObjects(html) {
    const out = [];
    const walk = (v) => {
        if (!v || typeof v !== "object") return;
        if (Array.isArray(v)) { v.forEach(walk); return; }
        out.push(v);
        if (Array.isArray(v["@graph"])) v["@graph"].forEach(walk);
    };
    String(html || "").replace(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi, (m, body) => {
        try { walk(JSON.parse(body.trim())); } catch (error) { /* a broken block is skipped */ }
        return "";
    });
    return out;
}
const typeIs = (o, name) => [].concat(o && o["@type"] || []).some((t) => String(t).toLowerCase() === name.toLowerCase());
const meta = (html, name) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${name.replace(/[.:]/g, "\\$&")}["'][^>]*>`, "i");
    const tag = (re.exec(html) || [])[0] || "";
    const m = /\scontent\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
    return m ? clean(m[2] ?? m[3], 600) : "";
};
const firstLink = (v, base) => {
    const list = [].concat(v || []).map((x) => (x && typeof x === "object" ? x.url || x.contentUrl : x));
    for (const x of list) { try { const u = new URL(String(x || ""), base); if (u.protocol === "https:") return u.href; } catch (error) { /* skip */ } }
    return "";
};

/** The page's ingredient statement as printed, tidied so the shared splitter reads it: batch codes ("2056730 -"),
 *  regulator codes ("(F.I.L. N70023606/1)"), "[NANO]" and the "[+/- MAY CONTAIN: ...]" brackets of L'Oreal pages.
 *  Several statements (a 2-in-1 product, one per shade) are joined with " • "; nothing is added. */
function tidyStatement(text) {
    const parts = String(text || "")
        // 4 Dec 2026 (Maybelline US): "Key Ingredients: Blurring Micro-Powders (silica): absorb oil ..." is a sales blurb, not
        // the list: it is dropped up to the real "Full Ingredient List:" / "INGREDIENTS:" heading (all of it if none follows)
        .replace(/\bkey\s+ingredients?\s*[:：][\s\S]*?(?=\b(?:full\s+)?ingredients?\s*(?:list)?\s*[:：]|$)/gi, " ")
        .replace(/\(\s*F\.?\s*I\.?\s*L\.?[^)]*\)\.?/gi, " ")
        .replace(/\bF\.\s*I\.\s*L\.?\s*(?:N°?\s*)?[A-Z]{0,2}\d[\w/.-]*/gi, " ")
        .replace(/(^|[\s.;:])[A-Z]{0,2}\d{5,}\s*[-–]?\s*(?=INGREDIENTS?\b)/gi, "$1")
        .replace(/\[\s*NANO\s*\]/gi, "(NANO)")
        .replace(/\s*\??\s*\[?\s*\+\s*\/\s*-\s*\]?\s*/g, " • +/- ")
        .replace(/[\[\]]/g, " ")
        .split(/\b(?:full\s+)?ingredients?\s*(?:list)?\s*[:：]\s*/i)
        .map((s) => s.replace(/^[\s•.,;-]+|[\s•.,;-]+$/g, "").replace(/\s+/g, " ").trim())
        .filter((s) => s.length >= 3);
    return parts.join(" • ").replace(/(\s•\s)+/g, " • ").slice(0, MAX_STATEMENT);
}

/** A shade name with its printed number split off: "01-Soft Brown" -> { code: "01", name: "01-Soft Brown" }. */
function shadeOf(name) {
    const text = clean(name, 60);
    const m = /^((?:[A-Z]{1,2})?\d{1,4}[A-Z]?)\s*[-–.:\s]\s*\S/i.exec(text);
    return { name: text, code: m ? m[1].toUpperCase() : "" };
}

/** Shopify's product record (<product page>.js): { name, brand, category, imageUrl, description, shades }. */
function fromShopify(json) {
    if (!json || typeof json !== "object" || !json.title) return null;
    const variants = Array.isArray(json.variants) ? json.variants : [];
    const optionNames = Array.isArray(json.options) ? json.options.map((o) => String((o && o.name) || o || "").toLowerCase()) : [];
    const shadeAt = optionNames.findIndex((n) => /shade|colou?r|tone|tint/.test(n));
    const names = variants.map((v) => (shadeAt >= 0 ? v["option" + (shadeAt + 1)] : v.title)).filter((t) => t && !/^default title$/i.test(String(t)));
    const image = firstLink(json.featured_image || json.images, "https://cdn.shopify.com/");
    return {
        name: clean(json.title, 120), brand: clean(json.vendor, 60), category: clean(json.type || json.product_type, 60),
        imageUrl: image, description: clean(json.description, 600),
        shades: Array.from(new Set(names.map((n) => clean(n, 60)))).filter(Boolean).slice(0, MAX_SHADES).map(shadeOf)
    };
}

/** 4 Dec 2026 (owner PDF): true for a line that reads like an ingredient list (5 or more names between commas), false for a
 *  sales sentence with commas ("Made with our blend of lotus, gardenia, and water lily to help soothe, calm, and nourish skin"). */
function looksLikeList(line) {
    const pieces = String(line || "").split(/,(?!\d)/).map((s) => s.trim()).filter(Boolean);
    if (pieces.length < 5 || String(line).length < 20) return false;
    const wordy = pieces.filter((s) => s.split(/\s+/).length > 8 || /\b(?:our|your|with|to|helps?|the|is|are|for|that|this|you)\b/i.test(s)).length;
    return wordy <= Math.floor(pieces.length * 0.15);
}

/** Everything the rules can read from one product page. parts = pageParts(html, url) of official-page.js (its swatch
 *  colours, pictures and ingredient statements). shop = fromShopify(...) or null. isProduct is false for a page that
 *  is not about one product (no product record, no ingredient statement). */
function readProductPage(html, url, parts = { colours: [], swatches: [], text: "" }, shop = null) {
    const raw = String(html || "");
    const ld = ldObjects(raw);
    // 4 Dec 2026 (owner PDF, maybelline.com): a page can carry several product records; the first may be a stub (name and
    // "isSimilarTo" only) while a later one has the brand, offers and the ingredient property. The fullest record is used,
    // and the ingredient property is looked for in every record.
    const products = ld.filter((o) => typeIs(o, "Product") || typeIs(o, "ProductGroup"));
    const product = products.reduce((best, o) => (!best || Object.keys(o).length > Object.keys(best).length ? o : best), null);
    const crumbs = ld.find((o) => typeIs(o, "BreadcrumbList"));
    const crumbNames = crumbs && Array.isArray(crumbs.itemListElement)
        ? crumbs.itemListElement.slice().sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0)).map((i) => clean(i.name || (i.item && i.item.name), 60)).filter(Boolean)
        : [];
    const title = clean((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw) || [])[1], 200);
    const ogType = meta(raw, "og:type").toLowerCase();
    const site = meta(raw, "og:site_name");

    const props = [].concat(product && Array.isArray(product.additionalProperty) ? product.additionalProperty : [],
        ...products.filter((o) => o !== product && Array.isArray(o.additionalProperty)).map((o) => o.additionalProperty));
    const prop = (re) => { const p = props.find((x) => re.test(String(x && x.name || ""))); return p ? String(p.value || "") : ""; };

    // the ingredient statement: the product record's own, else the printed "Ingredients: ..." block of the page
    let statement = prop(/ingredient/i);
    if (!statement) {
        const text = String(parts.text || "");
        const m = /(?:^|\n)[^\n]{0,40}ingredients?\s*[:：][^\n]{20,6000}/i.exec(text);
        // 4 Dec 2026 (owner PDF): an accordion, tab or dropdown titled just "Ingredients" (no colon), the list on the next line
        const heading = /(?:^|\n)[ \t]*(?:full\s+)?ingredients?(?:\s+list)?[ \t]*\n+([^\n]{20,6000})/i.exec(text);
        statement = m ? m[0] : heading && looksLikeList(heading[1]) ? heading[1] : "";
    }
    const ingredientsText = tidyStatement(decode(statement));

    const brandValue = product && product.brand ? (typeof product.brand === "object" ? product.brand.name : product.brand) : "";
    let name = clean(product && product.name, 120) || (shop && shop.name) || "";
    if (!name && (ogType.includes("product") || ingredientsText)) name = clean(meta(raw, "og:title") || title, 120).split(/\s+[|–-]\s+/)[0];
    const brand = clean(brandValue, 60) || (shop && shop.brand) || site;
    const imageUrl = firstLink(product && product.image, url) || (shop && shop.imageUrl) || (ogType.includes("product") ? firstLink(meta(raw, "og:image"), url) : "");
    const description = clean(prop(/benefit|description|about|what it is/i) || (product && product.description) || (shop && shop.description) || meta(raw, "description"), 600);

    // the category: the breadcrumb before the product's own name, else the shop's type, else the address
    const segs = pathParts(url);
    const fromPath = segs.length >= 2 ? segs[segs.length - 2].replace(/[-_]+/g, " ") : "";
    const category = (crumbNames.length >= 2 ? crumbNames[crumbNames.length - 2] : "") || clean(product && product.category, 60) || (shop && shop.category) || fromPath;
    const path = crumbNames.slice(1, -1).join(" > ") || segs.slice(0, -1).join(" > ").replace(/[-_]+/g, " ");

    // shades: the shop's variants, the product record's variants, the page's shade picker; a colour only when the page prints it
    const named = new Map(), printed = new Map();
    const add = (n) => { const s = shadeOf(n); const k = s.name.toLowerCase(); if (s.name && s.name.length <= 60 && !named.has(k) && named.size < MAX_SHADES) named.set(k, s); return k; };
    (shop ? shop.shades : []).forEach((s) => add(s.name));
    (product && Array.isArray(product.hasVariant) ? product.hasVariant : []).forEach((v) => add(v && (v.color || v.name)));
    // the shade picker: each shade's name, and the colour the picker PRINTS in that same item (L'Oreal sites draw a small
    // circle with style="fill: #914B4B" just before the name; others a background colour). Only a colour between the
    // previous shade's name and this one counts, so one shade's colour never lands on another.
    let after = 0;
    const pickerName = /<([a-z]+)[^>]*class\s*=\s*["'][^"']*shade[^"']*(?:name|label|title)[^"']*["'][^>]*>\s*([^<]{1,60}?)\s*<\/\1>/gi;
    for (let m = pickerName.exec(raw); m; m = pickerName.exec(raw)) {
        const between = raw.slice(Math.max(after, m.index - 1500), m.index);
        after = m.index + m[0].length;
        const key = add(decode(m[2]));
        const hexes = between.match(/(?:fill|background(?:-color)?)\s*:\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi) || [];
        if (hexes.length && !printed.has(key)) printed.set(key, "#" + (/#([0-9a-f]+)/i.exec(hexes[hexes.length - 1])[1]).toUpperCase().replace(/^([0-9A-F])([0-9A-F])([0-9A-F])$/, "$1$1$2$2$3$3"));
    }
    const colourOf = new Map((parts.colours || []).map((c) => [String(c.name).toLowerCase(), c.hex]));
    printed.forEach((hex, key) => { if (!colourOf.has(key)) colourOf.set(key, hex); });
    const swatchOf = new Map((parts.swatches || []).map((s) => [String(s.name).toLowerCase(), s.src]));
    // a "shade" that only repeats the product's name (a setting spray's one variant) is not a shade
    const shades = Array.from(named.values()).filter((s) => s.name.toLowerCase() !== name.toLowerCase()).map((s) => ({ ...s, hex: colourOf.get(s.name.toLowerCase()) || "", swatch: swatchOf.get(s.name.toLowerCase()) || "" }));

    const isProduct = !!(product || shop || ogType.includes("product") || (ingredientsText && name));
    return { isProduct, name, brand, category, path, imageUrl, description, ingredientsText, shades, url };
}

module.exports = { parseRobots, robotsAllows, sitemapLocs, sitemapRank, pickProductUrls, linksOf, listingLinks, readProductPage, fromShopify, tidyStatement, looksLikeList, shadeOf, decode, bareHost, MAX_PRODUCTS };
