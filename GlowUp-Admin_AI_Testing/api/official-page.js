// "Fill from the brand's page" (29 Nov 2026, panel revision): the admin pastes ONE link, the product page on the brand's own
// website, and the Add Product form is filled from it. The admin opens no other site.
//   POST { url }   header Authorization: Bearer <admin's Firebase ID token>
//   -> { found: true, url, title, host, name, brand, cosmeticType, ingredientsText, shades: [{ name, code, hex, swatch }], dropped }
//   -> { found: false, why, message }
//
// How it stays honest (the page is the only source):
//   1. The page is fetched here (https only, public addresses only, every redirect checked again, at most 1.5 MB, 8 seconds).
//   2. Gemini READS that page only (no web search, no memory): it is asked which product it is and to copy the ingredient
//      statement and the shade names exactly as printed.
//   3. Its answer is checked against the page text here: an ingredient statement or a shade name that is not on the page is
//      dropped, and so is a product name that is not on it. A shade COLOUR is never taken from the AI: only a colour code the
//      page itself prints beside that shade name (a swatch's background colour or data attribute).
//   4. Nothing is saved here. The form marks every value Detected; the admin checks it against the pack and saves.
// Key: GLOWUP_WEB_AI (GLOWUP_APP_AI as the fallback), the same free Gemini key as api/product-list.js. 6 pages a minute per admin.
//
// 30 Nov 2026 (owner QA): "pasting https://www.maybelline.com.ph/ says the page could not be read".
// Root cause: this reader only knew ONE product page. A home page was sent whole to Gemini, and when that call failed or
// ran out of time the browser showed the generic error. Now:
//   - the page is first read by RULES (_brandCrawl.js: the page's own product record, shade picker and printed ingredient
//     statement). Gemini is asked only when the rules miss the name or the ingredients, and if Gemini fails the rules'
//     result is still given;
//   - a page that is not one product (a home page, a category) answers why "site", and the browser scans the site:
//       POST { mode: "discover", url }  -> { ok, site, host, via, products: [addresses], robotsBlocked, sitemaps, listingPages }
//       POST { mode: "pages", urls }    -> { results: [{ ok, url, name, brand, category, path, imageUrl, description,
//                                            ingredientsText, shades } | { ok: false, url, why }] }   (at most 6 per call)
//     The browser asks for the pages a few at a time, so no call runs into Vercel's time limit and the progress is real.
const dns = require("dns").promises;
const { adminUid } = require("./_adminAuth.js");
const crawl = require("./_brandCrawl.js");

const MODEL = "gemini-flash-latest";
const PAGE_SECONDS = 8, AI_SECONDS = 28, MAX_BYTES = 1500000, MAX_REDIRECTS = 4, PER_MINUTE = 6;
const MAX_TEXT = 50000, MAX_LD = 15000, MAX_SHOP = 10000, MAX_SHADES = 100;
const MAX_PICTURE = 200 * 1024, MAX_PICTURES = 24, MAX_ANSWER = 3 * 1024 * 1024, PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const AGENT = "Mozilla/5.0 (compatible; GlowUpAdmin/1.0; admin-started product page read)";
const TYPES = ["Foundation", "Lipstick", "Lip gloss", "Lip tint", "Lip liner", "Blush", "Concealer", "Mascara", "Eyeliner", "Eyeshadow", "Powder",
    "Primer", "Brow", "Highlighter", "Bronzer", "Contour", "BB cream", "CC cream", "Setting spray", "Other make-up"];

function send(res, status, body) {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(body));
}

// two counters per admin: page reads (they use Gemini) and swatch picture batches (no AI, so a page read with swatches costs one)
// a site scan: 4 discoveries and 40 batches of pages a minute (no AI in either)
const seen = { page: new Map(), pictures: new Map(), discover: new Map(), pages: new Map() };
const MOST = { page: PER_MINUTE, pictures: 2 * PER_MINUTE, discover: 4, pages: 40 };
function withinLimit(uid, kind = "page") {
    const map = seen[kind], most = MOST[kind];
    const minute = Math.floor(Date.now() / 60000);
    const s = map.get(uid) || { minute, count: 0 };
    if (s.minute !== minute) { s.minute = minute; s.count = 0; }
    s.count++; map.set(uid, s);
    if (map.size > 2000) map.delete(map.keys().next().value);
    return s.count <= most;
}

// ---------- safe fetching ----------
let rules = null;
const loadRules = async () => rules || (rules = await import("../_Shared/sourceLinkRules.mjs"));

async function publicHost(host, lookup = dns.lookup) {
    const r = await loadRules();
    try {
        const all = await lookup(host, { all: true });
        return Array.isArray(all) && all.length > 0 && all.every((a) => !r.isPrivateAddress(a.address));
    } catch (error) { return false; }
}

async function readSome(response) {
    if (!response.body || !response.body.getReader) return (await response.text()).slice(0, MAX_BYTES);
    const reader = response.body.getReader();
    const chunks = []; let size = 0;
    while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); size += value.length;
    }
    try { await reader.cancel(); } catch (error) { /* already closed */ }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8").slice(0, MAX_BYTES);
}

async function readBytes(response, most) {
    if (!response.body || !response.body.getReader) { const all = Buffer.from(await response.arrayBuffer()); return all.length > most ? null : all; }
    const reader = response.body.getReader();
    const chunks = []; let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > most) { try { await reader.cancel(); } catch (error) { /* closed */ } return null; }
        chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
}

/** Fetches a public https page. Returns { ok, url, text } or { ok: false, why }. With picture: true, { ok, url, type, bytes }. */
async function fetchPage(url, { fetcher = fetch, lookup = dns.lookup, accept = "text/html,application/xhtml+xml", picture = false } = {}) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), PAGE_SECONDS * 1000);
    try {
        let address = url;
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            let parsed;
            try { parsed = new URL(address); } catch (error) { return { ok: false, why: "bad-link" }; }
            if (parsed.protocol !== "https:") return { ok: false, why: "not-https" };
            if (parsed.username || parsed.password || (parsed.port && parsed.port !== "443")) return { ok: false, why: "bad-link" };
            if (!(await publicHost(parsed.hostname, lookup))) return { ok: false, why: "private" };
            const response = await fetcher(address, { redirect: "manual", signal: stop.signal, headers: { "User-Agent": AGENT, Accept: accept, "Accept-Language": "en" } });
            if (response.status >= 300 && response.status < 400) {
                const next = response.headers.get("location");
                if (!next) return { ok: false, why: "dead" };
                address = new URL(next, address).toString();
                continue;
            }
            if (response.status === 403 || response.status === 429) return { ok: false, why: "blocked" };
            if (!response.ok) return { ok: false, why: "dead" };
            if (picture) {
                // a swatch picture: png, jpeg, webp or gif only (an SVG is a program, not a picture), at most 200 KB
                const type = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
                if (!PICTURE_TYPES.includes(type)) return { ok: false, why: "not-picture" };
                const bytes = await readBytes(response, MAX_PICTURE);
                return bytes ? { ok: true, url: address, type, bytes } : { ok: false, why: "too-large" };
            }
            return { ok: true, url: address, text: await readSome(response) };
        }
        return { ok: false, why: "dead" };
    } catch (error) {
        return { ok: false, why: stop.signal.aborted ? "slow" : "dead" };
    } finally { clearTimeout(timer); }
}

// ---------- reading the page (pure, tested in tests/officialPage.test.mjs) ----------
function decode(text) {
    return String(text || "")
        .replace(/&#x([0-9a-f]+);/gi, (m, h) => { const n = parseInt(h, 16); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; })
        .replace(/&#(\d+);/g, (m, d) => { const n = Number(d); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; })
        .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, "\"").replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}

const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag); return m ? decode(m[2] ?? m[3] ?? m[4] ?? "").trim() : ""; };
const NAME_ATTRS = ["aria-label", "title", "data-name", "data-title", "data-value", "data-option-value", "data-shade", "data-shade-name", "alt", "value"];
const tagName = (tag) => NAME_ATTRS.map((a) => attr(tag, a)).find((v) => v && v.length <= 80 && !/^#?[0-9a-f]{3,6}$/i.test(v)) || "";

function sixHex(h) {
    const v = h.replace("#", "").toUpperCase();
    return "#" + (v.length === 3 ? v.split("").map((c) => c + c).join("") : v);
}

/** The parts of a product page the reader needs: visible text, JSON-LD, colour codes beside names, swatch pictures. */
function pageParts(html, pageUrl) {
    const raw = String(html || "");
    const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw) || [])[1] || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const ld = [];
    raw.replace(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi, (m, body) => { ld.push(body.trim()); return ""; });

    const colours = [], swatches = [], colourNames = new Set();
    for (const tag of raw.match(/<[a-z][^>]{0,1500}>/gi) || []) {
        const style = attr(tag, "style");
        const fromStyle = /background(?:-color)?\s*:\s*(#[0-9a-f]{6}\b|#[0-9a-f]{3}\b)/i.exec(style);
        const fromData = /\sdata-(?:color|colour|hex|swatch|swatch-color|bg)[a-z-]*\s*=\s*["']?\s*(#[0-9a-f]{6}\b|#[0-9a-f]{3}\b)/i.exec(tag);
        const hex = (fromStyle || fromData || [])[1];
        const name = tagName(tag);
        if (hex && name && !colourNames.has(name.toLowerCase()) && colours.length < 300) { colourNames.add(name.toLowerCase()); colours.push({ name, hex: sixHex(hex) }); }
        if (/^<img\b/i.test(tag)) {
            const src = attr(tag, "src") || attr(tag, "data-src");
            const cls = attr(tag, "class");
            if (src && name && /swatch|shade|colou?r-?chip/i.test(src + " " + cls) && swatches.length < 300) {
                try { const abs = new URL(src, pageUrl).toString(); if (/^https:/.test(abs)) swatches.push({ name, src: abs }); } catch (error) { /* bad src */ }
            }
        }
    }

    // Many shops (Shopify themes) keep the ingredient statement in JSON inside <script>, written as "<p>ingredients: ...":
    // unescape the scripts, drop their tags, and keep every "... ingredients: ..." statement as page text.
    const statements = [], seenStatement = new Set();
    raw.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (m, body) => {
        if (!/ingredient/i.test(body)) return "";
        const plain = decode(body.replace(/\\u003c/gi, "<").replace(/\\u003e/gi, ">").replace(/\\u0026/gi, "&").replace(/\\\//g, "/").replace(/\\n|\\r|\\t/g, "\n").replace(/\\"/g, "\""))
            .replace(/<[^>]+>/g, "\n");
        const found = plain.match(/[^\n"{}:]{0,40}ingredients?\s*[:：]\s*[^\n"{}<]{20,3000}/gi) || [];
        for (const s of found) {
            const t = s.replace(/\s+/g, " ").trim();
            const key = t.toLowerCase();
            if (statements.length < 12 && !seenStatement.has(key)) { seenStatement.add(key); statements.push(t); }
        }
        return "";
    });

    const markup = raw.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|svg|noscript|template|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ");
    const toText = (html) => decode(html.replace(/<(br|\/p|\/li|\/div|\/tr|\/h[1-6]|\/section|\/dd|\/dt|\/summary|\/button)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "));

    // 4 Dec 2026 (owner PDF, maybelline.com): accordions, tabs and dropdowns often name their section only in an attribute
    // (<accordion-item showtext="Ingredients">, <div id="tab-ingredients">, aria-label="Ingredients"), so the visible text
    // has the list without its heading. The list is the first line after such a tag with 5 or more names between commas.
    // Only a label that is just "Ingredients" (or "...-ingredients" as an id/class word) counts: never "Key Ingredients".
    const label = /<[a-z][\w-]*\b[^>]*?\s(showtext|aria-label|title|name|data-[\w-]+|id|class)\s*=\s*["']([^"']{1,80})["'][^>]*>/gi;
    for (let m = label.exec(markup); m && statements.length < 12; m = label.exec(markup)) {
        const value = m[2].trim();
        const named = /^(id|class)$/i.test(m[1])
            ? value.split(/\s+/).some((w) => /(?:^|[-_])(?:full[-_])?ingredients?(?:[-_](?:list|tab|panel|content|section|body))?$/i.test(w) && !/key|hero|star|highlight/i.test(w))
            : /^(?:full\s+|all\s+)?ingredients?(?:\s+list)?$/i.test(value);
        if (!named) continue;
        // only what is INSIDE that element (up to its own closing tag), never the text that follows it on the page
        const tag = /^<([a-z][\w-]*)/i.exec(m[0])[1].toLowerCase();
        const from = m.index + m[0].length, nest = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
        nest.lastIndex = from;
        let depth = 1, end = -1;
        for (let n = nest.exec(markup); n && n.index - from < 8000; n = nest.exec(markup)) {
            if (n[0].endsWith("/>")) continue;
            depth += n[1] ? -1 : 1;
            if (depth === 0) { end = n.index; break; }
        }
        if (end < 0) continue;
        const after = toText(markup.slice(from, end));
        // exactly one list: none = nothing to read; several = one list per shade, and picking one would be a guess
        const lists = after.split("\n").map((s) => s.replace(/\s+/g, " ").trim()).filter(crawl.looksLikeList);
        if (lists.length !== 1) continue;
        const line = lists[0];
        const t = "Ingredients: " + line.slice(0, 3000);
        if (!seenStatement.has(t.toLowerCase())) { seenStatement.add(t.toLowerCase()); statements.push(t); }
    }

    const visible = toText(markup)
        .replace(/[ \t\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    // the statements go first, so a long page never cuts them off
    const text = (statements.length ? "INGREDIENT STATEMENTS IN THE PAGE DATA:\n" + statements.join("\n") + "\n\n" : "") + visible;
    return { title, text: text.slice(0, MAX_TEXT), ld: ld.join("\n").slice(0, MAX_LD), colours, swatches };
}

// letters and digits only, lower case: "Ruby Woo (Matte)" and "ruby woo matte" compare equal
const flat = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const clean = (v, n) => String(v == null ? "" : v).replace(/[\x00-\x1f<>`]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

/** Turns Gemini's answer into the checked result. parts = pageParts(...); shop = Shopify product text or "". */
function checkAnswer(answer, parts, shop = "") {
    const candidate = (answer && answer.candidates && answer.candidates[0]) || null;
    const textOut = candidate && candidate.content && candidate.content.parts ? candidate.content.parts.map((p) => p.text || "").join("") : "";
    const json = /\{[\s\S]*\}/.exec(textOut);
    if (!json) return { found: false, why: "no-answer" };
    let data; try { data = JSON.parse(json[0]); } catch (e) { return { found: false, why: "no-answer" }; }
    if (data.isProductPage !== true) return { found: false, why: "not-product" };
    if (data.isMakeup === false) return { found: false, why: "not-makeup" };

    const page = " " + flat([parts.title, parts.text, parts.ld, shop].join(" ")) + " ";
    const onPage = (t) => { const f = flat(t); return f.length >= 2 && page.includes(" " + f + " "); };
    const dropped = { name: false, ingredients: false, shades: 0 };

    let name = clean(data.name, 120);
    if (name && !onPage(name)) { dropped.name = true; name = ""; }
    const brand = clean(data.brand, 60);
    const cosmeticType = TYPES.includes(data.cosmeticType) ? data.cosmeticType : "";

    // the ingredient statement: the whole of it must be on the page; if the AI joined or trimmed lines, the pieces that ARE
    // on the page are kept only when they are at least 80 percent of it (else nothing: the admin pastes it from the page)
    let ingredientsText = clean(data.ingredientsText, 6000).replace(/^(?:full\s+)?ingredients?\s*[:：]\s*/i, "");
    if (ingredientsText && !onPage(ingredientsText)) {
        const pieces = ingredientsText.split(/,\s*(?![^(]*\))/).map((p) => p.trim()).filter(Boolean);
        const kept = pieces.filter(onPage);
        if (pieces.length >= 3 && kept.length / pieces.length >= 0.8) ingredientsText = kept.join(", ");
        else { ingredientsText = ""; dropped.ingredients = true; }
    }

    const colourOf = new Map(parts.colours.map((c) => [flat(c.name), c.hex]));
    const swatchOf = new Map(parts.swatches.map((s) => [flat(s.name), s.src]));
    const shades = [], names = new Set();
    for (const s of Array.isArray(data.shades) ? data.shades : []) {
        const shadeName = clean(s && s.name, 60);
        const key = flat(shadeName);
        if (!key || names.has(key)) continue;
        if (!onPage(shadeName) && !colourOf.has(key) && !swatchOf.has(key)) { dropped.shades++; continue; }
        names.add(key);
        // a code counts only when the page prints it: in the text, or as part of the shade's own name ("101 Rosewood")
        const code = clean(s && s.code, 20);
        const codePrinted = code && (onPage(code) || (" " + key + " ").includes(" " + flat(code) + " "));
        shades.push({ name: shadeName, code: codePrinted ? code : "", hex: colourOf.get(key) || "", swatch: swatchOf.get(key) || "" });
        if (shades.length >= MAX_SHADES) break;
    }
    if (!name && !ingredientsText && shades.length === 0) return { found: false, why: "nothing-on-page" };
    return { found: true, name, brand, cosmeticType, ingredientsText, shades, dropped };
}

function promptFor(url, parts, shop) {
    return [
        "You read ONE web page: a make-up product page an admin gave you. Use ONLY the page content below. Do not search, do not use memory.",
        `PAGE ADDRESS: ${url}`,
        `PAGE TITLE: ${parts.title}`,
        parts.ld ? `STRUCTURED DATA ON THE PAGE (JSON-LD):\n${parts.ld}` : "",
        shop ? `SHOP DATA OF THE PAGE (its own product record):\n${shop}` : "",
        parts.colours.length ? `SHADE NAMES WITH A COLOUR ON THE PAGE:\n${parts.colours.slice(0, 150).map((c) => c.name).join("; ")}` : "",
        `PAGE TEXT:\n${parts.text}`,
        "Answer with JSON only, no other text:",
        `{"isProductPage":true,"isMakeup":true,"name":"","brand":"","cosmeticType":"${TYPES.join("|")}","ingredientsText":"","shades":[{"name":"","code":""}]}`,
        "Rules: isProductPage is false when the page is not about ONE product (a list, a search, a blog, a home page). isMakeup is false for skin care, hair, body, nail or fragrance.",
        "name: the product name as the page prints it, without the brand. brand: the brand name.",
        "ingredientsText: the full ingredient statement COPIED EXACTLY as printed on the page, in the printed order, including any \"may contain\" part. Empty when the page does not print one. Never write one from memory or from a similar product.",
        "shades: every shade the page offers for THIS product, with the name exactly as printed; code = a shade number printed with the name (such as 110 or N20), else empty. Empty list when the product has no shades."
    ].filter(Boolean).join("\n\n");
}

// Shopify shops answer <product page>.js with the product record (title, vendor, type, variant names): read it when there is one.
async function shopRecord(pageUrl, fetcher, lookup) {
    let parsed;
    try { parsed = new URL(pageUrl); } catch (error) { return ""; }
    if (!/\/products\/[^/]+\/?$/.test(parsed.pathname)) return "";
    const answer = await fetchPage(`${parsed.origin}${parsed.pathname.replace(/\/$/, "")}.js`, { fetcher, lookup, accept: "application/json" });
    if (!answer.ok) return "";
    try {
        const p = JSON.parse(answer.text);
        if (!p || !p.title) return "";
        const variants = Array.isArray(p.variants) ? p.variants.map((v) => v && (v.title || v.option1)).filter(Boolean) : [];
        const body = decode(String(p.description || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
        return [`title: ${p.title}`, `vendor: ${p.vendor || ""}`, `type: ${p.type || p.product_type || ""}`, variants.length ? `variants: ${variants.join("; ")}` : "", body ? `description: ${body}` : ""]
            .filter(Boolean).join("\n").slice(0, MAX_SHOP);
    } catch (error) { return ""; }
}

// ---------- scanning a whole brand website ----------
const DISCOVER_MS = 34000, MAX_SITEMAPS = 12, MAX_LISTING_PAGES = 20, PAGES_PER_CALL = 6;
const robotsKept = new Map();                     // origin -> { robots, at }: read once per 10 minutes per warm function

async function robotsOf(origin, fetcher, lookup) {
    const kept = robotsKept.get(origin);
    if (kept && Date.now() - kept.at < 600000) return kept.robots;
    const got = await fetchPage(origin + "/robots.txt", { fetcher, lookup, accept: "text/plain" });
    // no robots.txt (or one that cannot be read) asks nothing of robots (RFC 9309)
    const robots = got.ok && !/<html/i.test(got.text.slice(0, 500)) ? crawl.parseRobots(got.text) : { groups: [], sitemaps: [] };
    robotsKept.set(origin, { robots, at: Date.now() });
    if (robotsKept.size > 200) robotsKept.delete(robotsKept.keys().next().value);
    return robots;
}
const pathOf = (u) => { const x = new URL(u); return x.pathname + x.search; };

/** Finds the product pages of a brand site. start = the address the admin pasted; a page below the home page keeps the
 *  scan to that part of the site (a category). Never throws for one bad page: it is counted and the scan goes on. */
async function discover(start, { fetcher = fetch, lookup = dns.lookup } = {}) {
    const began = Date.now(), left = () => DISCOVER_MS - (Date.now() - began);
    const home = await fetchPage(start, { fetcher, lookup });
    if (!home.ok) return { ok: false, why: home.why };
    const base = new URL(home.url).origin, host = new URL(home.url).hostname.replace(/^www\./, "");
    const scope = new URL(home.url).pathname.replace(/\/$/, "");
    const robots = await robotsOf(base, fetcher, lookup);
    if (!crawl.robotsAllows(robots, scope || "/")) return { ok: false, why: "robots" };

    // 1. the sitemaps the site names (robots.txt), else the usual places; an index lists more sitemaps (product ones first)
    const queue = (robots.sitemaps.length ? robots.sitemaps : [base + "/sitemap.xml", base + "/sitemap_index.xml"]).slice(0, MAX_SITEMAPS);
    const opened = new Set(), addresses = [];
    let sitemaps = 0, failed = 0;
    while (queue.length && opened.size < MAX_SITEMAPS && left() > 12000) {
        queue.sort((a, b) => crawl.sitemapRank(a) - crawl.sitemapRank(b));
        const round = queue.splice(0, 4).filter((u) => !opened.has(u));
        round.forEach((u) => opened.add(u));
        const got = await Promise.all(round.map((u) => fetchPage(u, { fetcher, lookup, accept: "application/xml,text/xml" }).catch(() => ({ ok: false }))));
        got.forEach((g) => {
            if (!g.ok) { failed++; return; }
            const read = crawl.sitemapLocs(g.text);
            if (!read.locs.length) return;
            sitemaps++;
            if (read.index) read.locs.filter((u) => /^https:\/\//i.test(u) && !opened.has(u)).forEach((u) => queue.push(u));
            else addresses.push(...read.locs);
        });
    }
    let products = crawl.pickProductUrls(addresses, base);
    if (scope) {
        const under = products.filter((u) => u.startsWith(base + scope + "/"));
        products = under;
    }
    let via = "sitemap", listingPages = 0;

    // 2. no sitemap (or nothing in it for this part of the site): walk the shop and category pages from the pasted page
    if (products.length < 3) {
        via = "links";
        const found = new Set(crawl.linksOf(home.text, home.url));
        const visited = new Set([home.url.replace(/\/$/, "")]);
        let todo = crawl.listingLinks(Array.from(found)).filter((u) => !scope || u.startsWith(base + scope) || /\?page=\d+$/.test(u));
        while (todo.length && listingPages < MAX_LISTING_PAGES && left() > 9000) {
            const round = todo.splice(0, 5).filter((u) => !visited.has(u.replace(/\/$/, "")) && crawl.robotsAllows(robots, pathOf(u)));
            round.forEach((u) => visited.add(u.replace(/\/$/, "")));
            if (!round.length) continue;
            const got = await Promise.all(round.map((u) => fetchPage(u, { fetcher, lookup }).catch(() => ({ ok: false }))));
            got.forEach((g) => {
                if (!g.ok) { failed++; return; }
                listingPages++;
                const links = crawl.linksOf(g.text, g.url);
                links.forEach((u) => found.add(u));
                crawl.listingLinks(links).forEach((u) => { if (!visited.has(u.replace(/\/$/, "")) && !todo.includes(u)) todo.push(u); });
            });
        }
        const walked = crawl.pickProductUrls(Array.from(found).filter((u) => !/\?page=/.test(u)), base);
        products = Array.from(new Set(products.concat(walked)));
    }

    // 3. robots.txt decides last: a page it closes is reported, never opened
    const allowed = products.filter((u) => crawl.robotsAllows(robots, pathOf(u)));
    return { ok: true, site: base, host, via, scope, products: allowed.slice(0, crawl.MAX_PRODUCTS), robotsBlocked: products.length - allowed.length,
        sitemaps, listingPages, failedPages: failed, seconds: Math.round((Date.now() - began) / 100) / 10 };
}

/** Reads up to six product pages by the rules. One failing page never stops the others. */
async function readPages(urls, { fetcher = fetch, lookup = dns.lookup } = {}) {
    return Promise.all(urls.map(async (url) => {
        try {
            const origin = new URL(url).origin;
            const robots = await robotsOf(origin, fetcher, lookup);
            if (!crawl.robotsAllows(robots, pathOf(url))) return { ok: false, url, why: "robots" };
            const got = await fetchPage(url, { fetcher, lookup });
            if (!got.ok) return { ok: false, url, why: got.why };
            const parts = pageParts(got.text, got.url);
            const shop = await shopJson(got.url, fetcher, lookup);
            const read = crawl.readProductPage(got.text, got.url, parts, shop);
            if (!read.isProduct) return { ok: false, url, why: "not-product" };
            return { ok: true, ...read };
        } catch (error) { return { ok: false, url, why: "dead" }; }
    }));
}

// Shopify's product record as JSON (<product page>.js), or null
async function shopJson(pageUrl, fetcher, lookup) {
    let parsed;
    try { parsed = new URL(pageUrl); } catch (error) { return null; }
    if (!/\/products\/[^/]+\/?$/.test(parsed.pathname)) return null;
    const answer = await fetchPage(`${parsed.origin}${parsed.pathname.replace(/\/$/, "")}.js`, { fetcher, lookup, accept: "application/json" });
    if (!answer.ok) return null;
    try { return crawl.fromShopify(JSON.parse(answer.text)); } catch (error) { return null; }
}

const WHY = {
    robots: "This website asks robots not to read that page (robots.txt), so it was not opened.",
    site: "That is the brand's website, not one product: scanning it for products.",
    "bad-link": "That is not a page address. Copy the address of the product page (it starts with https://).",
    "not-https": "Only https pages can be read. Copy the address from the brand's website.",
    private: "That address cannot be read.",
    blocked: "The brand's website refused automatic reading. Copy the ingredient list from the page and paste it in the Ingredients box.",
    slow: "The brand's page did not answer in 8 seconds. Try again, or paste the ingredient list from the page.",
    dead: "The page could not be opened. Check the link.",
    "not-product": "That page is not about one product. Open the product itself on the brand's website and copy that address.",
    "not-makeup": "That page is not make-up. GlowUp lists make-up only.",
    "nothing-on-page": "The page did not show the product's details (it may load them later with JavaScript). Paste the ingredient list from the page.",
    "no-answer": "The page could not be read this time. Try again in a minute."
};

module.exports = async (req, res) => {
    try {
        if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
        const key = process.env.GLOWUP_WEB_AI || process.env.GLOWUP_APP_AI;
        if (!key) return send(res, 503, { error: "not-set-up" });
        const uid = await adminUid(String((req.headers && req.headers.authorization) || "").replace(/^Bearer\s+/i, ""));
        if (!uid) return send(res, 401, { error: "sign-in" });
        const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});

        // 3c: the swatch pictures of shades the page shows without a colour code. The browser cannot read pixels of another
        // site's picture, so they are fetched here (same safety rules) and handed back as data; the browser reads the colour.
        if (Array.isArray(body.swatches)) {
            if (!withinLimit(uid, "pictures")) return send(res, 429, { error: "wait" });
            const wanted = Array.from(new Set(body.swatches.map((u) => String(u || "").slice(0, 700)).filter((u) => /^https:\/\//i.test(u)))).slice(0, MAX_PICTURES);
            const got = await Promise.all(wanted.map((u) => fetchPage(u, { accept: "image/png,image/jpeg,image/webp,image/gif", picture: true }).catch(() => ({ ok: false }))));
            const images = [];
            let total = 0;                                                       // the answer must stay under Vercel's 4.5 MB
            got.forEach((g, i) => {
                if (!g.ok) return;
                const data = `data:${g.type};base64,${g.bytes.toString("base64")}`;
                if (total + data.length > MAX_ANSWER) return;
                total += data.length;
                images.push({ url: wanted[i], data });
            });
            return send(res, 200, { images });
        }
        // a whole brand website: find its product pages, then read them a few at a time (no AI)
        if (body.mode === "discover") {
            if (!withinLimit(uid, "discover")) return send(res, 429, { error: "wait" });
            const start = String(body.url || "").trim().slice(0, 700);
            if (!/^https:\/\//i.test(start)) return send(res, 200, { ok: false, why: "not-https", message: WHY["not-https"] });
            const found = await discover(start);
            return send(res, 200, found.ok ? found : { ...found, message: WHY[found.why] || WHY.dead });
        }
        if (body.mode === "pages") {
            if (!withinLimit(uid, "pages")) return send(res, 429, { error: "wait" });
            const urls = Array.from(new Set((Array.isArray(body.urls) ? body.urls : []).map((u) => String(u || "").trim().slice(0, 700)).filter((u) => /^https:\/\//i.test(u)))).slice(0, PAGES_PER_CALL);
            return send(res, 200, { results: await readPages(urls) });
        }

        if (!withinLimit(uid)) return send(res, 429, { error: "wait" });

        const url = String(body.url || "").trim().slice(0, 700);
        if (!/^https:\/\//i.test(url)) return send(res, 200, { found: false, why: "not-https", message: WHY["not-https"] });

        const got = await fetchPage(url);
        if (!got.ok) return send(res, 200, { found: false, why: got.why, message: WHY[got.why] || WHY.dead });
        const host = new URL(got.url).hostname.replace(/^www\./, "");
        const parts = pageParts(got.text, got.url);
        const shopJsonRecord = await shopJson(got.url, fetch, dns.lookup).catch(() => null);
        const rules = crawl.readProductPage(got.text, got.url, parts, shopJsonRecord);
        // a home page or a category page: the browser scans the site instead (this was the 30 Nov error)
        const atHome = new URL(got.url).pathname.replace(/\/$/, "") === "";
        if (atHome || (!rules.isProduct && crawl.linksOf(got.text, got.url).length >= 10)) return send(res, 200, { found: false, why: "site", message: WHY.site, url: got.url });
        // the rules found the name AND the printed ingredient statement: that is the page's own text, no AI needed
        const byRules = { found: true, name: rules.name, brand: rules.brand, cosmeticType: "", ingredientsText: rules.ingredientsText, shades: rules.shades,
            imageUrl: rules.imageUrl, description: rules.description, category: rules.category, dropped: { name: false, ingredients: false, shades: 0 },
            via: "rules", url: got.url, title: parts.title, host };
        if (rules.isProduct && rules.name && rules.ingredientsText) return send(res, 200, byRules);

        const shop = await shopRecord(got.url, fetch, dns.lookup).catch(() => "");
        if (parts.text.length < 200 && !parts.ld && !shop) {
            if (rules.isProduct && rules.name) return send(res, 200, byRules);
            return send(res, 200, { found: false, why: "nothing-on-page", message: WHY["nothing-on-page"] });
        }

        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort(), AI_SECONDS * 1000);
        let answer = null;
        try {
            answer = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
                method: "POST", signal: stop.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": key },
                body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: promptFor(got.url, parts, shop) }] }], generationConfig: { temperature: 0, maxOutputTokens: 8192, responseMimeType: "application/json" } })
            });
        } catch (error) { answer = null; } finally { clearTimeout(timer); }
        // Gemini failed (busy, out of quota, too slow): what the rules read is still the page's own text
        if (!answer || !answer.ok) {
            console.error("official-page: AI", answer ? answer.status : "no answer");
            if (rules.isProduct && rules.name) return send(res, 200, byRules);
            return send(res, 502, { error: "ai" });
        }
        const result = checkAnswer(await answer.json(), parts, shop);
        if (!result.found) {
            if (rules.isProduct && rules.name) return send(res, 200, byRules);
            return send(res, 200, { ...result, message: WHY[result.why] || WHY["no-answer"] });
        }
        return send(res, 200, { ...result, imageUrl: rules.imageUrl, description: rules.description, category: rules.category, url: got.url, title: parts.title, host });
    } catch (error) {
        console.error("official-page:", error && error.name);
        return send(res, error && error.name === "AbortError" ? 504 : 502, { error: "ai" });
    }
};
module.exports.helpers = { pageParts, checkAnswer, fetchPage, flat, promptFor, discover, readPages };
module.exports.config = { api: { bodyParser: { sizeLimit: "8kb" } } };
