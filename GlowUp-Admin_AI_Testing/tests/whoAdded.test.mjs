import assert from "node:assert/strict";
import { personOf, createWhoAdded, addedByHtml } from "../_Shared/whoAdded.js";

const docs = {
    "admins/a1": { name: "Maria Dela Cruz Santos", email: "m@x.ph" }, "adminRequests/a1": { firstName: "Maria", lastName: "Santos" },
    "admins/a2": { name: "", email: "n@x.ph" },
    "users/u1": { firstName: " Ana ", middleName: "B", lastName: "Reyes", email: "a@x.ph" }
};
let reads = 0;
const read = async (c, id) => { reads++; if (id === "boom") throw new Error("denied"); return docs[`${c}/${id}`] || null; };

assert.deepEqual(await personOf("a1", read), { name: "Maria Santos", kind: "Admin" });
assert.deepEqual(await personOf("a2", read), { name: "Name not set", kind: "Admin" });        // never the e-mail
assert.deepEqual(await personOf("u1", read), { name: "Ana Reyes", kind: "User" });
assert.deepEqual(await personOf("gone", read), { name: "Unknown account", kind: "" });
assert.deepEqual(await personOf("boom", read), { name: "Unknown account", kind: "" });

const who = createWhoAdded(read);
const esc = (t) => t.replace(/</g, "&lt;");
assert.match(addedByHtml(who, "", esc), /Not recorded/);
assert.match(addedByHtml(who, "u1", esc), /sk-line/);
assert.equal(await who.need(["u1", "u1", ""]), true);
reads = 0;
assert.equal(await who.need(["u1"]), false);
assert.equal(reads, 0);
assert.match(addedByHtml(who, "u1", esc), /Ana Reyes.*User/);
console.log("whoAdded: ok");
