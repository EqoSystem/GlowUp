// "Added by" in the review queues (3 December 2026): the account id saved on an entry becomes a first and last name,
// marked User or Admin. Read live from the account records; the name is never copied into the catalogue, never an e-mail.
const clean = (value) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
const fullName = (data) => data ? clean([data.firstName, data.lastName].map(clean).filter(Boolean).join(" ")) : "";

/** read(collection, id) -> the document's data or null. */
export async function personOf(uid, read) {
    const safe = (collection) => read(collection, uid).catch(() => null);
    const admin = await safe("admins");
    if (admin) return { name: fullName(await safe("adminRequests")) || clean(admin.name) || "Name not set", kind: "Admin" };
    const user = await safe("users");
    if (user) return { name: fullName(user) || clean(user.name) || "Name not set", kind: "User" };
    return { name: "Unknown account", kind: "" };
}

export function createWhoAdded(read) {
    const known = new Map(), asked = new Map();
    return {
        get: (uid) => known.get(uid) || null,
        /** Looks up the ids not seen yet. True when something new arrived, so the table is drawn again. */
        async need(uids) {
            const fresh = Array.from(new Set(uids)).filter((uid) => uid && !asked.has(uid));
            fresh.forEach((uid) => asked.set(uid, personOf(uid, read).then((person) => known.set(uid, person))));
            await Promise.all(fresh.map((uid) => asked.get(uid)));
            return fresh.length > 0;
        }
    };
}

/** The cell's HTML. `escape` is the page's own HTML escaper. */
export function addedByHtml(who, uid, escape) {
    if (!uid) return `<span class="muted">Not recorded</span>`;
    const person = who.get(uid);
    if (!person) return `<span class="sk sk-line" aria-hidden="true"></span>`;
    return `<span class="who-name">${escape(person.name)}</span>${person.kind ? ` <span class="chip who-kind">${person.kind}</span>` : ""}`;
}
