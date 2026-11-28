// GlowUp landing page. Plain script, no Firebase: this page only shows the app.

// The app's download: the file GlowUp.apk of the NEWEST GitHub Release. "latest" always points to the newest release,
// so this link (and the QR code drawn from it) never changes: a new version only needs `npm run release`.
// Emptying it brings back the "Coming soon" note and hides the QR code.
const DOWNLOAD_URL = "https://github.com/EqoSystem/GlowUp/releases/latest/download/GlowUp.apk";

// ---- Theme: same saved setting ("glowup.theme") as the admin pages ----
(function themeSwitch() {
    const root = document.documentElement;
    const buttons = document.querySelectorAll("[data-theme-pick]");
    const paint = () => buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.themePick === root.dataset.theme)));
    buttons.forEach(b => b.addEventListener("click", () => {
        root.dataset.theme = b.dataset.themePick;
        try { localStorage.setItem("glowup.theme", root.dataset.theme); } catch (e) { }
        paint();
    }));
    paint();
})();

// ---- Small-screen menu: the X closes it, so do Escape, a link click and a click outside ----
(function menu() {
    const btn = document.getElementById("lpMenuBtn");
    const nav = document.getElementById("lpNav");
    const set = open => {
        nav.classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
        btn.setAttribute("aria-label", open ? "Close the menu" : "Open the menu");
    };
    btn.addEventListener("click", () => set(!nav.classList.contains("open")));
    nav.addEventListener("click", e => { if (e.target.closest("a")) set(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("open")) { set(false); btn.focus(); } });
    document.addEventListener("click", e => { if (nav.classList.contains("open") && !e.target.closest(".lp-top")) set(false); });
    matchMedia("(min-width: 761px)").addEventListener("change", e => { if (e.matches) set(false); });
})();

// ---- Download buttons ----
(function download() {
    [["downloadBtn", "downloadNote"], ["downloadBtn2", "downloadNote2"]].forEach(([btnId, noteId]) => {
        const btn = document.getElementById(btnId);
        const note = document.getElementById(noteId);
        if (DOWNLOAD_URL) {
            btn.href = DOWNLOAD_URL;
            btn.setAttribute("rel", "noopener");
            const hint = document.getElementById("installHint");
            if (hint) hint.hidden = false;
            return;
        }
        btn.addEventListener("click", e => {
            if (btnId === "downloadBtn") return;   // the hero button scrolls to the closing section
            e.preventDefault();
            note.hidden = false;
        });
    });
})();

// ---- QR code of the download link (wide screens only: on a phone the button is right there) ----
// Same library the admin site loads for "Use my phone" (_Shared/phoneLink.js); jsdelivr is allowed by the site's CSP.
(function qrCard() {
    const card = document.getElementById("downloadQr");
    if (!card) return;
    if (!DOWNLOAD_URL) { card.hidden = true; return; }
    if (matchMedia("(max-width: 760px)").matches) return;            // phones: hidden by the CSS, library not loaded
    // The card's space is kept from the start (no jump of the button); the code fades in once drawn.
    // If the library does not load, the card is taken away and the button still works.
    const giveUp = () => { card.hidden = true; };
    const draw = () => {
        try {
            const qr = window.qrcode(0, "M");
            qr.addData(DOWNLOAD_URL); qr.make();
            card.querySelector(".lp-qr-code").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
            card.classList.add("ready");
        } catch (e) { giveUp(); }
    };
    if (window.qrcode) { draw(); return; }
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
    s.async = true; s.crossOrigin = "anonymous";
    s.onload = draw; s.onerror = giveUp;
    setTimeout(() => { if (!card.classList.contains("ready")) giveUp(); }, 10000);   // a very slow network: stop waiting
    document.head.appendChild(s);
})();

// ---- Entrance: each block fades in and rises slightly when it scrolls into view ----
(function reveal() {
    const items = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        items.forEach(el => el.classList.add("in"));
        return;
    }
    const seen = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const el = entry.target;
            // Items in the same row come in one after another.
            const siblings = [...el.parentElement.children].filter(c => c.classList.contains("reveal"));
            el.style.transitionDelay = Math.min(siblings.indexOf(el), 5) * 70 + "ms";
            el.classList.add("in");
            seen.unobserve(el);
            // Once it has arrived, hand the card back its quick hover effect.
            setTimeout(() => { el.style.transitionDelay = ""; el.classList.add("done"); }, 1000);
        });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(el => seen.observe(el));
})();

// ---- Try-on mock-up: the lip colour cycles through the swatches on its own ----
(function tryOn() {
    const lips = document.querySelector(".face-lips");
    const swatches = [...document.querySelectorAll(".swatches i")];
    if (!lips || !swatches.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let i = swatches.findIndex(s => s.classList.contains("on"));
    setInterval(() => {
        swatches[i].classList.remove("on");
        i = (i + 1) % swatches.length;
        swatches[i].classList.add("on");
        lips.style.background = swatches[i].style.getPropertyValue("--s");
    }, 1800);
})();
