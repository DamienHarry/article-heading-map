"use strict";
// A small reproducible example. The browser obtains the same rows from the DOM.
// Here the intended replacement is known in advance, like a test assertion.
const core = require("../src/core.cjs");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const page = core.demoHome;
const rows = core.indexRows([
  { name: "Outdoors", level: 2, id: "outdoors" },
  { name: "Gain", level: 3, id: "outdoor-gain" },
  { name: "Studio", level: 2, id: "studio" },
  { name: "Gain", level: 3, id: "studio-gain" },
  { name: "Publish", level: 2, id: "publish" },
  { name: "Metadata", level: 3, id: "metadata" },
  { name: "Credits", level: 4, id: "credits" },
]);
const saved = readFileSync(join(__dirname, "previous.txt"), "utf8");
const restored = core.restore(page, saved);
assert.ok(restored.ok);
const { items } = restored;
const old = core.resolved(page, rows, items);
assert.deepEqual(old.map(stop => !!stop.row), [true, false, true]);
assert.equal(core.markdown(old), "");
const target = core.replacement(page, rows, items, 1);
assert.equal(target.id, "studio-gain");
const ambiguous = rows.concat({ ...rows[3], id: "another" });
assert.equal(core.replacement(page, ambiguous, items, 1), null);
const accepted = [items[0], target, items[2]];
const checked = core.resolved(page, rows, accepted);
const text = core.markdown(checked);
assert.equal(text, saved.replace(/\r\n/g, "\n").replace("#old-studio-gain)", "#studio-gain)"));
assert.deepEqual(core.restore(page, text).items, accepted);
console.log(JSON.stringify({
  before: old.map(stop => stop.row?.id || null),
  proposed: target.id, label: target.label,
  after: checked.map(stop => stop.row.id),
  markdown: text,
}, null, 2));
