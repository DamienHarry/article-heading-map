"use strict";

// No site-specific network state. The page is the source of its own section
// IDs. Guessing a slug would send readers to the wrong duplicate heading.
const selector = "h2,h3,h4";
const excluded = [
  "nav", "aside", "footer", "template", "[hidden]", "[inert]", "[aria-hidden=true]",
  "[role=navigation]", "[role=complementary]", ".mw-editsection", ".navbox", ".metadata",
].join(",");
const maximum = 24;
const demoHome = "https://damienharry.github.io/article-heading-map/";
const unsafe = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;

function normalize(value) {
  // Fold accents on Latin letters. Preserve distinctions such as は and ば.
  return value.normalize("NFKD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

function short(text, cap = 88) {
  const codepoints = Array.from(text);
  return codepoints.length > cap ? codepoints.slice(0, cap - 1).join("") + "…" : text;
}

function headingText(head) {
  const copy = (head.querySelector(".mw-headline") || head).cloneNode(true);
  for (const extra of copy.querySelectorAll([
    ".mw-editsection", ".headerlink", ".reference", ".mw-ref", "[aria-hidden=true]",
    "[hidden]", ".visually-hidden", "style", "script", "template", "noscript", "svg",
  ].join(","))) extra.remove();
  return copy.textContent.replace(/\s+/gu, " ").replace(/\[edit\]\s*$/i, "").trim();
}

function visible(head) {
  if (!head?.isConnected || head.closest(excluded) || !head.getClientRects().length) return false;
  // Some engines return a client rect for the invisible part of a closed
  // disclosure. Its first summary remains visible even when nested.
  for (let box = head.closest("details:not([open])"); box;
       box = box.parentElement?.closest("details:not([open])")) {
    if (!box.querySelector(":scope > summary")?.contains(head)) return false;
  }
  if (head.checkVisibility && !head.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const computed = head.ownerDocument?.defaultView?.getComputedStyle(head);
  return !computed || (computed.visibility !== "hidden" && computed.visibility !== "collapse"
    && computed.contentVisibility !== "hidden");
}

function targets(doc) {
  const ids = new Map();
  function record(value, element) {
    if (!value) return;
    ids.set(value, ids.has(value) && ids.get(value) !== element ? null : element);
  }
  // Look outside the article too. An ID in the sidebar can steal a jump.
  for (const el of doc.querySelectorAll("[id],a[name]")) {
    record(el.id, el);
    if (el.tagName === "A") record(el.getAttribute("name"), el);
  }
  return ids;
}

function address(head, ids) {
  const candidates = [head, head.querySelector(".mw-headline[id]")];
  const owner = head.closest("section[id],.section[id],.mw-heading[id]");
  if (owner && owner.querySelector("h1,h2,h3,h4,h5,h6") === head) candidates.push(owner);
  let problem = "none";
  for (const node of candidates) {
    if (!node?.id) continue;
    const id = node.id;
    if (unsafe.test(id) || id.length > 1000 || id.includes(":~:")) {
      problem = "unsafe";
      continue;
    }
    if (ids.get(id) !== node) {
      problem = "duplicate";
      continue;
    }
    // A fragment is looked up literally as well as after percent decoding.
    // A different id="%C3%A9" can capture the exported link for id="é".
    const encoded = fragment(id);
    if (encoded !== id && ids.has(encoded)) {
      problem = "duplicate";
      continue;
    }
    return { id, problem: "" };
  }
  return { id: "", problem };
}

function publicPage(raw, demo = false) {
  if (demo) return demoHome;
  if (typeof raw !== "string" || unsafe.test(raw)) return "";
  let url;
  try { url = new URL(raw); } catch { return ""; }
  const { hostname, pathname } = url;
  if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
  if (!["developer.mozilla.org", "docs.python.org"].includes(hostname) &&
      !(/^(?:[a-z0-9-]+\.)*wikipedia\.org$/i.test(hostname) && pathname.startsWith("/wiki/"))) return "";
  // A query can select a different edition. Never include it or silently
  // substitute the latest edition for a revision-specific page.
  for (const key of url.searchParams.keys()) {
    if (!/^utm_(?:source|medium|campaign|term|content|id)$/i.test(key)) return "";
  }
  if (pathname.length > 3000) return "";
  return url.origin + pathname.replace(/[()'!*[\]&]/g, percent);
}

function percent(c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); }

function fragment(id) {
  return encodeURIComponent(id).replace(/[()'!*]/g, percent);
}

function linkTo(page, id) {
  if (!page || !id || id.length > 1000 || unsafe.test(id) || id.includes(":~:")) return "";
  return page + "#" + fragment(id);
}

function indexRows(rows) {
  const stack = [];
  for (const row of rows) {
    while (stack.length && stack.at(-1).level >= row.level) stack.pop();
    row.parents = stack.map(h => h.name);
    row.path = [...row.parents, row.name];
    row.label = row.path.join(" › ");
    row.match = normalize(row.path.join(" ") + (row.id ? " #" + row.id : ""));
    stack.push(row);
  }
  return rows;
}

function collect(doc) {
  const roots = [
    "main article", "#mw-content-text .mw-parser-output", "main .mw-parser-output",
    "main .layout__body", "[role=main]", "main", "article", "body",
  ];
  const seen = new Set();
  for (const key of roots) {
    const root = doc.querySelector(key);
    if (!root || seen.has(root)) continue;
    seen.add(root);
    const rows = [];
    for (const head of root.querySelectorAll(selector)) {
      if (!visible(head) || (head.id === "feedback" && head.closest("main .layout__body"))) continue;
      const name = headingText(head);
      if (name) rows.push({ head, name, level: Number(head.tagName[1]) });
    }
    if (rows.length) {
      const ids = targets(doc);
      for (const row of rows) Object.assign(row, address(row.head, ids));
      return indexRows(rows);
    }
  }
  return [];
}

function filter(rows, value) {
  const words = normalize(value).split(" ").filter(Boolean);
  return words.length ? rows.filter(row => words.every(word => row.match.includes(word))) : rows;
}

function entry(page, row) {
  if (!linkTo(page, row.id) || row.problem || unsafe.test(row.label) || row.label.length > 1800) return null;
  return { page, id: row.id, path: row.path.slice(), label: row.label };
}

function resolved(page, rows, route) {
  const byId = new Map(rows.filter(row => row.id).map(row => [row.id, row]));
  return route.map(item => {
    const row = byId.get(item.id);
    // Match full breadcrumbs, not the last title alone. A client-rendered
    // page can reuse an ID when replacing or moving an entire section.
    const unchanged = page === item.page && row && item.path.length === row.path.length &&
      item.path.every((name, i) => name === row.path[i]);
    return { item, row: unchanged ? row : null };
  });
}

const maxInput = 786432;
function escapeName(text) {
  return text.replace(/([\\`*_{}[\]<>!|&~])/g, "\\$1").replace(/›/g, "&#8250;");
}
function unescapeName(text) {
  return text.replace(/\\([\\`*_{}[\]<>!|&~])|&#8250;/g, (_, escaped) => escaped || "›");
}
function lineOf(item, i) {
  const label = item.path.map(escapeName).join(" › ");
  return (i + 1) + ". [" + label + "](" + linkTo(item.page, item.id) + ")";
}

function markdown(stops) {
  if (!stops.length || stops.length > maximum || stops.some(s => !s.row)) return "";
  return stops.map(({ item }, i) => lineOf(item, i)).join("\n") + "\n";
}

// This is a reader for our own exact numbered list, not a Markdown or HTML
// interpreter. Any unrecognized content leaves the current route untouched.
function restore(page, text) {
  const fail = (reason, line = 0) => ({ ok: false, reason, line });
  if (!page) return fail("page");
  if (typeof text !== "string" || text.length > maxInput) return fail("format");
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length > maximum) return fail("size");
  const ids = new Set();
  const items = [];
  for (const [i, line] of lines.entries()) {
    const split = line.lastIndexOf("](");
    const prefix = (i + 1) + ". [";
    if (!line.startsWith(prefix) || split <= prefix.length || !line.endsWith(")") || unsafe.test(line))
      return fail("format", i + 1);
    const path = line.slice(prefix.length, split).split(" › ").map(unescapeName);
    if (path.length > 3 || path.some(part => !part || part.trim() !== part))
      return fail("format", i + 1);
    const link = line.slice(split + 2, -1);
    if (!link.startsWith(page + "#")) return fail("page", i + 1);
    let id;
    try { id = decodeURIComponent(link.slice(page.length + 1)); }
    catch { return fail("format", i + 1); }
    const item = entry(page, { id, path, label: path.join(" › ") });
    if (!item || lineOf(item, i) !== line) return fail("format", i + 1);
    if (ids.has(id)) return fail("duplicate", i + 1);
    ids.add(id);
    items.push(item);
  }
  return { ok: true, items };
}

// Suggest a replacement only for the very same breadcrumb. The user has
// to approve each edit, and the UI re-reads the whole page before applying.
function replacement(page, rows, route, index) {
  const old = route[index];
  if (!old || old.page !== page) return null;
  const hits = rows.filter(row => row.path.length === old.path.length &&
    row.path.every((name, i) => name === old.path[i]));
  if (hits.length !== 1 || route.some(item => item.id === hits[0].id)) return null;
  return entry(page, hits[0]);
}

function move(route, index, delta) {
  const dest = index + delta;
  if (!Number.isInteger(index) || ![-1, 1].includes(delta) ||
      index < 0 || index >= route.length || dest < 0 || dest >= route.length) return false;
  [route[index], route[dest]] = [route[dest], route[index]];
  return true;
}

module.exports = {
  maximum, demoHome, normalize, short, headingText, visible, targets, address,
  publicPage, linkTo, indexRows, collect, filter, entry, resolved, markdown, maxInput, restore, replacement, move,
};
