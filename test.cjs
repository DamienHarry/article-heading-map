"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");
const code=readFileSync(join(__dirname,"heading-map.user.js"),"utf8");
new vm.Script(code);
function index(article,main){
  const root=rows=>({querySelectorAll:()=>rows});
  const doc={querySelector:q=>q==="main article"?root(article):q==="main"?root(main):null,body:root([])};
  const lib=code.slice(code.indexOf("function normalize"),code.indexOf("let headings=collect"));
  return vm.runInNewContext(lib+";({normalize,collect})",{document:doc});
}
function mock(name,extra={}){
  return {getClientRects:()=>[{}],closest:()=>null,querySelector:()=>null,
    cloneNode:()=>({querySelectorAll:()=>[],textContent:name}),...extra};
}
test("userscript is limited to supported docs sites and requires no privileged grant",()=>{
  const patterns=Array.from(code.matchAll(/@match\s+(.+)/g),m=>m[1].trim());
  assert.deepEqual(patterns,["https://developer.mozilla.org/*","https://docs.python.org/*","https://*.wikipedia.org/wiki/*"]);
  assert.match(code,/@grant\s+none/);
});
test("prefer article over surrounding navigation and skip invisible headings",()=>{
  const {collect}=index([mock(" Heading [edit] "),mock("hidden",{getClientRects:()=>[]}),
    mock("sidebar",{closest:()=>({})}),mock("  ")],[mock("unrelated")]);
  assert.deepEqual(Array.from(collect(),row=>row.name),["Heading"]);
});
test("fall back when an article is empty and normalize full-width search words",()=>{
  const {collect,normalize}=index([],[mock("Keyboard    navigation")]);
  assert.equal(normalize("  ＮＡＶ  keyboard "),"nav keyboard");
  assert.equal(collect()[0].match,"keyboard navigation");
});
