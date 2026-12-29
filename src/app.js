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
