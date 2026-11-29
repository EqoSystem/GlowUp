// Shade colours from the brand's own swatch pictures (29 Nov 2026, panel revision: "the system converts the shades into hex
// code; the admin should not convert them on another website").
// A swatch is the small coloured picture a product page shows for each shade. The browser may not read the pixels of a
// picture from another website, so api/official-page.js fetches the pictures (safely) and hands them back; here they are
// drawn on a hidden canvas and the colour of the middle is turned into a hex code.
// The colour is the brand's screen picture, not a measured colour: shades from it are marked "Needs review".

/**
 * The colour of a swatch picture. rgba: the pixels (4 numbers each, as canvas getImageData gives them), width x height.
 * Uses the middle 60 percent (edges are often a border or a shadow), leaves out see-through and nearly white pixels
 * (background, shine), and takes the MEDIAN of each channel, so a highlight or a printed letter does not move the colour.
 * Returns "#RRGGBB", or "" when too few pixels are left (an empty or white picture).
 */
export function swatchHex(rgba, width, height) {
    const x0 = Math.floor(width * 0.2), x1 = Math.ceil(width * 0.8), y0 = Math.floor(height * 0.2), y1 = Math.ceil(height * 0.8);
    const r = [], g = [], b = [];
    for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
            const i = (y * width + x) * 4;
            if (rgba[i + 3] < 128) continue;                                           // see-through
            if (rgba[i] > 245 && rgba[i + 1] > 245 && rgba[i + 2] > 245) continue;     // white background or shine
            r.push(rgba[i]); g.push(rgba[i + 1]); b.push(rgba[i + 2]);
        }
    }
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    if (r.length < Math.max(4, area * 0.15)) return "";
    const median = (list) => { list.sort((p, q) => p - q); return list[Math.floor(list.length / 2)]; };
    return "#" + [median(r), median(g), median(b)].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Browser only. { url: data URL } in, { url: "#RRGGBB" } out (a picture that cannot be read is left out). */
export async function hexOfPictures(images) {
    const out = {};
    for (const { url, data } of images) {
        try {
            const picture = new Image();
            picture.decoding = "async";
            await new Promise((resolve, reject) => { picture.onload = resolve; picture.onerror = reject; picture.src = data; });
            const size = 48;                                                 // small is enough for one colour, and fast
            const canvas = document.createElement("canvas");
            canvas.width = size; canvas.height = size;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            context.drawImage(picture, 0, 0, size, size);
            const hex = swatchHex(context.getImageData(0, 0, size, size).data, size, size);
            if (hex) out[url] = hex;
        } catch (error) { /* a picture that cannot be drawn is simply left out */ }
    }
    return out;
}

/** Browser only. Asks api/official-page.js for the pictures and reads their colours. token: the admin's ID token. */
export async function swatchColours(urls, token) {
    const list = Array.from(new Set(urls)).slice(0, 24);
    if (!list.length) return {};
    try {
        const response = await fetch("/api/official-page", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ swatches: list }) });
        if (!response.ok) return {};
        const answer = await response.json();
        return await hexOfPictures(Array.isArray(answer.images) ? answer.images : []);
    } catch (error) { return {}; }
}

/** The browser's own colour picker that reads any pixel on the screen (Chrome and Edge; not Firefox or Safari). */
export const canPickFromScreen = () => typeof window !== "undefined" && "EyeDropper" in window;

/** Opens the screen colour picker. Returns "#RRGGBB", or "" when the admin pressed Escape. */
export async function pickFromScreen() {
    if (!canPickFromScreen()) return "";
    try {
        const result = await new window.EyeDropper().open();
        const hex = String(result && result.sRGBHex || "");
        if (/^#[0-9a-f]{6}$/i.test(hex)) return hex.toUpperCase();
        const rgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(hex);                  // some versions answer rgb(...)
        return rgb ? "#" + rgb.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("").toUpperCase() : "";
    } catch (error) { return ""; }                                              // Escape or a click outside: nothing picked
}
