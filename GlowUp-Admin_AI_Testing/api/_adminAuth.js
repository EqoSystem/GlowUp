const PROJECT = "glowup-admin-portal";
const FIREBASE_WEB_KEY = "AIzaSyAkb23xQ69a2Q4tpucGty9yDEoH0ab1JDM";
const KEY_REFERER = "https://glowup-admin-snowy.vercel.app/";

async function withTimeout(url, options, seconds) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), seconds * 1000);
    try { return await fetch(url, { ...options, signal: stop.signal }); } finally { clearTimeout(timer); }
}

/**
 * Who sent this request, and if it is not an active admin, why not (4 Dec 2026: a bare 401 could not be told apart).
 * -> { uid, reason }. reason is "" for an active admin, otherwise one of:
 *   no-token        the browser sent no sign-in token (the tab is signed out)
 *   token-expired   Google says the token has expired
 *   token-rejected  Google refused the token (INVALID_ID_TOKEN, USER_NOT_FOUND, ...); `detail` has Google's word
 *   user-disabled   the account is disabled in Firebase Authentication
 *   not-admin       the account has no admins/{uid} record (or may not read it)
 *   admin-inactive  the admins record is archived or in the Recycle Bin
 *   check-failed    Google could not be reached in time; `detail` says which step
 * The reason (never the token, never an e-mail) is written to the function log so it shows in Vercel's logs.
 */
async function adminCheck(idToken) {
    const result = await check(idToken).catch((error) => ({ uid: "", reason: "check-failed", detail: error && error.name === "AbortError" ? "timeout" : "network" }));
    if (result.reason) console.warn(`[admin-check] refused: ${result.reason}${result.detail ? " (" + result.detail + ")" : ""}${result.uid ? " uid " + result.uid.slice(0, 6) + "..." : ""}`);
    return result;
}

async function check(idToken) {
    if (!idToken) return { uid: "", reason: "no-token" };
    const who = await withTimeout("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FIREBASE_WEB_KEY,
        { method: "POST", headers: { "Content-Type": "application/json", Referer: KEY_REFERER }, body: JSON.stringify({ idToken }) }, 10);
    if (!who.ok) {
        const word = String((((await who.json().catch(() => ({}))) || {}).error || {}).message || who.status);
        if (/TOKEN_EXPIRED/i.test(word)) return { uid: "", reason: "token-expired", detail: word };
        if (/USER_DISABLED/i.test(word)) return { uid: "", reason: "user-disabled", detail: word };
        if (who.status >= 500 || who.status === 429) return { uid: "", reason: "check-failed", detail: "lookup " + word };
        return { uid: "", reason: "token-rejected", detail: word };
    }
    const user = ((await who.json()).users || [])[0];
    if (!user || !user.localId) return { uid: "", reason: "token-rejected", detail: "no user" };
    if (user.disabled) return { uid: user.localId, reason: "user-disabled" };
    const entry = await withTimeout(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/admins/${encodeURIComponent(user.localId)}`,
        { headers: { Authorization: "Bearer " + idToken } }, 10);
    if (entry.status === 404 || entry.status === 403) return { uid: user.localId, reason: "not-admin", detail: "admins record " + entry.status };
    if (!entry.ok) return { uid: user.localId, reason: "check-failed", detail: "admins record " + entry.status };
    // an archived or binned admin keeps the record but loses access (same as isAdmin() in firestore.rules)
    const f = ((await entry.json().catch(() => ({}))) || {}).fields || {};
    const status = (f.status && f.status.stringValue) || "active";
    if (status !== "active" || (f.inBin && f.inBin.booleanValue === true)) return { uid: user.localId, reason: "admin-inactive", detail: "status " + status };
    return { uid: user.localId, reason: "" };
}

/** The uid of the active admin who sent the token, or "" (callers that only need yes or no). */
async function adminUid(idToken) {
    const { uid, reason } = await adminCheck(idToken);
    return reason ? "" : uid;
}

module.exports = { adminUid, adminCheck };
