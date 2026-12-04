// What a 401 from the site's own server functions (api/_adminAuth.js adminCheck) means, in words for the admin.
// 4 Dec 2026: before, every refusal said "Sign in again", even when signing in again could not help.
const WORDS = {
    "no-token": "This tab is not signed in any more. Sign in again, then try once more.",
    "token-expired": "Your sign-in has expired. Sign out, sign in again, then try once more.",
    "token-rejected": "The server did not accept this tab's sign-in. Sign out, sign in again, then try once more.",
    "user-disabled": "This account is disabled. Ask the owner to enable it.",
    "not-admin": "This account is not in the admin list. Ask the owner to add it in Admin Management.",
    "admin-inactive": "This admin account is archived or in the Recycle Bin. Ask the owner to restore it.",
    "check-failed": "The sign-in check could not reach Google this time. Try again in a minute."
};

/** The sentence for the server's `reason`; an unknown or missing reason gives the old general advice. */
export const signInWords = (reason) => WORDS[String(reason || "")] || "Sign in again, then try once more.";
