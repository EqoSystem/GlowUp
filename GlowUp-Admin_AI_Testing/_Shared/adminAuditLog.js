

import { db } from "../_Database/firebase-console.js";
import { collection, query, orderBy, limit, where } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getDocs, AUDIT_COLLECTION } from "./adminStore.js";
import { dialogFrame } from "./adminShell.js";
import { headline, lines } from "./activityWords.js";

const SHOW = 60;
function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function whenOf(record) {
    const seconds = record.at && typeof record.at.toDate === "function" ? record.at.toDate().getTime() / 1000 : Number(record.atUnix) || 0;
    return seconds ? new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
}

/** The activity log. With { uid } it shows that admin's own records only (the profile menu's "My activity log"). */
export async function openAuditLog(options) {
    const mine = options && typeof options.uid === "string" && options.uid ? options.uid : "";
    const frame = dialogFrame(mine ? "My activity log" : "Admin activity log", () => frame.close());
    frame.box.classList.add("wide");
    const intro = make("p", "modal-intro", mine ? "Only the changes you made on this website, newest first. Records cannot be edited or deleted." : "Every change made on this website is recorded here with the admin who made it. Records cannot be edited or deleted. Changes made by the phone app (new scans, pending entries) are not admin changes and are not listed.");
    const list = make("div", "audit-list");
    list.append(make("p", "muted small", "Loading..."));
    const foot = make("div", "modal-actions");
    const close = make("button", "cancel-btn", "Close");
    close.type = "button";
    close.addEventListener("click", () => frame.close());
    foot.append(close);
    frame.box.append(intro, list, foot);
    try {
        const snapshot = await getDocs(mine ? query(collection(db, AUDIT_COLLECTION), where("uid", "==", mine), limit(300)) : query(collection(db, AUDIT_COLLECTION), orderBy("at", "desc"), limit(SHOW)));
        list.replaceChildren();
        if (mine && snapshot.empty) { list.append(make("p", "muted small", "You have not changed anything on this website yet.")); return; }
        if (snapshot.empty) { list.append(make("p", "muted small", "No changes recorded yet. Recording started on 6 November 2026.")); return; }
        const records = [];
        snapshot.forEach((d) => records.push(d.data()));
        if (mine) records.sort((a, b) => (Number(b.atUnix) || 0) - (Number(a.atUnix) || 0)).splice(SHOW);
        records.forEach((record) => {
            const row = make("details", "audit-row");
            const summary = make("summary", "");
            // the admin's own log does not repeat their address on every row
            const who = mine ? "" : ` · ${record.email || "unknown admin"}`;
            summary.append(make("b", "", whenOf(record)), document.createTextNode(`${who} · ${headline(record)}`));
            row.append(summary);
            const items = make("ul", "confirm-list");
            lines(record).forEach((text) => items.append(make("li", "", text)));
            row.append(items);
            list.append(row);
        });
    } catch (error) {
        console.error("The activity log could not be read:", error);
        list.replaceChildren(make("p", "table-message error", "The activity log could not be read. Check the connection and try again."));
    }
}
