









import { dialogFrame } from "./adminShell.js";
import { matchesSearch } from "./glowupRules.js";
import { sameKey, toList } from "./adminCommon.js";
import { nameVariants } from "./ingredientPaste.js";

export const SHOW_AT_MOST = 8;
export const SEARCH_FROM_LETTERS = 2;
export const OFFER_CREATE = true;
export const WORDS = {
    placeholder: "Search the ingredient library, for example Niac...",
    nothing: "No ingredient in the library matches.",
    create: (name) => `+ Create new ingredient "${name}"`,
    linked: "In the ingredient library",
    unlinked: "Not in the ingredient library yet. Click to create it.",
    remove: (name) => `Remove ${name}`,
    edit: (name) => `Correct ${name}`,
    fix: "Click the pencil to correct it.",
    addToCurator: "+ Add to Curator",
    note: "Note for this product only (a different warning, or how much of it is in this formula)",
    noteSet: (text) => `Product note: ${text}`
};
export const EDIT_MATCHES = 4;            // Curator names offered under a chip being corrected
const PENCIL = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
export const NOTE_MAX_CHARS = 160;
export const MAX_NOTES = 80;

const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};


const toAliases = (typed, name) => String(typed || "").split(",").map((a) => a.replace(/\s+/g, " ").trim()).filter((a) => a && a.toLowerCase() !== String(name).toLowerCase());










export function mountIngredientPicker(options) {
    const { textarea, search, results, pills } = options;
    search.placeholder = WORDS.placeholder;
    let shown = [], active = -1;


    const notes = new Map();

    // options.split (29 Nov 2026): the product form passes the label reader (ingredientPaste.js), so 1,2-Hexanediol stays one name.
    // options.read / options.join (30 Nov 2026, INCI parser): the same reader with the place where "May contain" starts, so adding or
    // removing a chip keeps the colours of some shades in their own group (written back as "..., May contain: CI 77491, ...")
    const read = () => (options.read ? options.read(textarea.value) : { names: (options.split || toList)(textarea.value), mayContainFrom: -1 });
    const names = () => read().names;
    let mayFrom = -1;                                   // the "May contain" place of the list being written
    const write = (list, from = mayFrom) => {
        textarea.value = options.join ? options.join(list, from) : list.join(", ");
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
    };
    // a name is in the library under any of its spellings: "AQUA / WATER" finds an entry called Water, "Water (Aqua)" one called Aqua
    const libraryEntry = (name) => {
        const keys = new Set(nameVariants(name).map(sameKey));
        return options.library().find((entry) => [entry.name, entry.techName, ...(entry.aliases || [])].some((n) => keys.has(sameKey(n)))) || null;
    };

    function add(name) {
        const clean = String(name || "").replace(/\s+/g, " ").trim();
        if (!clean) return;
        const { names: list, mayContainFrom } = read();
        // a chosen ingredient joins the main list, before the "May contain" colours
        if (!list.some((n) => sameKey(n) === sameKey(clean))) {
            if (mayContainFrom >= 0) { list.splice(mayContainFrom, 0, clean); write(list, mayContainFrom + 1); } else write(list.concat(clean), -1);
        }
        closeResults();
        search.value = "";
        if (options.onChange) options.onChange();
    }
    function remove(name) {
        notes.delete(sameKey(name));
        const { names: list, mayContainFrom } = read();
        const at = list.findIndex((n) => sameKey(n) === sameKey(name));
        const from = mayContainFrom >= 0 && at >= 0 && at < mayContainFrom ? mayContainFrom - 1 : mayContainFrom;
        write(list.filter((n) => sameKey(n) !== sameKey(name)), from);
        if (options.onChange) options.onChange();
    }


    // QA 2 Dec 2026 (owner): one colour per ingredient. Green (.ok) = matched in the Ingredient Curator: read-only, no pencil.
    // Red (.bad) = not matched (misspelt, not an INCI name, or not in the Curator yet): a pencil corrects it in place, and the
    // chip is checked again at once. Green means "recognised", not "safe". The older classes (linked, unlinked, inci, unknown)
    // stay on the chip as markers for the tests; the colours come from .ok / .bad only.
    function refresh() {
        pills.replaceChildren();
        const { names: list, mayContainFrom } = read();
        mayFrom = mayContainFrom;
        list.forEach((name, at) => {
            const linked = !!libraryEntry(name);
            // options.identify(name) (30 Nov 2026): { state: "inci", inci, cosingId } | { state: "none", suggestion } | null (list not loaded)
            const id = !linked && options.identify ? options.identify(name) : null;
            const kind = linked ? " ok linked" : " bad unlinked" + (id && id.state === "inci" ? " inci" : id && id.state === "none" ? " unknown" : "");
            const pill = make("span", "ing-pill" + kind + (mayContainFrom >= 0 && at >= mayContainFrom ? " maybe" : ""));
            pill.dataset.name = name;
            const label = make("span", "ing-pill-name", name);
            const said = [];
            if (mayContainFrom >= 0 && at >= mayContainFrom) said.push("May contain: only in some shades.");
            if (linked) said.push(WORDS.linked + ".");
            else if (id && id.state === "inci") said.push(`Official INCI name${sameKey(id.inci) === sameKey(name) ? "" : " (" + id.inci + ")"}${id.cosingId ? ", EU CosIng id " + id.cosingId : ""}. ${WORDS.unlinked}`);
            else if (id && id.state === "none") said.push(`Not a known INCI name: check the spelling on the pack.${id.suggestion ? " Did you mean " + id.suggestion + "?" : ""} ${WORDS.fix}`);
            else said.push(WORDS.unlinked);
            pill.title = said.join(" ");
            const x = make("button", "ing-pill-x");
            x.type = "button";
            x.setAttribute("aria-label", WORDS.remove(name));
            x.textContent = "×";
            x.addEventListener("click", () => remove(name));
            // 2 Dec 2026 (owner): no Caution note or Percentage per ingredient any more, so the pill has no note button. Notes saved
            // before stay with the product (the list of notes is still read and written back unchanged).
            if (linked) pill.append(label, x);
            else {
                const edit = make("button", "ing-pill-edit");
                edit.type = "button";
                edit.setAttribute("aria-label", WORDS.edit(name));
                edit.innerHTML = PENCIL;                          // a fixed icon, no data in it
                edit.addEventListener("click", () => startEdit(pill, name));
                pill.append(label, edit, x);
            }
            pills.appendChild(pill);
        });
    }
    textarea.addEventListener("input", refresh);

    // after a change, the keyboard stays on the same chip (its pencil if it is still red, else its remove button)
    function focusChip(name) {
        const chip = Array.from(pills.children).find((p) => sameKey(p.dataset.name || "") === sameKey(name));
        const target = chip && (chip.querySelector(".ing-pill-edit") || chip.querySelector(".ing-pill-x"));
        if (target) target.focus();
    }

    // the pencil: the name becomes a small text box in the same chip, with the INCI spelling to use and Curator names close
    // to what is typed under it. Enter or leaving the box saves, Escape cancels. replace() keeps the place in the list and
    // drops the chip if the corrected name is listed already (no duplicates).
    function startEdit(pill, name) {
        pill.classList.add("editing");
        const input = make("input", "ing-pill-input");
        input.type = "text"; input.value = name; input.maxLength = 120; input.autocomplete = "off"; input.spellcheck = false;
        input.setAttribute("aria-label", WORDS.edit(name));
        input.size = Math.max(8, Math.min(40, name.length + 2));
        const pop = make("div", "ing-pill-pop");
        pop.setAttribute("role", "group"); pop.setAttribute("aria-label", "Suggestions");
        let done = false;
        const finish = (value) => {
            if (done) return;
            done = true;
            const clean = String(value || "").replace(/\s+/g, " ").trim();
            const changed = clean && clean !== name;
            if (changed) replace(name, clean); else refresh();
            focusChip(changed ? clean : name);
        };
        const option = (text, onPick, className = "") => {
            const b = make("button", "ing-pop-opt" + className, text);
            b.type = "button";
            b.addEventListener("mousedown", (event) => event.preventDefault());   // the box keeps focus, so blur does not save first
            b.addEventListener("click", onPick);
            return b;
        };
        const paintPop = () => {
            pop.replaceChildren();
            const typed = input.value.replace(/\s+/g, " ").trim();
            if (!typed) { pop.hidden = true; return; }
            const seen = new Set([sameKey(typed)]);
            const id = !libraryEntry(typed) && options.identify ? options.identify(typed) : null;
            if (id && id.state === "none" && id.suggestion && !seen.has(sameKey(id.suggestion))) {
                seen.add(sameKey(id.suggestion));
                pop.append(option(`Did you mean ${id.suggestion}?`, () => finish(id.suggestion), " suggest"));
            }
            if (typed.length >= SEARCH_FROM_LETTERS) {
                options.library().filter((entry) => !seen.has(sameKey(entry.name)) && matchesSearch(typed, [entry.name, entry.techName, ...(entry.aliases || [])]))
                    .slice(0, EDIT_MATCHES).forEach((entry) => { seen.add(sameKey(entry.name)); pop.append(option(entry.name, () => finish(entry.name))); });
            }
            if (!libraryEntry(typed)) pop.append(option(WORDS.addToCurator, () => { done = true; refresh(); openCreate(typed, name); }, " add"));
            pop.hidden = pop.children.length === 0;
        };
        input.addEventListener("input", paintPop);
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") { event.preventDefault(); finish(input.value); }
            else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(name); }
        });
        input.addEventListener("blur", () => setTimeout(() => { if (!pill.contains(document.activeElement)) finish(input.value); }, 120));
        pill.querySelector(".ing-pill-name").replaceWith(input);
        const pencil = pill.querySelector(".ing-pill-edit");
        if (pencil) pencil.remove();
        pill.append(pop);
        paintPop();
        input.focus();
        input.select();
    }


    function closeResults() {
        results.hidden = true; active = -1; shown = [];
        results.replaceChildren();
        search.setAttribute("aria-expanded", "false");
        search.removeAttribute("aria-activedescendant");
    }
    function paintActive() {
        Array.from(results.children).forEach((row, index) => { row.classList.toggle("active", index === active); row.setAttribute("aria-selected", String(index === active)); });
        if (active >= 0 && results.children[active]) search.setAttribute("aria-activedescendant", results.children[active].id);
    }
    function openResults() {
        const typed = search.value.trim();
        results.replaceChildren();
        shown = [];
        if (typed.length < SEARCH_FROM_LETTERS) { closeResults(); return; }
        const have = new Set(names().map(sameKey));
        const found = options.library().filter((entry) => !have.has(sameKey(entry.name)) && matchesSearch(typed, [entry.name, entry.techName, ...(entry.aliases || [])])).slice(0, SHOW_AT_MOST);
        found.forEach((entry, index) => {
            const row = make("li", "ing-result");
            row.id = "ingResult" + index; row.setAttribute("role", "option");
            row.append(make("span", "ing-result-name", entry.name));
            if (entry.techName && sameKey(entry.techName) !== sameKey(entry.name)) row.append(make("span", "ing-result-tech", entry.techName));
            row.addEventListener("mousedown", (event) => { event.preventDefault(); add(entry.name); });
            results.appendChild(row);
            shown.push({ type: "add", name: entry.name });
        });
        if (found.length === 0) results.appendChild(make("li", "ing-result none", WORDS.nothing));
        if (OFFER_CREATE && !libraryEntry(typed)) {
            const row = make("li", "ing-result create", WORDS.create(typed));
            row.id = "ingResultCreate"; row.setAttribute("role", "option");
            row.addEventListener("mousedown", (event) => { event.preventDefault(); closeResults(); openCreate(typed); });
            results.appendChild(row);
            shown.push({ type: "create", name: typed });
        }
        results.hidden = false;
        search.setAttribute("aria-expanded", "true");
        active = shown.length > 0 ? 0 : -1;
        paintActive();
    }
    search.addEventListener("input", openResults);
    search.addEventListener("focus", openResults);
    search.addEventListener("blur", () => setTimeout(closeResults, 120));
    search.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (results.hidden) openResults();
            if (shown.length === 0) return;
            event.preventDefault();
            active = (active + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
            paintActive();
        } else if (event.key === "Enter") {
            event.preventDefault();
            const choice = shown[active];
            if (choice && choice.type === "add") add(choice.name);
            else if (choice && choice.type === "create") { closeResults(); openCreate(choice.name); }
            else if (search.value.trim()) add(search.value);
        } else if (event.key === "Escape" && !results.hidden) {
            event.preventDefault(); event.stopPropagation(); closeResults();
        } else if (event.key === "Backspace" && search.value === "" && names().length > 0) {

            const list = names(); list.pop(); write(list);
        }
    });


    function openNote(name) {
        const key = sameKey(name), own = notes.get(key) || { caution: "", percent: null };
        const frame = dialogFrame(name, () => frame.close());
        const intro = make("p", "modal-intro", "Only for this product. Left empty, the product uses the ingredient's own caution note.");
        const form = make("form", "modal-form");
        const cautionInput = make("input"); cautionInput.type = "text"; cautionInput.maxLength = NOTE_MAX_CHARS; cautionInput.value = own.caution || ""; cautionInput.autocomplete = "off";
        cautionInput.placeholder = "For example: Rinse thoroughly after 60 seconds.";
        const percentInput = make("input"); percentInput.type = "number"; percentInput.min = "0"; percentInput.max = "100"; percentInput.step = "0.1";
        percentInput.value = own.percent !== null && own.percent !== undefined ? String(own.percent) : ""; percentInput.placeholder = "For example 2";
        const field = (labelText, input, id) => { const wrap = make("div", "field"); const label = make("label", "", labelText); input.id = id; label.htmlFor = id; wrap.append(label, input); return wrap; };
        const error = make("p", "form-error"); error.setAttribute("role", "alert");
        const actions = make("div", "modal-actions");
        const clear = make("button", "cancel-btn", "Remove note"); clear.type = "button";
        const cancel = make("button", "cancel-btn", "Cancel"); cancel.type = "button";
        const save = make("button", "save-btn", "Save note"); save.type = "submit";
        actions.append(clear, cancel, save);
        form.append(field("Caution for this product", cautionInput, "productNoteCaution"), field("How much of it is in this formula (%)", percentInput, "productNotePercent"), error, actions);
        frame.box.append(intro, form);
        clear.addEventListener("click", () => { notes.delete(key); frame.close(); refresh(); if (options.onChange) options.onChange(); });
        cancel.addEventListener("click", () => frame.close());
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            const caution = cautionInput.value.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX_CHARS);
            const text = percentInput.value.trim();
            const percent = text === "" ? null : Number(text);
            if (percent !== null && !(percent >= 0 && percent <= 100)) { error.textContent = "The share is a number from 0 to 100."; percentInput.focus(); return; }
            if (!caution && percent === null) notes.delete(key);
            else if (notes.size < MAX_NOTES || notes.has(key)) notes.set(key, { name, caution, percent });
            frame.close();
            refresh();
            if (options.onChange) options.onChange();
        });
        cautionInput.focus();
    }


    // inList(name): the list has this name (any case or spacing)
    const inList = (name) => !!name && names().some((n) => sameKey(n) === sameKey(name));
    // openCreate(startName, chipName): chipName is the red chip being corrected; the new entry takes its place in the list
    function openCreate(startName, chipName = startName) {
        const frame = dialogFrame("New ingredient", () => frame.close());
        const note = make("p", "modal-intro", "Saved in the ingredient library at once, so every product can use it. You can add the rest later in the Ingredient Curator.");
        const form = make("form", "modal-form");
        const field = (labelText, input) => { const wrap = make("div", "field"); const label = make("label", "", labelText); input.id = "newIng" + labelText.replace(/\W/g, ""); label.htmlFor = input.id; wrap.append(label, input); return wrap; };
        const nameInput = make("input"); nameInput.type = "text"; nameInput.maxLength = 80; nameInput.value = startName || ""; nameInput.autocomplete = "off";
        const techInput = make("input"); techInput.type = "text"; techInput.maxLength = 120; techInput.autocomplete = "off"; techInput.placeholder = "Other spellings on labels, separated by commas (optional)";
        const descInput = make("textarea"); descInput.rows = 3; descInput.maxLength = 600; descInput.placeholder = "What it is and what it does, in plain words.";
        const riskInput = make("select");
        [["", "Let the app decide"], ["safe", "Safe"], ["caution", "Caution"], ["harmful", "Harmful"]].forEach(([value, text]) => { const o = make("option", "", text); o.value = value; riskInput.appendChild(o); });
        const error = make("p", "form-error"); error.setAttribute("role", "alert");
        const actions = make("div", "modal-actions");
        const cancel = make("button", "cancel-btn", "Cancel"); cancel.type = "button";
        const save = make("button", "save-btn", "Create and add"); save.type = "submit";
        actions.append(cancel, save);
        form.append(field("INCI name", nameInput), field("Also known as", techInput), field("Plain-words definition", descInput), field("How the app judges it", riskInput), error, actions);
        frame.box.append(note, form);
        cancel.addEventListener("click", () => frame.close());
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const name = nameInput.value.replace(/\s+/g, " ").trim();
            const description = descInput.value.trim();
            if (name.length < 2) { error.textContent = "Type the ingredient name."; nameInput.focus(); return; }
            if (!description) { error.textContent = "Write a short plain-words definition."; descInput.focus(); return; }
            const existing = libraryEntry(name);
            if (existing) { frame.close(); if (inList(chipName)) replace(chipName, existing.name); else add(existing.name); return; }
            save.disabled = true; save.textContent = "Saving...";
            try {
                const made = await options.create({ name, aliases: toAliases(techInput.value, name), description, riskLevel: riskInput.value });
                frame.close();

                // 2 Dec 2026 (owner): the new entry takes the corrected chip's place (it used to move to the end of the list)
                const madeName = made && made.name ? made.name : name;
                if (inList(chipName)) replace(chipName, madeName); else add(madeName);
                search.value = "";
                focusChip(madeName);
            } catch (failure) {
                console.error("The ingredient could not be created:", failure);
                error.textContent = (failure && failure.message) || "The ingredient could not be saved.";
                save.disabled = false; save.textContent = "Create and add";
            }
        });
        nameInput.focus();
    }


    function getNotes() {
        const keys = new Set(names().map(sameKey));
        return Array.from(notes.entries()).filter(([key]) => keys.has(key)).map(([, note]) => ({ name: note.name, caution: note.caution || "", percent: note.percent === undefined ? null : note.percent }));
    }

    function setNotes(list) {
        notes.clear();
        (Array.isArray(list) ? list : []).slice(0, MAX_NOTES).forEach((item) => {
            if (!item || typeof item !== "object" || !String(item.name || "").trim()) return;
            const percent = item.percent === null || item.percent === undefined || item.percent === "" ? null : Number(item.percent);
            notes.set(sameKey(item.name), { name: String(item.name).trim(), caution: String(item.caution || "").slice(0, NOTE_MAX_CHARS), percent: Number.isFinite(percent) ? percent : null });
        });
        refresh();
    }

    refresh();
    // replace(old, new): a misspelt name swapped for the suggested official one, in the same place
    function replace(oldName, newName) {
        const { names: list, mayContainFrom } = read();
        const at = list.findIndex((n) => sameKey(n) === sameKey(oldName));
        if (at < 0) return;
        // the right spelling may be in the list already: then the misspelt one simply goes
        const twice = list.some((n, i) => i !== at && sameKey(n) === sameKey(newName));
        if (twice) list.splice(at, 1); else list[at] = newName;
        write(list, twice && mayContainFrom > at ? mayContainFrom - 1 : mayContainFrom);
        if (options.onChange) options.onChange();
    }

    return { refresh, getNotes, setNotes, replace };
}
