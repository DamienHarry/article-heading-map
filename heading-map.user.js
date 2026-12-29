// ==UserScript==
// @name         Article Heading Map
// @name:zh-CN   Article Heading Map · 章节导航
// @namespace    https://github.com/DamienHarry/article-heading-map
// @version      1.2.0
// @description  Search headings by parent, jump with the keyboard and build a checked reading list of real section links.
// @description:zh-CN 搜索长文标题和上级章节，用键盘跳转，按阅读顺序导出经过核对的章节链接。
// @match        https://developer.mozilla.org/*
// @match        https://docs.python.org/*
// @match        https://*.wikipedia.org/wiki/*
// @grant        none
// @noframes
// @run-at       document-idle
// @license      MIT
// ==/UserScript==

(() => {
"use strict";
const core = (() => {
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

return {
  maximum, demoHome, normalize, short, headingText, visible, targets, address,
  publicPage, linkTo, indexRows, collect, filter, entry, resolved, markdown, maxInput, restore, replacement, move,
};
})();
function install(core, css) {
  if (window.top !== window.self || !document.body || document.querySelector("[data-article-heading-map]")) return;
  const demo = document.currentScript?.dataset.outlineExample === "true";
  const language = () => /^zh\b/i.test(document.documentElement.lang || navigator.language);
  let zh = language();
  const t = (en, cn) => zh ? cn : en;
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const text = (node, title) => { node.textContent = title; };
  const label = (node, title) => {
    node.title = title;
    node.setAttribute("aria-label", title);
  };
  const button = (cls, name, click) => {
    const node = el("button", cls, name);
    node.type = "button";
    node.onclick = click;
    return node;
  };
  const mark = (node, on) => node.setAttribute("aria-pressed", String(on));
  const icon = (name) => {
    const symbols = {
      outline: "M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
      plus: "M12 5v14M5 12h14", ok: "m4 12 5 5L20 6", close: "M6 6l12 12M18 6 6 18",
      up: "M12 20V4M5 11l7-7 7 7", down: "M12 4v16M5 13l7 7 7-7",
      next: "M4 12h16M13 5l7 7-7 7", search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0zm-2 6 6 6",
      refresh: "M20 11a8 8 0 1 0-2 7M20 5v6h-6",
    };
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", symbols[name]);
    svg.append(path);
    return svg;
  };

  const host = el("div");
  host.setAttribute("data-article-heading-map", "");
  const shadow = host.attachShadow({ mode: "open" });
  const style = el("style", "", css);
  const wrap = el("div", "map");
  const panel = el("section", "panel");
  panel.id = "outline-panel";
  panel.hidden = true;
  const header = el("div", "head");
  const title = el("h2");
  title.id = "map-title";
  panel.setAttribute("aria-labelledby", title.id);
  const refresh = button("compact refresh", "", () => {
    read();
    draw();
    searchFocus();
    say(t("Headings refreshed.", "已重新读取标题。"));
  });
  refresh.append(icon("refresh"));
  const lang = button("language", "", () => { zh = !zh; draw(); });
  const close = button("compact close", "", () => open(false));
  close.append(icon("close"));
  header.append(title, lang, refresh, close);

  const modes = el("div", "modes");
  const outline = button("outline", "", () => switchTo(false));
  const trail = button("trail", "", () => switchTo(true));
  modes.append(outline, trail);
  const field = el("div", "field");
  const search = el("input");
  search.type = "search";
  search.autocomplete = "off";
  search.spellcheck = false;
  field.append(icon("search"), search);
  const notice = el("p", "notice");
  notice.setAttribute("role", "status");
  notice.id = "map-status";
  const list = el("nav");
  list.id = "map-results";
  search.setAttribute("aria-controls", list.id);
  const output = el("textarea", "output");
  output.readOnly = true;
  output.spellcheck = false;
  output.rows = 3;
  const resume = el("div", "resume");
  const fromFile = el("label", "paste-label");
  const pasted = el("textarea", "pasted");
  pasted.id = "map-paste";
  fromFile.htmlFor = pasted.id;
  pasted.rows = 3;
  pasted.spellcheck = false;
  pasted.autocomplete = "off";
  pasted.dir = "ltr";
  const load = button("load", "", loadSaved);
  resume.append(fromFile, pasted, load);
  const actions = el("div", "actions");
  const start = button("primary start", "", () => runStop(0));
  const copy = button("copy", "", copyLinks);
  const download = button("download", "", saveLinks);
  actions.append(start, copy, download);
  const tip = el("p", "tip");
  panel.append(header, modes, field, notice, list, resume, output, actions, tip);

  const dock = el("div", "dock");
  const toggle = button("toggle", "", () => open(panel.hidden));
  toggle.setAttribute("aria-controls", panel.id);
  toggle.setAttribute("aria-expanded", "false");
  const next = button("next", "", () => runStop(nextStop));
  dock.append(next, toggle);
  wrap.append(panel, dock);
  shadow.append(style, wrap);
  document.body.append(host);

  let page = "", rows = [], stops = [], route = [], inTrail = false;
  let nextStop = -1, changeTimer = 0, view = 0;
  const max = core.maximum;
  const say = message => text(notice, message);
  const pageUrl = () => core.publicPage(location.href, demo);
  const identity = () => location.origin + location.pathname + location.search;
  let current = identity();

  function read() {
    const fresh = core.collect(document);
    const source = pageUrl();
    const switched = current !== identity();
    if (switched) {
      route = [];
      nextStop = -1;
      search.value = "";
      inTrail = false;
      pasted.value = "";
      current = identity();
    }
    const changed = switched || page !== source || rows.length !== fresh.length ||
      fresh.some((row, i) => row.head !== rows[i].head || row.name !== rows[i].name ||
        row.id !== rows[i].id || row.problem !== rows[i].problem || row.level !== rows[i].level);
    rows = fresh;
    page = source;
    stops = core.resolved(page, rows, route);
    return changed;
  }
  function available(row) { return core.entry(page, row); }
  function problem(row) {
    if (!page) return t("Only an in-page jump is available at this address.", "当前网址仅支持页内跳转。");
    if (row.problem === "duplicate") return t("Duplicate anchor. Jump only.", "锚点重复，仅支持页内跳转。");
    if (row.problem === "none") return t("No section anchor. Jump only.", "没有章节锚点，仅支持页内跳转。");
    return t("Unusable anchor or text. Jump only.", "锚点或文字不适合导出，仅支持页内跳转。");
  }
  function member(row) {
    return stops.findIndex(stop => stop.row?.head === row.head);
  }
  function searchFocus() {
    (inTrail ? (list.querySelector("button:not(:disabled)") || trail) : search).focus();
  }
  function open(on, restore = true) {
    panel.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    if (on) {
      read();
      draw();
      searchFocus();
      if (!inTrail) search.select();
    } else {
      list.replaceChildren();
      output.value = "";
      pasted.value = "";
      dockState();
      if (restore) toggle.focus({ preventScroll: true });
    }
  }
  function switchTo(saved) {
    inTrail = saved;
    list.scrollTop = 0;
    draw();
    searchFocus();
  }
  function stale() {
    nextStop = -1;
    open(true);
    say(t("Page changed. Review the new headings.", "文档已更新，请重新核对标题。"));
  }
  function jump(row) {
    open(false, false);
    row.head.scrollIntoView({ block: "start", behavior: "instant" });
    const temporary = !row.head.hasAttribute("tabindex");
    if (temporary) row.head.setAttribute("tabindex", "-1");
    row.head.focus({ preventScroll: true });
    if (temporary) {
      const reset = () => {
        if (row.head.getAttribute("tabindex") === "-1") row.head.removeAttribute("tabindex");
      };
      if (document.activeElement !== row.head) reset();
      else row.head.addEventListener("blur", reset, { once: true });
    }
  }
  function recheck(row) {
    read();
    const fresh = rows.find(item => item.head === row.head && item.label === row.label && item.id === row.id);
    if (!fresh) stale();
    return fresh;
  }
  function selectRow(row) {
    const fresh = recheck(row);
    if (!fresh) return;
    nextStop = -1;
    jump(fresh);
  }
  function runStop(index) {
    read();
    if (!stops[index]?.row || stops.some(s => !s.row)) { inTrail = true; stale(); return; }
    nextStop = index + 1 < stops.length ? index + 1 : -1;
    jump(stops[index].row);
  }
  function modify(row, fromSearch = false) {
    const fresh = recheck(row);
    if (!fresh) return;
    const index = member(fresh);
    const item = available(fresh);
    if (index >= 0) route.splice(index, 1);
    else if (!item) { say(problem(fresh)); return; }
    else if (route.length >= max) {
      say(t("Up to 24 stops. Remove a stop first.", "最多 24 站，请先移除一站。")); return;
    } else if (route.some(old => old.id === item.id)) {
      say(t("Remove the outdated item first.", "请先从清单移除旧的同名锚点。")); return;
    } else route.push(item);
    nextStop = -1;
    draw();
    const button = fromSearch ? search : list.querySelector('[data-index="' + rows.indexOf(fresh) + '"] .add');
    button?.focus({ preventScroll: true });
    say((index >= 0 ? t("Removed", "已移除") : t("Added", "已加入")) +
      " · " + core.short(fresh.label, 36) + " · " + route.length + "/" + max);
  }
  function edit(index, delta) {
    if (!delta) route.splice(index, 1);
    else if (!core.move(route, index, delta)) return;
    nextStop = -1;
    draw();
    const i = Math.min(index + delta, route.length - 1);
    const dest = list.children[i];
    const cls = delta > 0 ? ".down" : delta < 0 ? ".up" : ".remove";
    const focus = dest?.querySelector(cls + ":not(:disabled)") || dest?.querySelector(".remove");
    (focus || outline).focus();
  }
  function loadSaved() {
    read();
    if (route.length || !inTrail) { stale(); return; }
    const result = core.restore(page, pasted.value);
    if (!result.ok) {
      const issue = {
        format: t("Paste the complete numbered Markdown list.", "请粘贴完整的 Markdown 编号清单。"),
        page: t("Open the original page before checking this list.", "请在保存清单时的原页面上核对。"),
        size: t("At most 24 stops.", "最多 24 站。"),
        duplicate: t("This anchor is repeated.", "清单里重复使用了同一个锚点。"),
      }[result.reason];
      const line = result.line ? t("Line ", "第 ") + result.line + t(" · ", " 行 · ") : "";
      say(line + issue);
      pasted.focus();
      return;
    }
    pasted.value = "";
    route = result.items;
    nextStop = -1;
    draw();
    searchFocus();
  }
  function reattach(index, proposed) {
    read();
    const current = core.replacement(page, rows, route, index);
    if (!current || current.id !== proposed.id || current.label !== proposed.label) {
      stale();
      return;
    }
    route[index] = current;
    nextStop = -1;
    draw();
    const dest = list.children[index];
    (dest?.querySelector(".jump:enabled") || dest?.querySelector(".remove") || trail).focus();
  }
  function checkedText() {
    read();
    const content = core.markdown(stops);
    if (!inTrail || !content || content !== output.value) { stale(); return ""; }
    return content;
  }
  async function copyLinks() {
    const content = checkedText();
    if (!content) return;
    const serial = view;
    try {
      await navigator.clipboard.writeText(content);
      if (serial === view && !panel.hidden) say(t("Markdown copied.", "Markdown 已复制。"));
    } catch {
      if (serial !== view || panel.hidden) return;
      output.focus();
      output.select();
      say(t("Text selected. Use your system copy command.", "已选中文字，请用系统复制命令。"));
    }
  }
  function saveLinks() {
    const content = checkedText();
    if (!content) return;
    const a = el("a");
    const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
    a.href = url;
    a.download = "reading-list.md";
    panel.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    say(t("Check your downloads for reading-list.md.", "请在下载记录中查看 reading-list.md。"));
  }

  function dockState() {
    wrap.hidden = !rows.length && !route.length && panel.hidden;
    toggle.replaceChildren(icon("outline"), t("Outline", "目录") + " · " + rows.length);
    next.hidden = !panel.hidden || nextStop < 0 || nextStop >= stops.length;
    if (!next.hidden) {
      const count = (nextStop + 1) + "/" + stops.length;
      const action = t("Next", "下一站") + " " + count;
      next.replaceChildren(action, icon("next"));
      label(next, action + " · " + stops[nextStop].item.label);
    }
  }
  function rowTitle(target, names) {
    if (names.length > 1) {
      const small = el("small", "", names.slice(0, -1).join(" › "));
      small.dir = "auto";
      target.append(small);
    }
    const name = el("strong", "", names.at(-1));
    name.dir = "auto";
    target.append(name);
  }
  function outlineRow(row, index) {
    const line = el("div", "row");
    line.dataset.index = index;
    const jump = button("jump", "", () => selectRow(row));
    rowTitle(jump, row.path);
    line.append(jump);
    const included = member(row) >= 0;
    const add = button("compact add", "", () => modify(row));
    if (!available(row)) {
      const why = problem(row);
      add.disabled = true;
      jump.append(el("span", "why", why));
      label(add, why);
    } else {
      mark(add, included);
      label(add, (included ? t("Remove", "移除") : t("Add", "加入")) + " · " + row.label);
    }
    add.append(icon(included ? "ok" : "plus"));
    line.append(add);
    return line;
  }
  function savedRow({ item, row }, index, outdated) {
    const line = el("div", "row saved");
    line.dataset.index = index;
    const order = el("span", "order", String(index + 1).padStart(2, "0"));
    const jump = button("jump", "", () => runStop(index));
    rowTitle(jump, item.path);
    jump.disabled = !row || outdated;
    if (!row) {
      line.classList.add("missing");
      jump.append(el("span", "why", t("Review", "请核对") + " · #" + core.short(item.id, 44)));
    }
    line.append(order, jump);
    const edits = [
      [-1, "up", t("Move up", "上移"), !index],
      [1, "down", t("Move down", "下移"), index === stops.length - 1],
      [0, "remove", t("Remove", "移除"), false],
    ];
    for (const [delta, name, title, disabled] of edits) {
      const control = button("compact " + name, "", () => edit(index, delta));
      control.append(icon(delta ? name : "close"));
      label(control, title + " · " + item.label);
      control.disabled = disabled;
      line.append(control);
    }
    if (!row) {
      const proposed = core.replacement(page, rows, route, index);
      if (proposed) {
        const apply = button("repair", t("Use new target ", "改用新锚点 ") + "#" + proposed.id,
          () => reattach(index, proposed));
        line.append(apply);
      }
    }
    return line;
  }
  function draw() {
    view++;
    stops = core.resolved(page, rows, route);
    wrap.lang = zh ? "zh-CN" : "en";
    if (panel.hidden) { dockState(); return; }
    text(title, t("Heading map", "章节导航"));
    text(lang, t("中文", "EN"));
    lang.lang = zh ? "en" : "zh-CN";
    label(lang, t("中文 · 切换到中文", "EN · Switch to English"));
    label(refresh, t("Refresh headings", "重新读取标题"));
    label(close, t("Close", "关闭"));
    text(outline, t("Outline", "目录") + " · " + rows.length);
    text(trail, t("Reading list", "阅读清单") + " · " + route.length);
    mark(outline, !inTrail);
    mark(trail, inTrail);
    field.hidden = inTrail;
    resume.hidden = !inTrail || !!route.length || !page;
    text(fromFile, t("Returning? Paste a saved list for this page.", "继续上次阅读？粘贴本页曾保存的清单。"));
    pasted.placeholder = t("1. [Heading](https://…#section)", "1. [标题](https://…#章节)");
    text(load, t("Check saved list", "核对清单"));
    search.placeholder = t("Heading, parent or #anchor", "搜索标题、上级章节或 #锚点");
    label(search, search.placeholder);
    list.setAttribute("aria-label", inTrail ? t("Reading order", "阅读顺序") : t("Headings", "文档标题"));
    text(start, t("Start", "开始阅读"));
    text(copy, t("Copy", "复制"));
    text(download, t("Save .md", "保存 .md"));
    label(output, t("Markdown preview", "Markdown 预览"));
    const contents = inTrail ? core.markdown(stops) : "";
    const outdated = stops.filter(s => !s.row).length;
    start.disabled = copy.disabled = download.disabled = !contents;
    output.hidden = !contents;
    output.value = contents;
    actions.hidden = !inTrail || !stops.length;
    const offset = list.scrollTop;
    if (inTrail) {
      list.replaceChildren(...stops.map((stop, i) => savedRow(stop, i, outdated > 0)));
      if (outdated) {
        say(t("Page changed. Check or remove the marked stops to continue.",
          "文档已更新，请核对或移除标出的章节，再继续阅读或导出。"));
      } else if (!stops.length) {
        say(t("Choose + beside a heading to start a list.", "在目录里点标题旁的 +，开始创建清单。"));
      } else {
        say(t("Ready to read", "可按顺序阅读") + " · " + stops.length + "/" + max);
      }
      text(tip, t("This page only. Copy or save before leaving.", "清单只在本页保留，离开前请复制或保存。"));
    } else {
      const hits = core.filter(rows, search.value);
      const indexes = new Map(rows.map((row, i) => [row, i]));
      list.replaceChildren(...hits.map(row => outlineRow(row, indexes.get(row))));
      say(hits.length ? hits.length + t(" headings · Enter jumps", " 条结果 · 按回车跳转") :
        t("No headings found.", "没有匹配的标题。"));
      text(tip, t("↑ ↓ Navigate · Shift + Enter adds or removes · Esc closes",
        "↑ ↓ 选择 · Shift + 回车加入或移除 · Esc 关闭"));
    }
    list.scrollTop = offset;
    dockState();
  }

  search.addEventListener("input", () => { draw(); list.scrollTop = 0; });
  shadow.addEventListener("keydown", e => {
    if (panel.hidden || !panel.contains(e.target)) return;
    // Keep site shortcuts from seeing typing in the map. Leave IME and
    // operating-system shortcuts to the browser.
    e.stopPropagation();
    if (e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") { e.preventDefault(); open(false); return; }
    if (e.target !== search && !e.target.classList.contains("jump")) return;
    const jumps = Array.from(list.querySelectorAll(".jump:not(:disabled)"));
    if (!jumps.length) return;
    const index = jumps.indexOf(e.target);
    if (e.key === "Enter") {
      const first = jumps[Math.max(0, index)];
      e.preventDefault();
      if (e.shiftKey && !inTrail) {
        const target = rows[Number(first.parentNode.dataset.index)];
        const fromSearch = e.target === search;
        modify(target, fromSearch);
        if (!fromSearch && !inTrail) {
          list.querySelector('[data-index="' + first.parentNode.dataset.index + '"] .jump')?.focus();
        }
      } else if (!e.shiftKey) first.click();
      return;
    }
    const count = jumps.length;
    let dest;
    if (e.key === "ArrowDown") dest = (index + 1) % count;
    else if (e.key === "ArrowUp") dest = (index < 0 ? count : index) - 1;
    else if (index >= 0 && e.key === "Home") dest = 0;
    else if (index >= 0 && e.key === "End") dest = count - 1;
    else return;
    e.preventDefault();
    jumps.at(dest).focus();
  });

  // A dynamic page may replace headings after load. Avoid stealing focus
  // or rebuilding the list when an unrelated part of the page changes.
  function update() {
    changeTimer = 0;
    const focus = shadow.activeElement;
    const line = focus?.closest(".row");
    const old = line && !inTrail ? rows[Number(line.dataset.index)] : null;
    if (!read()) return;
    draw();
    if (!line || panel.hidden) return;
    const idx = old ? rows.findIndex(r => r.head === old.head) : Number(line.dataset.index);
    const cls = Array.from(focus.classList).find(c => c !== "compact");
    const same = list.querySelector('[data-index="' + idx + '"] .' + cls + ":not(:disabled)");
    if (same) same.focus({ preventScroll: true });
    else searchFocus();
  }
  function schedule() {
    if (!changeTimer) changeTimer = setTimeout(update, 120);
  }
  const watch = "h1,h2,h3,h4,h5,h6,main,article,section[id],a[name],[id]";
  function significant(node) {
    return node.nodeType === 1 && (node.matches(watch) || node.querySelector(watch));
  }
  const observer = new MutationObserver(records => {
    if (changeTimer) return;
    if (current !== identity()) return schedule();
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (target?.closest("h2,h3,h4")) return schedule();
      if (record.type === "attributes") {
        if (["id", "name"].includes(record.attributeName) || target?.querySelector("h2,h3,h4")) return schedule();
      } else if (record.type === "childList" &&
        [...record.addedNodes, ...record.removedNodes].some(significant)) return schedule();
    }
  });
  read();
  draw();
  if (demo) {
    document.addEventListener("map-example", event => {
      read();
      inTrail = event.detail === "trail" || event.detail === "moved";
      if (inTrail && !route.length) {
        const sample = ["outdoor-gain", "studio-gain", "credits"];
        const items = sample.map(id => rows.find(row => row.id === id)).filter(Boolean).map(available).filter(Boolean);
        if (event.detail === "moved") {
          pasted.value = core.markdown(core.resolved(page, rows, items)).replace("#studio-gain)", "#old-studio-gain)");
        } else route = items;
      }
      if (!inTrail) search.value = zh ? "增益" : "gain";
      open(true);
      if (event.detail === "moved") {
        if (route.length) say(t("Your list is intact. Try this example with an empty list.",
          "已保留当前清单，使用空清单时可以核对示例。"));
        else say(t("One old link. Choose Check saved list below.", "有一条旧链接，点下方的「核对清单」。"));
      }
    });
    document.addEventListener("map-language", () => {
      zh = language();
      search.value = "";
      read();
      draw();
    });
  }
  observer.observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ["id", "name", "style", "class", "hidden", "aria-hidden", "inert", "open", "role"],
  });
  window.addEventListener("popstate", schedule);
  window.addEventListener("pageshow", schedule);
  window.addEventListener("resize", schedule, { passive: true });
}

install(core, ":host {\n  all: initial;\n  color-scheme: light dark;\n  position: fixed;\n  bottom: max(16px, env(safe-area-inset-bottom));\n  inset-inline-end: max(16px, env(safe-area-inset-right));\n  direction: ltr;\n  z-index: 2147483000;\n  pointer-events: none;\n  --paper: #fff;\n  --surface: #f3f6f5;\n  --line: #d6dfdc;\n  --text: #182f2b;\n  --muted: #4a615d;\n  --accent: #115e52;\n  --inverse: #fff;\n  --tint: #ddf4ed;\n  --warn: #933913;\n  --shadow: 0 16px 52px #102c2730, 0 3px 10px #142e2514;\n}\n* { box-sizing: border-box; }\n[hidden] { display: none !important; }\n.map {\n  width: 388px;\n  font: 14px/1.4 system-ui, -apple-system, \"Segoe UI\", sans-serif;\n  color: var(--text);\n  text-align: start;\n  max-width: calc(100vw - 32px);\n  overflow-wrap: anywhere;\n  display: flex;\n  flex-direction: column;\n  align-items: flex-end;\n  gap: 10px;\n}\n.panel, .dock { pointer-events: auto; }\n.panel {\n  background: var(--paper);\n  border: 1px solid var(--line);\n  border-radius: 18px;\n  box-shadow: var(--shadow);\n  padding: 12px;\n  display: flex;\n  flex-direction: column;\n  gap: 9px;\n  width: 388px;\n  max-width: calc(100vw - 32px);\n  max-height: min(732px, calc(100vh - 86px));\n  max-height: min(732px, calc(100dvh - 86px - env(safe-area-inset-bottom)));\n  overflow: auto;\n  overscroll-behavior: contain;\n}\nbutton, input, textarea {\n  color: inherit;\n  font: inherit;\n  background: transparent;\n  margin: 0;\n  border: 0;\n  min-width: 0;\n  border-radius: 8px;\n}\nbutton {\n  cursor: pointer;\n  font-weight: 590;\n  padding: 7px 10px;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  line-height: 1.25;\n  min-height: 34px;\n}\nbutton:disabled { opacity: .55; cursor: default; }\nbutton:hover:not(:disabled) { background: var(--surface); }\n:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }\nnav :focus-visible { outline-offset: -2px; }\nsvg {\n  flex: none;\n  width: 16px;\n  height: 16px;\n  fill: none;\n  stroke: currentColor;\n  stroke-width: 1.9;\n  stroke-linecap: round;\n  stroke-linejoin: round;\n}\nh2, p { margin: 0; }\nh2 { font-size: 17px; font-weight: 670; letter-spacing: -.02em; margin-inline-end: auto; }\n.head, .dock, .modes, .field, .actions, .row { display: flex; align-items: center; gap: 4px; }\n.head { padding-inline-start: 4px; }\n.panel > :not(nav), .compact, .order { flex: none; }\n.compact { width: 34px; padding: 0; }\n.language { font-size: 13px; }\n.modes { background: var(--surface); padding: 3px; border-radius: 10px; }\n.modes > button, .actions > button { flex: 1; font-size: 13px; }\n.modes > button[aria-pressed=true] {\n  background: var(--paper);\n  box-shadow: 0 1px 4px #142e2524;\n  color: var(--accent);\n}\n.field {\n  border: 1px solid var(--line);\n  color: var(--muted);\n  border-radius: 10px;\n  padding: 0 10px;\n  gap: 8px;\n}\n.field:focus-within { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }\n.field input { flex: 1; outline: none; color: var(--text); padding: 9px 0; font-size: 16px; }\ninput::placeholder { color: var(--muted); opacity: 1; font-size: 14px; }\n.notice, .tip, .why { color: var(--muted); font-size: 12px; }\n.notice { padding: 1px 4px; font-variant-numeric: tabular-nums; }\n.tip { padding: 2px 4px; }\nnav {\n  overflow: auto;\n  overscroll-behavior: contain;\n  min-height: 82px;\n  scrollbar-width: thin;\n}\nnav:empty { min-height: 0; }\n.row {\n  border-top: 1px solid var(--line);\n  padding: 3px 0;\n}\n.jump {\n  flex: 1;\n  display: block;\n  text-align: start;\n  padding: 8px 7px;\n  line-height: 1.36;\n  overflow-wrap: anywhere;\n}\n.jump > * { display: block; }\nsmall, .why { font-weight: 400; font-size: 12px; color: var(--muted); }\nstrong { font-weight: 610; }\n.add { border: 1px solid var(--line); color: var(--accent); }\n.add[aria-pressed=true], .add.add[aria-pressed=true]:hover { background: var(--tint); border-color: var(--tint); }\n.order { color: var(--accent); font: 600 12px/1.4 ui-monospace, monospace; padding-left: 3px; }\n.missing .order, .missing .why { color: var(--warn); }\n.saved .jump { opacity: 1; }\n.resume {\n  display: grid;\n  gap: 8px;\n  padding-top: 8px;\n  border-top: 1px solid var(--line);\n}\n.paste-label { font-size: 13px; }\n.load, .repair {\n  color: var(--accent);\n  background: var(--tint);\n  font-size: 13px;\n}\n.repair { flex: 0 0 100%; overflow-wrap: anywhere; padding: 8px; }\n.missing { flex-wrap: wrap; }\n.output, .pasted {\n  resize: vertical;\n  color: var(--muted);\n  background: var(--surface);\n  border: 1px solid var(--line);\n  padding: 8px;\n  width: 100%;\n  font: 12px/1.5 ui-monospace, monospace;\n  min-height: 54px;\n  max-height: 160px;\n  word-break: break-all;\n}\n.dock { gap: 8px; }\n.dock button, .primary {\n  padding: 0 15px;\n  height: 42px;\n  background: var(--accent);\n  color: var(--inverse);\n  border: 1px solid transparent;\n}\n.dock button { border-radius: 22px; box-shadow: var(--shadow); font-size: 14px; }\n.dock .next { background: var(--paper); color: var(--accent); border-color: var(--line); }\n.dock button:hover:not(:disabled), .primary:hover:not(:disabled) {\n  background: var(--text);\n  color: var(--inverse);\n}\n.actions button { min-height: 38px; height: auto; padding: 7px 5px; border: 1px solid var(--line); }\n@media (max-width: 420px), (max-height: 460px) {\n  :host { inset-inline-end: max(8px, env(safe-area-inset-right)); bottom: max(8px, env(safe-area-inset-bottom)); }\n  .panel, .map { max-width: calc(100vw - 16px); }\n  .panel {\n    padding: 9px;\n    gap: 6px;\n    max-height: calc(100vh - 68px);\n    max-height: calc(100dvh - 68px - env(safe-area-inset-bottom));\n  }\n  .row, .head { gap: 2px; }\n  .compact { width: 32px; }\n  .dock button { height: 40px; padding: 0 10px; font-size: 13px; }\n  .jump { padding: 8px 4px; }\n  .modes button { padding-inline: 4px; }\n}\n@media (max-height: 443px) {\n  .map { gap: 5px; }\n  .panel { max-height: calc(100dvh - 57px - env(safe-area-inset-bottom)); }\n  .tip { display: none; }\n  .panel > nav { flex: none; max-height: 160px; }\n  .panel > .output { order: 2; }\n  .panel > .actions { order: 1; }\n}\n@media (prefers-color-scheme: dark) {\n  :host {\n    --paper: #182321;\n    --surface: #22322f;\n    --line: #3c504b;\n    --text: #e9f4f0;\n    --muted: #adbfba;\n    --accent: #8de1c8;\n    --inverse: #112b24;\n    --tint: #234c41;\n    --warn: #ffc295;\n    --shadow: 0 10px 48px #0007;\n  }\n}\n@media (forced-colors: active) {\n  button { border: 1px solid ButtonText; }\n  button[aria-pressed=true] { outline: 2px solid Highlight; outline-offset: -3px; }\n  .field:focus-within { outline: 2px solid Highlight; }\n}\n");
})();
