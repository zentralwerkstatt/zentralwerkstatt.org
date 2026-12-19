/* ------------------------------------------------------------------
   The Google Doc that feeds this site.
   Paste the document's ID (the long part of its URL between /d/ and
   /edit). The doc must be shared as "Anyone with the link: Viewer".
   While this is empty, or if Google is unreachable, the site shows
   content.md instead. See README.md.
------------------------------------------------------------------- */
const DOC_ID = "1WaAfOdk5O3eYqcTIoEIGlm5x-lEBlD8Y";

const SECTIONS = ["events", "publications", "lectures"];
const CACHE = "zw-doc-" + (DOC_ID || "local");
const $ = (s) => document.querySelector(s);
const esc = (s) => s.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

/* ---------- Reading the document (Markdown, as Google exports it) ---------- */

const unescapeMd = (s) => s.replace(/\\([\\`*_{}\[\]()#+\-.!|<>~&="'$^:;,?\/@%])/g, "$1");

function safeUrl(u) {
    u = unescapeMd(u.trim());
    return /^(https?:|mailto:|\/|#)/i.test(u) ? u : null;
}

// Inline Markdown to [{text, href, i, b}] runs. Handles links with
// brackets in the address, italics, bold and backslash escapes.
function runs(src, style = {}) {
    const out = [];
    let buf = "", i = 0;
    const flush = () => { if (buf) out.push({ ...style, text: buf }); buf = ""; };
    while (i < src.length) {
        const c = src[i];
        if (c === "\\" && i + 1 < src.length) { buf += src[i + 1]; i += 2; continue; }
        if (c === "[") {
            let d = 0, j = i;
            for (; j < src.length; j++) {
                if (src[j] === "\\") { j++; continue; }
                if (src[j] === "[") d++;
                if (src[j] === "]" && --d === 0) break;
            }
            if (src[j + 1] === "(") {
                let k = j + 1, p = 0;
                for (; k < src.length; k++) {
                    if (src[k] === "\\") { k++; continue; }
                    if (src[k] === "(") p++;
                    if (src[k] === ")" && --p === 0) break;
                }
                if (k < src.length) {
                    flush();
                    const href = safeUrl(src.slice(j + 2, k).replace(/\s+"[^"]*"$/, ""));
                    out.push(...runs(src.slice(i + 1, j), { ...style, href: href || style.href }));
                    i = k + 1; continue;
                }
            }
        }
        if (c === "*") {
            const m = /^\*+/.exec(src.slice(i))[0].slice(0, 3);
            const end = src.indexOf(m, i + m.length);
            if (end > 0) {
                flush();
                out.push(...runs(src.slice(i + m.length, end), { ...style, i: style.i || m.length !== 2, b: style.b || m.length > 1 }));
                i = end + m.length; continue;
            }
        }
        buf += c; i++;
    }
    flush();
    return out;
}

const plain = (md) => runs(md).map((r) => r.text).join("").trim();
const firstLink = (md) => (runs(md).find((r) => r.href) || {}).href;
const anchor = (href) => `<a href="${esc(href)}"${/^https?:/.test(href) && !href.includes("//zentralwerkstatt.org") ? ' target="_blank" rel="noopener"' : ""}>`;

function html(md) {
    let out = "", open = null;
    for (const r of runs(md)) {
        if (r.href !== open) { if (open) out += "</a>"; if (r.href) out += anchor(r.href); open = r.href; }
        let t = esc(r.text);
        if (r.i) t = `<em>${t}</em>`;
        if (r.b) t = `<strong>${t}</strong>`;
        out += t;
    }
    return out + (open ? "</a>" : "");
}

function imageUrl(name) {
    if (/^https:\/\//.test(name)) return name;
    return /^[\w.\-]+\.(jpe?g|png|webp|gif|svg)$/i.test(name) ? "images/" + name : null;
}

function videoThumb(url) {
    const m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/live\/)([\w-]{11})/.exec(url || "");
    return m && /youtu/.test(url) ? `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` : null;
}

function parse(text) {
    const pasted = {};
    text = text.replace(/\r/g, "").replace(/^\[([^\]]+)\]:\s*<?(data:image\/(?:png|jpe?g|gif|webp);base64,[^>\s]+)>?\s*$/gm, (_, k, v) => { pasted[k] = v; return ""; });
    const data = {};
    let section = null, group = "", year = "", last = null;
    for (let line of text.split("\n")) {
        line = line.trim();
        if (!line) continue;
        const h = /^(#{1,6})\s+(.*)$/.exec(line);
        if (h) {
            const t = plain(h[2]);
            if (!t) continue;
            if (h[1].length === 1) {
                section = SECTIONS.find((s) => s === t.toLowerCase()) || null;
                if (section) data[section] = data[section] || [];
                group = year = "";
            } else if (/^\d{4}$/.test(t)) year = t;
            else { group = t; year = ""; }
            last = null;
            continue;
        }
        if (!section) continue;
        line = line.replace(/&nbsp;|\u00a0/g, " ").trim();
        line = line.replace(/^([*+-]|\d+\.)\s+/, "");
        // A picture pasted into the doc belongs to the entry above it (or on the same line).
        let pic = null;
        line = line.replace(/!\[[^\]]*\](?:\[([^\]]+)\]|\((https:[^)\s]+)\))/g, (_, k, u) => { pic = pasted[k] || u || pic; return ""; }).trim();
        const named = /^image:\s*(\S+)$/i.exec(plain(line));
        if (named) {
            if (last) last.image = imageUrl(named[1]) || last.image;
            continue;
        }
        if (line) {
            const parts = line.split(/\s(?:\\\||\|)\s/);
            last = { section, group, year, md: line, parts, text: plain(line), href: firstLink(line) };
            last.thumb = videoThumb(last.href);
            data[section].push(last);
        }
        if (pic && last) last.image = pic;
    }
    for (const s of SECTIONS) for (const e of data[s] || []) e.image = e.image || e.thumb;
    for (const e of data.events || []) Object.assign(e, eventDate(plain(e.parts[0])), { title: e.parts[1] || e.parts[0], place: e.parts.slice(2).join(", ") });
    // A date without a title is an event still being typed
    if (data.events) data.events = data.events.filter((e) => plain(e.title) && (e.parts.length > 1 || !e.end));
    for (const e of data.lectures || []) { e.title = e.parts[0]; e.place = e.parts.slice(1).join(", "); }
    return data;
}

// "Dec 8, 2026", "Oct 9-10, 2026", "8 December 2026", "Nov 30 - Dec 2, 2026", "2026-12-08".
// An event stays "upcoming" until the end of its last day.
function eventDate(s) {
    const iso = /(\d{4})-(\d\d)-(\d\d)/.exec(s);
    if (iso) return { label: s, end: new Date(+iso[1], iso[2] - 1, +iso[3], 23, 59) };
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const year = (/\b(20\d\d)\b/.exec(s) || [])[1];
    const found = [...s.toLowerCase().matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/g)].pop();
    const days = s.replace(/20\d\d/, "").match(/\d{1,2}/g);
    if (!year) return { label: s, end: null };
    // Only a year: listed below the dated events of that year
    if (!found) return { label: s, end: new Date(+year, 0, 1) };
    const m = months.indexOf(found[1]);
    const end = days ? new Date(+year, m, +days[days.length - 1], 23, 59) : new Date(+year, m + 1, 0, 23, 59);
    return { label: s, end };
}

/* ---------- Pictures ---------- */

const isVideo = (url) => /youtu|vimeo|facebook\.com\/.*video/.test(url || "");
// Sizes are remembered, so that the text does not move while pictures load
let sizes = {};
try { sizes = JSON.parse(localStorage.getItem("zw-sizes")) || {}; } catch {}
const img = (e, alt = "") => {
    const [w, h] = sizes[e.image] || [];
    return `<img src="${esc(e.image)}" alt="${esc(alt)}"${w ? ` width="${+w}" height="${+h}"` : ""} decoding="sync">`;
};

// Once a page has loaded, the pictures of the other pages are fetched too
function fetchPictures(d) {
    const go = async () => {
        if (navigator.connection?.saveData) return;
        const all = [...new Set(SECTIONS.flatMap((s) => (d[s] || []).map((e) => e.image)).filter((s) => s && !s.startsWith("data:")))];
        await Promise.all(all.map((src) => new Promise((done) => {
            const i = new Image();
            i.onload = () => { sizes[src] = [i.naturalWidth, i.naturalHeight]; done(); };
            i.onerror = done;
            i.src = src;
        })));
        try { localStorage.setItem("zw-sizes", JSON.stringify(sizes)); } catch {}
    };
    document.readyState === "complete" ? go() : addEventListener("load", go, { once: true });
}

// Pictures that fail to load disappear
document.addEventListener("error", (ev) => {
    if (ev.target.tagName === "IMG") ev.target.remove();
}, true);

/* ---------- Page parts ---------- */

const groupsOf = (list, key) => list.reduce((m, e) => m.set(e[key], [...(m.get(e[key]) || []), e]), new Map());
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function renderEvents(list) {
    const now = new Date();
    const fill = (id, events) => {
        const el = $(id);
        el.hidden = !events.length;
        el.querySelector("ul").innerHTML = events.map((e) => `<li><time>${esc(e.label)}</time><p>${html(e.title)}${e.place ? ` <span class="where">${html(e.place)}</span>` : ""}</p></li>`).join("");
    };
    fill("#upcoming", list.filter((e) => !e.end || e.end >= now).sort((a, b) => (b.end || Infinity) - (a.end || Infinity) || 0));
    fill("#recent", list.filter((e) => e.end && e.end < now).sort((a, b) => b.end - a.end));
}

function publication(e) {
    return `<li class="entry"><span class="when">${esc(e.year)}</span><span class="cover">${e.image ? img(e) : ""}</span><p>${html(e.md)}</p></li>`;
}

// Only lectures with a video show a picture
function lecture(e) {
    const video = !isVideo(e.href) ? "" :
        `${anchor(e.href).replace(">", ` class="video" aria-label="Watch: ${esc(plain(e.title))}">`)}${e.image ? img(e) : ""}</a>`;
    return `<li class="entry"><span class="when">${esc(e.year)}</span><p>${html(e.title)}${e.place ? ` <span class="where">${html(e.place)}</span>` : ""}</p>${video}</li>`;
}

function renderList(list, el, entry) {
    const groups = [...groupsOf(list, "group")];
    $("#index").innerHTML = groups.map(([g, items]) => `<a href="#${slug(g)}">${esc(g)} <span>${items.length}</span></a>`).join("");
    el.innerHTML = groups.map(([g, items]) =>
        `<section id="${slug(g)}"><h2>${esc(g)}</h2><ul class="list${entry === publication && items.some((e) => e.image) ? " covers" : ""}">${items.map(entry).join("")}</ul></section>`).join("");
}

// Each year is shown once, and again where a list continues at the top of the next column
function markYears() {
    document.querySelectorAll(".list").forEach((list) => {
        let year = "", left = null;
        [...list.children].map((li) => [li.firstElementChild, li.getBoundingClientRect().left]).forEach(([when, x]) => {
            when.classList.toggle("again", when.textContent === year && Math.abs(x - left) < 2);
            year = when.textContent;
            left = x;
        });
    });
}
if ($(".lists")) {
    new ResizeObserver(markYears).observe($(".lists"));
    document.fonts.ready.then(markYears);
}

/* ---------- Putting it together ---------- */

function render(d) {
    if ($("#recent")) renderEvents(d.events || []);
    if ($("#publications")) renderList(d.publications || [], $("#publications"), publication);
    if ($("#lectures")) renderList(d.lectures || [], $("#lectures"), lecture);
    markYears();
}

async function get(url, ms) {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(url + " " + r.status);
    return r.text();
}

(async () => {
    let shown = "", backup = {};
    const show = (text) => {
        const d = parse(text);
        if (!SECTIONS.some((s) => d[s] && d[s].length)) throw new Error("No Events, Publications or Lectures heading found");
        // A section missing from the doc falls back to content.md
        for (const s of SECTIONS) if (!d[s] || !d[s].length) d[s] = backup[s];
        if (text !== shown) { render(d); fetchPictures(d); }
        shown = text;
    };
    const keep = (text) => { try { localStorage.setItem(CACHE, text); } catch {} };
    // The last version seen is shown at once, so that pages never open empty; news is filled in below
    let cached = null;
    try { cached = localStorage.getItem(CACHE); if (cached) show(cached); } catch { cached = null; }
    const local = get("content.md", 15000).then((t) => { backup = parse(t); return t; });
    const live = DOC_ID ? get(`https://docs.google.com/document/d/${DOC_ID}/export?format=md`, 12000) : null;
    if (live) live.catch(() => {});
    try { const t = await local; show((DOC_ID && cached) || t); if (!DOC_ID) keep(t); } catch (e) { console.warn(e); }
    if (live) try {
        const t = await live;
        show(t);
        keep(t);
    } catch (e) { console.warn("Google Doc not used:", e.message); }
    if (location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
})();

/* A panel taller than the window scrolls to its end and then stays in place */
const panel = document.querySelector(".panel");
const pinPanel = () => { panel.style.top = Math.min(0, innerHeight - panel.offsetHeight) + "px"; };
addEventListener("resize", pinPanel);
new ResizeObserver(pinPanel).observe(panel);

/* Browsers that can, prepare the next page while the pointer is on its link */
if (HTMLScriptElement.supports?.("speculationrules")) {
    const s = document.createElement("script");
    s.type = "speculationrules";
    s.textContent = JSON.stringify({ prerender: [{ urls: ["index.html", "publications.html", "lectures.html"].filter((u) => !location.pathname.endsWith(u)), eagerness: "moderate" }] });
    document.head.append(s);
}
