// api/_adminAuth.js adminCheck: every refusal has its own reason (4 Dec 2026). Google is replaced by canned answers.
import { createRequire } from "node:module";
import { signInWords } from "../_Shared/signInWords.js";
const require = createRequire(import.meta.url);
const { adminCheck, adminUid } = require("../api/_adminAuth.js");

let checks = 0, failed = 0;
const check = (ok, what) => { checks++; if (!ok) { failed++; console.error("FAILED: " + what); } };
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const admin = (fields) => json(200, { fields });
function google({ lookup, entry }) {
    globalThis.fetch = async (url) => (String(url).includes("identitytoolkit") ? lookup() : entry());
}
const quiet = console.warn; const logged = []; console.warn = (line) => logged.push(line);

const cases = [
    ["", null, null, "no-token"],
    ["t", () => json(400, { error: { message: "TOKEN_EXPIRED" } }), null, "token-expired"],
    ["t", () => json(400, { error: { message: "INVALID_ID_TOKEN" } }), null, "token-rejected"],
    ["t", () => json(400, { error: { message: "USER_DISABLED" } }), null, "user-disabled"],
    ["t", () => json(503, {}), null, "check-failed"],
    ["t", () => json(200, { users: [{ localId: "abcdefghij" }] }), () => json(404, {}), "not-admin"],
    ["t", () => json(200, { users: [{ localId: "abcdefghij" }] }), () => json(403, {}), "not-admin"],
    ["t", () => json(200, { users: [{ localId: "abcdefghij" }] }), () => admin({ status: { stringValue: "archived" } }), "admin-inactive"],
    ["t", () => json(200, { users: [{ localId: "abcdefghij" }] }), () => admin({ inBin: { booleanValue: true } }), "admin-inactive"],
    ["t", () => { throw Object.assign(new Error("x"), { name: "AbortError" }); }, null, "check-failed"],
    ["t", () => json(200, { users: [{ localId: "abcdefghij" }] }), () => admin({ status: { stringValue: "active" } }), ""],
    ["t", () => json(200, { users: [{ localId: "abcdefghij" }] }), () => admin({}), ""]
];
for (const [token, lookup, entry, want] of cases) {
    google({ lookup: lookup || (() => json(500, {})), entry: entry || (() => json(500, {})) });
    const got = await adminCheck(token);
    check(got.reason === want, `reason ${JSON.stringify(got.reason)} wanted ${JSON.stringify(want)}`);
    check(want ? got.uid === "" || got.reason !== "" : got.uid === "abcdefghij", "uid for " + want);
    check((await adminUid(token)) === (want ? "" : "abcdefghij"), "adminUid for " + want);
    if (want) check(signInWords(want) !== signInWords("something-else"), "own words for " + want);
}
check(logged.every((line) => !line.includes("abcdefghij") && !/\bt\b.*token/.test(line)), "the log never has the whole uid or the token");
check(logged.some((line) => line.includes("[admin-check] refused: not-admin")), "a refusal is logged");
console.warn = quiet;
console.log(`checks made: ${checks}`);
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
