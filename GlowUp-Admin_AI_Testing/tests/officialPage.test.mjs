// node tests/officialPage.test.mjs  -  "Fill from the brand's page" (api/official-page.js): page reading and the checks that keep
// the AI honest. No network: pages and AI answers are written here.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { pageParts, checkAnswer, fetchPage, flat } = require("../api/official-page.js").helpers;

let checks = 0, failed = 0;
const ok = (good, what) => { checks++; if (!good) { failed++; console.log("FAILED: " + what); } };
const ai = (obj) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });

const PAGE = `<!doctype html><html><head><title>Velvet Lip Tint | Glowbrand</title>
<script type="application/ld+json">{"@type":"Product","name":"Velvet Lip Tint","brand":{"name":"Glowbrand"}}</script>
<style>.x{color:red}</style><script>var secret = "Talc, Mica";</script></head><body>
<h1>Velvet Lip Tint</h1>
<ul class="swatches">
  <li><button aria-label="101 Rosewood" style="background-color:#A0525C"></button></li>
  <li><button data-color="#c33" title="Cherry Pop"></button></li>
  <li><img class="swatch" alt="Nude Beige" src="/img/swatch-nude.png"></li>
</ul>
<div class="ingredients"><p>Ingredients: Aqua, Dimethicone, 1,2-Hexanediol, Mica (CI 77019), Glycerin.</p><p>May contain: CI 15850.</p></div>
<!-- a comment with Parfum -->
</body></html>`;
const parts = pageParts(PAGE, "https://glowbrand.example/products/velvet-lip-tint");

ok(parts.title === "Velvet Lip Tint | Glowbrand", "the title");
ok(/"Velvet Lip Tint"/.test(parts.ld), "JSON-LD kept");
ok(!/secret|color:red|Parfum/.test(parts.text), "scripts, styles and comments are not page text");
ok(/Aqua, Dimethicone, 1,2-Hexanediol/.test(parts.text), "the ingredient text is page text");
ok(JSON.stringify(parts.colours) === JSON.stringify([{ name: "101 Rosewood", hex: "#A0525C" }, { name: "Cherry Pop", hex: "#CC3333" }]), "colour codes beside shade names (3-digit made 6): " + JSON.stringify(parts.colours));
ok(parts.swatches.length === 1 && parts.swatches[0].name === "Nude Beige" && parts.swatches[0].src === "https://glowbrand.example/img/swatch-nude.png", "swatch pictures with absolute https address");
ok(flat("Ruby Woo (Matte)") === "ruby woo matte", "flat compare");

// an honest answer
const good = checkAnswer(ai({ isProductPage: true, isMakeup: true, name: "Velvet Lip Tint", brand: "Glowbrand", cosmeticType: "Lip tint",
    ingredientsText: "Ingredients: Aqua, Dimethicone, 1,2-Hexanediol, Mica (CI 77019), Glycerin. May contain: CI 15850.",
    shades: [{ name: "101 Rosewood", code: "101" }, { name: "Cherry Pop", code: "" }, { name: "Nude Beige", code: "" }] }), parts);
ok(good.found && good.name === "Velvet Lip Tint" && good.cosmeticType === "Lip tint", "name and type kept");
ok(good.ingredientsText.startsWith("Aqua, Dimethicone") && !good.dropped.ingredients, "the statement on the page is kept, heading removed");
ok(good.shades.length === 3, "three shades");
ok(good.shades[0].hex === "#A0525C" && good.shades[0].code === "101", "colour and code taken from the page");
ok(good.shades[2].hex === "" && good.shades[2].swatch.endsWith("swatch-nude.png"), "no colour code: the swatch picture is passed on");

// invented values are dropped
const lying = checkAnswer(ai({ isProductPage: true, isMakeup: true, name: "Velvet Lip Tint Supreme", brand: "Glowbrand", cosmeticType: "Lipstick",
    ingredientsText: "Aqua, Parfum, Benzyl Alcohol, Limonene, Linalool", shades: [{ name: "Midnight Plum", code: "999" }, { name: "Cherry Pop", code: "77" }] }), parts);
ok(lying.found, "still a result (shades on the page)");
ok(lying.name === "" && lying.dropped.name, "a name that is not on the page is dropped");
ok(lying.ingredientsText === "" && lying.dropped.ingredients, "an ingredient list that is not on the page is dropped");
ok(lying.shades.length === 1 && lying.shades[0].name === "Cherry Pop" && lying.dropped.shades === 1, "an invented shade is dropped");
ok(lying.shades[0].code === "", "a code not printed on the page is dropped");
ok(lying.shades[0].hex === "#CC3333", "the colour still comes from the page, never from the AI");

// the AI joined two lines: pieces on the page are kept when they are most of it
const joined = checkAnswer(ai({ isProductPage: true, isMakeup: true, name: "Velvet Lip Tint", ingredientsText: "Aqua, Dimethicone, 1,2-Hexanediol, Mica (CI 77019), Glycerin, CI 15850", shades: [] }), parts);
ok(joined.ingredientsText.includes("CI 15850") && !joined.dropped.ingredients, "a joined statement whose pieces are all on the page is kept");

ok(checkAnswer(ai({ isProductPage: false }), parts).why === "not-product", "a list page is refused");
ok(checkAnswer(ai({ isProductPage: true, isMakeup: false, name: "Velvet Lip Tint" }), parts).why === "not-makeup", "not make-up is refused");
ok(checkAnswer({ candidates: [{ content: { parts: [{ text: "sorry" }] } }] }, parts).why === "no-answer", "no JSON");
ok(checkAnswer(ai({ isProductPage: true, isMakeup: true, name: "Other Thing", ingredientsText: "Lanolin, Beeswax, Paraffin", shades: [] }), parts).why === "nothing-on-page", "nothing confirmed = no result");

// a Shopify-style page: the statement is only in JSON inside a <script>, with escaped tags (as on a real brand store, 29 Nov 2026)
const SHOP = `<html><head><title>Matte Kit</title></head><body><h1>Matte Kit</h1>
<script type="application/json">{"description":"\\u003cp\\u003eliquid lipstick ingredients: Isododecane, Mica, Water (Aqua), Iron Oxides (CI 77491).\\u003c\\/p\\u003e"}</script></body></html>`;
const shopParts = pageParts(SHOP, "https://shop.example/products/matte-kit");
ok(/INGREDIENT STATEMENTS IN THE PAGE DATA:\nliquid lipstick ingredients: Isododecane, Mica, Water \(Aqua\), Iron Oxides \(CI 77491\)/.test(shopParts.text), "a statement kept in script JSON is read: " + shopParts.text.slice(0, 160));
const fromShop = checkAnswer(ai({ isProductPage: true, isMakeup: true, name: "Matte Kit", ingredientsText: "Isododecane, Mica, Water (Aqua), Iron Oxides (CI 77491).", shades: [] }), shopParts);
ok(fromShop.ingredientsText.startsWith("Isododecane") && !fromShop.dropped.ingredients, "...and an answer copied from it passes the page check");
ok(!/Isododecane/.test(pageParts(`<script>var x = "Isododecane, Mica";</script><p>Hello there friend, a page with text</p>`, "https://a.example/").text), "a script without an ingredients statement is still not page text");

// safe fetching: no http, no private address, redirects checked again
const publicDns = async () => [{ address: "93.184.216.34" }];
const privateDns = async (host) => [{ address: host === "inside.example" ? "10.0.0.5" : "93.184.216.34" }];
ok((await fetchPage("http://glowbrand.example/p", { lookup: publicDns })).why === "not-https", "http refused");
ok((await fetchPage("https://user:pw@glowbrand.example/p", { lookup: publicDns })).why === "bad-link", "a link with a password refused");
ok((await fetchPage("https://inside.example/p", { lookup: privateDns })).why === "private", "a private address refused");
const hops = [];
const fakeFetch = async (url) => { hops.push(url); return url.includes("glowbrand") ? { status: 302, ok: false, headers: { get: () => "https://inside.example/admin" } } : { status: 200, ok: true, text: async () => "secret" }; };
ok((await fetchPage("https://glowbrand.example/p", { lookup: privateDns, fetcher: fakeFetch })).why === "private" && hops.length === 1, "a redirect to a private address is refused before it is asked");
const okFetch = async () => ({ status: 200, ok: true, headers: { get: () => null }, text: async () => "<html>fine</html>" });
const fine = await fetchPage("https://glowbrand.example/p", { lookup: publicDns, fetcher: okFetch });
ok(fine.ok && fine.text === "<html>fine</html>", "a public page is read");
const blocked = await fetchPage("https://glowbrand.example/p", { lookup: publicDns, fetcher: async () => ({ status: 403, ok: false, headers: { get: () => null } }) });
ok(blocked.why === "blocked", "a site that refuses robots says so");

// swatch pictures (3c): pictures only, never an SVG, at most 200 KB
const picHeaders = (type) => ({ get: (h) => (h.toLowerCase() === "content-type" ? type : null) });
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pic = await fetchPage("https://cdn.example/swatch.png", { lookup: publicDns, picture: true, fetcher: async () => ({ status: 200, ok: true, headers: picHeaders("image/png"), arrayBuffer: async () => png }) });
ok(pic.ok && pic.type === "image/png" && pic.bytes.equals(png), "a png swatch is read as bytes");
const svg = await fetchPage("https://cdn.example/swatch.svg", { lookup: publicDns, picture: true, fetcher: async () => ({ status: 200, ok: true, headers: picHeaders("image/svg+xml"), arrayBuffer: async () => Buffer.from("<svg/>") }) });
ok(!svg.ok && svg.why === "not-picture", "an SVG is refused");
const big = await fetchPage("https://cdn.example/big.jpg", { lookup: publicDns, picture: true, fetcher: async () => ({ status: 200, ok: true, headers: picHeaders("image/jpeg"), arrayBuffer: async () => Buffer.alloc(300 * 1024) }) });
ok(!big.ok && big.why === "too-large", "a picture over 200 KB is refused");
ok((await fetchPage("https://inside.example/s.png", { lookup: privateDns, picture: true })).why === "private", "a picture on a private address is refused");

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
