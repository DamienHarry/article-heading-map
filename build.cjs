"use strict";

// Rebuild both release files with plain Node. No third-party dependencies.
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const source = file => readFileSync(join(__dirname, "src", file), "utf8").replace(/\r\n/g, "\n");
const hash = data => "'sha256-" + createHash("sha256").update(data).digest("base64") + "'";

function wave() {
  // A deterministic print illustration, unrelated to the sample settings.
  const values = [7, 12, 6, 16, 6, 11, 26, 14, 5, 19, 4, 13];
  const height = i => Math.round(5 + values[i % values.length] *
    (0.48 + (i % 29 > 10 ? 0.55 : 0) + (i % 17 === 0 ? 0.58 : 0)));
  return Array.from({ length: 121 }, (_, i) => {
    const y = height(i);
    return "M" + (50 + i * 5) + " " + (93 - y) + "v" + 2 * y;
  }).join("");
}

function build() {
  const core = source("core.cjs").replace(/^module\.exports = /m, "return ");
  const panel = source("panel.css");
  const script = source("metadata.txt").trimEnd() + "\n\n" +
    "(() => {\n\"use strict\";\nconst core = (() => {\n" + core + "})();\n" +
    source("app.js") + "\ninstall(core, " + JSON.stringify(panel) + ");\n})();\n";
  const css = source("demo.css");
  const demo = source("demo.js");
  if (/<\/script/i.test(script + demo) || /<\/style/i.test(css)) throw Error("Unsafe closing tag");
  const csp = "default-src 'none'; base-uri 'none'; img-src data:; form-action 'none'; " +
    "script-src " + hash(script) + " " + hash(demo) + "; style-src " + hash(css) + " " + hash(panel);
  const inserts = { CSP: csp, STYLE: css, WAVE: wave(), SCRIPT: script, DEMO: demo };
  const html = source("demo.html").replace(/@@([A-Z]+)@@/g, (_, key) => {
    if (!(key in inserts)) throw Error("Unknown template key " + key);
    return inserts[key];
  });
  return { "heading-map.user.js": script, "index.html": html };
}

if (require.main === module) {
  const check = process.argv[2] === "--check";
  if (process.argv.length !== (check ? 3 : 2)) throw Error("Usage: node build.cjs [--check]");
  for (const [name, data] of Object.entries(build())) {
    const file = join(__dirname, name);
    if (check) {
      if (readFileSync(file, "utf8") !== data) throw Error("Run node build.cjs to update " + name);
    } else writeFileSync(file, data);
    console.log(check ? "Verified" : "Built", name, Buffer.byteLength(data), "bytes");
  }
}
module.exports = { build };
