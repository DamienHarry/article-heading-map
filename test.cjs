"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const vm = require("node:vm");
const core = require("./src/core.cjs");
const { build } = require("./build.cjs");

const files = build();
const script = files["heading-map.user.js"];
const demo = files["index.html"];
const example = "https://docs.python.org/3/library/example.html";
const sample = () => core.indexRows([
  { name: "Outdoors", id: "outdoors", level: 2 },
  { name: "Gain", id: "outdoor-gain", level: 3 },
  { name: "Studio", id: "studio", level: 2 },
  { name: "Gain", id: "studio-gain", level: 3 },
  { name: "Details", id: "notes", level: 4 },
]);

function mock(name, attrs) {
  return {
    tagName: "H2", id: "", isConnected: true,
    getClientRects: () => [{}], closest: () => null, querySelector: () => null,
    cloneNode: () => ({ querySelectorAll: () => [], textContent: name }), ...attrs,
  };
}
function documentWith(article, main) {
  const root = heads => ({ querySelectorAll: () => heads });
  return {
    querySelector: q => q === "main article" ? root(article) : q === "main" ? root(main) : null,
    querySelectorAll: () => [...article, ...main],
  };
}

test("release files match source and the inlined sample is the same userscript", () => {
  for (const [name, code] of Object.entries(files))
    assert.equal(readFileSync(join(__dirname, name), "utf8"), code, "Rebuild with node build.cjs");
  new vm.Script(script);
  assert.ok(demo.includes('<script data-outline-example="true">' + script + "</script>"));
  assert.doesNotMatch(demo, /<script[^>]+src=|<link[^>]+rel="stylesheet"|@@[A-Z]+@@/i);
});

test("only the original three URL patterns, no privileges, frames, storage or network", () => {
  const patterns = Array.from(script.matchAll(/@match\s+(.+)/g), m => m[1].trim());
  assert.deepEqual(patterns, ["https://developer.mozilla.org/*", "https://docs.python.org/*", "https://*.wikipedia.org/wiki/*"]);
  assert.deepEqual(Array.from(script.matchAll(/@grant\s+(.+)/g), m => m[1].trim()), ["none"]);
  assert.match(script, /@noframes/);
  assert.doesNotMatch(script, /@(?:require|include|resource|connect)|fetch\(|XMLHttpRequest|localStorage|sessionStorage|document\.cookie|GM_/);
});

test("demo only permits the exact script and CSS bytes", () => {
  const policy = demo.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(policy, /^default-src 'none'/);
  assert.doesNotMatch(policy, /unsafe|https:/);
  const blocks = Array.from(demo.matchAll(/<(script|style)[^>]*>([\s\S]+?)<\/\1>/g), m => m[2]);
  assert.equal(blocks.length, 3);
  blocks.push(readFileSync(join(__dirname, "src/panel.css"), "utf8"));
  const hashes = blocks.map(code => "sha256-" + createHash("sha256").update(code).digest("base64"));
  assert.deepEqual(Array.from(policy.matchAll(/'(sha256-[^']+)'/g), m => m[1]).sort(), hashes.sort());
});

test("prefer an article to the surrounding page, ignoring hidden and empty headings", () => {
  const doc = documentWith([
    mock(" Heading [edit] "), mock("hidden", { getClientRects: () => [] }),
    mock("detached", { isConnected: false }), mock("sidebar", { closest: () => ({}) }), mock("  "),
  ], [mock("unrelated")]);
  assert.deepEqual(core.collect(doc).map(h => h.name), ["Heading"]);
});
test("fall back from empty article, fold full-width words and Latin accents", () => {
  const rows = core.collect(documentWith([], [mock("Keyboard   navigation"), mock("Crème")]));
  assert.equal(core.filter(rows, "  ＮＡＶ keyboard ")[0].name, "Keyboard navigation");
  assert.equal(core.filter(rows, "creme")[0].name, "Crème");
  assert.notEqual(core.normalize("は"), core.normalize("ば"));
  assert.equal(core.normalize("ガ"), core.normalize("ガ"));
});
test("parents disambiguate names, adjacent peers pop and matching includes an exact fragment", () => {
  const rows = sample();
  assert.deepEqual(rows[4].parents, ["Studio", "Gain"]);
  assert.deepEqual(core.filter(rows, "gain outdoors").map(r => r.id), ["outdoor-gain"]);
  assert.deepEqual(core.filter(rows, "#studio-gain").map(r => r.id), ["studio-gain"]);
  assert.deepEqual(core.filter(rows, "studio gain").map(r => r.id), ["studio-gain", "notes"]);
  assert.equal(core.filter(rows, " ").length, 5);
});
test("jumps remain possible when a section has no permalink", () => {
  const [row] = core.collect(documentWith([mock("Draft")], []));
  assert.equal(row.name, "Draft");
  assert.equal(row.problem, "none");
  assert.equal(core.entry(example, row), null);
});
test("document-wide conflicts include legacy anchors and IDs outside the chosen article", () => {
  const row = mock("First", { id: "first" });
  const legacy = { tagName: "A", id: "other", getAttribute: () => "first" };
  const entries = core.collect(documentWith([row], [legacy]));
  assert.equal(entries[0].problem, "duplicate");
  assert.equal(core.entry(example, entries[0]), null);
  const same = { tagName: "A", id: "hello", getAttribute: () => "hello" };
  assert.equal(core.targets(documentWith([same], [])).get("hello"), same);
});
test("an encoded target must not intercept the raw Unicode target", () => {
  const row = mock("Café", { id: "é" });
  assert.equal(core.collect(documentWith([row], [mock("Other", { id: "%C3%A9" })]))[0].problem, "duplicate");
  assert.equal(core.collect(documentWith([row], []))[0].id, "é");
});
test("Sphinx section belongs only to its actual first heading", () => {
  const section = { id: "steps", querySelector: () => first };
  const first = mock("Steps", { closest: () => section });
  const second = mock("Unnumbered", { closest: () => section });
  const ids = new Map([["steps", section]]);
  assert.deepEqual(core.address(first, ids), { id: "steps", problem: "" });
  assert.deepEqual(core.address(second, ids), { id: "", problem: "none" });
});
test("a MediaWiki child span can supply the real ID", () => {
  const child = { id: "二" };
  const head = mock("第二章", { querySelector: () => child });
  assert.equal(core.address(head, new Map([["二", child]])).id, "二");
});

test("only supported article locations can be shared", () => {
  for (const url of [example, "https://developer.mozilla.org/en-US/docs/Web", "https://zh.wikipedia.org/wiki/Test",
    "https://en.m.wikipedia.org/wiki/Main_Page"]) {
    assert.equal(core.publicPage(url + "#old"), url);
    assert.equal(core.publicPage(url + "?utm_source=a&utm_campaign=b#old"), url);
  }
  for (const url of ["", "file:///a/docs.html", "https://docs.python.org.evil.test/page",
    "https://pretendwikipedia.org/wiki/Thing", "https://en.wikipedia.org/w/index.php",
    "http://docs.python.org/hello", "https://docs.python.org:8080/page", "https://me@docs.python.org/page",
    example + "?utm_medium=a&oldid=833", example + "?key=secret", example + "\nheader", example + "x".repeat(3000)])
    assert.equal(core.publicPage(url), "", url.slice(0, 80));
  assert.equal(core.publicPage("file:///home/reader/Downloads/outline.html#old", true), core.demoHome);
});
test("path and fragment encode parentheses and round-trip UTF-8, spaces, percent signs and slashes", () => {
  const base = core.publicPage("https://en.wikipedia.org/wiki/Record_(sound)");
  assert.equal(base, "https://en.wikipedia.org/wiki/Record_%28sound%29");
  for (const id of ["é", "%C3%A9", "A%B#C", "a/b", "声 (音)", "'*!?", "mood🎧", "x]&y["]) {
    const url = core.linkTo(base, id);
    assert.doesNotMatch(url, /[()\s]/);
    assert.equal(decodeURIComponent(new URL(url).hash.slice(1)), id);
  }
});
test("control codes, text fragments and broken Unicode cannot become a different target", () => {
  for (const id of ["bad\u0000", "a\tb", "a:~:text=x", "a\u202eb", "\ud800", "\udc00", "a".repeat(1001)]) {
    const head = mock("x", { id });
    assert.equal(core.address(head, new Map([[id, head]])).problem, "unsafe");
    assert.equal(core.linkTo(example, id), "");
  }
  assert.equal(core.entry(example, { label: "abc\u202etest", id: "x", path: ["ok"] }), null);
});
test("ordered stops are independent of document order, use full breadcrumbs and end with LF", () => {
  const rows = sample();
  const route = [3, 1].map(i => core.entry(example, rows[i]));
  const results = core.resolved(example, rows, route);
  assert.equal(core.markdown(results), "1. [Studio › Gain](" + example + "#studio-gain)\n" +
    "2. [Outdoors › Gain](" + example + "#outdoor-gain)\n");
});
test("a missing, renamed or reparented step invalidates the entire file", () => {
  const rows = sample();
  const route = [1, 3].map(i => core.entry(example, rows[i]));
  const resolve = (fresh, page = example) => core.markdown(core.resolved(page, fresh, route));
  assert.ok(resolve(sample()));
  assert.equal(resolve(rows.slice(0, 3)), "");
  assert.equal(resolve(rows, example + "2"), "");
  rows[0].name = "Field";
  assert.equal(resolve(core.indexRows(rows)), "");
  rows[0].name = "Outdoors";
  rows[1].name = "Level";
  assert.equal(resolve(core.indexRows(rows)), "");
});
test("do not compare a path solely by its joined text", () => {
  const route = [core.entry(example, sample()[1])];
  const changed = core.indexRows([{ name: "Outdoors › Gain", id: "outdoor-gain", level: 2 }]);
  assert.equal(route[0].label, changed[0].label);
  assert.equal(core.markdown(core.resolved(example, changed, route)), "");
});
test("Markdown control characters in a heading stay literal", () => {
  const rows = core.indexRows([{ name: "[x](z) *a* &amp; <i> | _a_ \\!", id: "one)", level: 2 }]);
  const stops = core.resolved(example, rows, [core.entry(example, rows[0])]);
  assert.equal(core.markdown(stops),
    "1. [\\[x\\](z) \\*a\\* \\&amp; \\<i\\> \\| \\_a\\_ \\\\\\!](" + example + "#one%29)\n");
});
test("moving a stop only swaps adjacent valid indexes", () => {
  const list = [1, 2, 3];
  for (const [index, delta] of [[0, -1], [2, 1], [-1, 1], [1, 2], [1, 0], [0.5, 1]])
    assert.equal(core.move(list, index, delta), false);
  assert.deepEqual(list, [1, 2, 3]);
  assert.equal(core.move(list, 2, -1), true);
  assert.deepEqual(list, [1, 3, 2]);
  assert.equal(core.move(list, 1, 1), true);
  assert.deepEqual(list, [1, 2, 3]);
});
test("empty lists and overlong lists cannot export", () => {
  assert.equal(core.markdown([]), "");
  const rows = core.indexRows(Array.from({ length: 25 }, (_, i) => ({ name: "Chapter " + i, level: 2, id: "c" + i })));
  const stops = core.resolved(example, rows, rows.map(r => core.entry(example, r)));
  assert.equal(core.markdown(stops), "");
  assert.equal(core.markdown(stops.slice(0, 24)).trim().split("\n").length, 24);
  assert.equal(core.short("🎧🌿✈", 2), "🎧…");
});

test("restore keeps order and accepts Windows Markdown line endings, optional BOM and final LF", () => {
  const rows = sample();
  const items = [3, 1, 4].map(i => core.entry(example, rows[i]));
  const saved = core.markdown(core.resolved(example, rows, items));
  for (const text of [saved, saved.trimEnd(), "\uFEFF" + saved.replace(/\n/g, "\r\n")])
    assert.deepEqual(core.restore(example, text), { ok: true, items });
});
test("a breadcrumb separator in a real heading survives a save and restore", () => {
  const rows = core.indexRows([
    { name: "Audio › Video", id: "音", level: 2 },
    { name: "One &#8250; two / ](x) <> \\\\[abc] › end", id: "声%20(音)", level: 3 },
  ]);
  const items = rows.map(row => core.entry(example, row));
  const saved = core.markdown(core.resolved(example, rows, items));
  assert.match(saved, /Audio &#8250; Video › One \\&#8250;/);
  assert.deepEqual(core.restore(example, saved), { ok: true, items });
});
test("restore accepts no other pages, queries, duplicate targets, rich text or extra lines", () => {
  const valid = "1. [Title](" + example + "#intro)\n";
  for (const text of ["", valid.replace(example, example + "?id=x"), valid.replace(example, example + "2"),
    valid.replace("#intro", "#%23%"), valid.replace("#intro", "#%69ntro"), valid.replace("#intro", "#"),
    valid.replace("#intro", "#x%0Abar"), valid.replace("#intro", "#:~:test"), valid + "\n", valid + "note",
    valid.replace("Title", "<b>hello</b>"), valid.replace("Title", "Heading › B › C › D"),
    "1. [x](file:///tmp/other)\n", valid + valid.replace(/^1/, "2"), "x".repeat(core.maxInput + 1)])
    assert.equal(core.restore(example, text).ok, false, text.slice(0, 100));
  assert.equal(core.restore("", valid).reason, "page");
  assert.equal(core.restore(example, valid.repeat(25)).reason, "size");
  assert.equal(core.restore(example, valid + valid.replace(/^1/, "2")).line, 2);
});
test("suggest only a uniquely matching, eligible and unused replacement", () => {
  const rows = sample();
  const old = core.entry(example, rows[1]);
  const route = [old];
  assert.equal(core.replacement(example, rows, route, 0), null);
  rows[1].id = "new-outdoor";
  const candidate = core.replacement(example, rows, route, 0);
  assert.equal(candidate.id, "new-outdoor");
  assert.equal(old.id, "outdoor-gain");
  assert.equal(core.markdown(core.resolved(example, rows, route)), "");
  assert.equal(core.replacement(example, rows, [old, candidate], 0), null);
  assert.equal(core.replacement(example + "2", rows, route, 0), null);
  assert.equal(core.replacement(example, [...rows, { ...rows[1], id: "also" }], route, 0), null);
  rows[1].problem = "duplicate";
  assert.equal(core.replacement(example, rows, route, 0), null);
  assert.equal(core.replacement(example, rows.filter((_, i) => i !== 1), route, 0), null);
});

test("the saved example requires a review and leaves the other two destinations alone", () => {
  const { execFileSync } = require("node:child_process");
  const result = JSON.parse(execFileSync(process.execPath, [join(__dirname, "examples/replay.cjs")]));
  assert.deepEqual(result.before, ["outdoor-gain", null, "credits"]);
  assert.deepEqual(result.after, ["outdoor-gain", "studio-gain", "credits"]);
  for (const id of result.after) assert.ok(demo.includes('id="' + id + '"'));
  assert.ok(!demo.includes('id="old-studio-gain"'));
});
