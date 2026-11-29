// node tests/swatchColour.test.mjs  -  the colour of a swatch picture (_Shared/swatchColour.js swatchHex)
import { swatchHex } from "../_Shared/swatchColour.js";

let checks = 0, failed = 0;
const same = (a, b, label) => { checks++; if (a !== b) { failed++; console.log(`FAIL ${label}: got ${a}, expected ${b}`); } };

// a picture: fill(x, y) -> [r, g, b, a]
function picture(size, fill) {
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const [r, g, b, a] = fill(x, y); data.set([r, g, b, a], (y * size + x) * 4); }
    return data;
}
const S = 48;

same(swatchHex(picture(S, () => [160, 82, 92, 255]), S, S), "#A0525C", "one flat colour");
same(swatchHex(picture(S, (x, y) => (x < 6 || y < 6 || x > 41 || y > 41 ? [0, 0, 0, 255] : [204, 51, 51, 255])), S, S), "#CC3333", "a dark border is left out");
same(swatchHex(picture(S, (x, y) => ((x - 24) ** 2 + (y - 24) ** 2 < 15 ** 2 ? [196, 160, 140, 255] : [255, 255, 255, 0])), S, S), "#C4A08C", "a round swatch on a see-through background");
same(swatchHex(picture(S, (x, y) => ((x - 24) ** 2 + (y - 24) ** 2 < 15 ** 2 ? [120, 60, 40, 255] : [255, 255, 255, 255])), S, S), "#783C28", "a round swatch on a white background");
same(swatchHex(picture(S, (x, y) => (x > 20 && x < 26 && y > 20 && y < 26 ? [255, 255, 250, 255] : [90, 30, 60, 255])), S, S), "#5A1E3C", "a small shine does not move the colour");
same(swatchHex(picture(S, (x, y) => (y === 24 ? [0, 0, 0, 255] : [210, 150, 120, 255])), S, S), "#D29678", "a thin printed line does not move the colour (median)");
same(swatchHex(picture(S, () => [255, 255, 255, 255]), S, S), "", "an all-white picture gives no colour");
same(swatchHex(picture(S, () => [10, 10, 10, 0]), S, S), "", "an empty picture gives no colour");
same(swatchHex(picture(4, () => [17, 34, 51, 255]), 4, 4), "#112233", "a tiny picture");

console.log(`checks made: ${checks}`);
console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exit(failed ? 1 : 0);
