// ==UserScript==
// @name         Article Heading Map
// @namespace    https://github.com/DamienHarry/article-heading-map
// @version      1.1.0
// @description  Jump between headings in long documentation pages. Keyboard accessible, local, and dependency-free.
// @match        https://developer.mozilla.org/*
// @match        https://docs.python.org/*
// @match        https://*.wikipedia.org/wiki/*
// @grant        none
// @run-at       document-idle
// @license      MIT
// ==/UserScript==

(() => {
  "use strict";
  if (window.top !== window.self || document.querySelector("[data-article-heading-map]")) return;
  function normalize(value) {
    return value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  }
  function headingText(head) {
    const copy=(head.querySelector(".mw-headline") || head).cloneNode(true);
    for (const extra of copy.querySelectorAll(".mw-editsection,.headerlink,[aria-hidden=true],.visually-hidden")) extra.remove();
    return copy.textContent.replace(/\[edit\]\s*$/i,"").trim();
  }
  function collect() {
    // Query in priority order. A selector list returns the earliest element
    // in document order, which may be an ancestor containing navigation.
    const roots=["main article","#mw-content-text .mw-parser-output","main .mw-parser-output",
      "[role=main]","main","article"];
    for (const root of [...roots.map(selector=>document.querySelector(selector)),document.body]) {
      if (!root) continue;
      const rows=[];
      for(const head of root.querySelectorAll("h2,h3,h4")) {
        if(head.closest("nav,aside,footer,[hidden],[aria-hidden=true]") || !head.getClientRects().length) continue;
        const name=headingText(head);
        if (name) rows.push({head,name,match:normalize(name)});
      }
      if (rows.length) return rows;
    }
    return [];
  }
  let headings=collect();
  if(!headings.length)return;

  const host = document.createElement("div");
  host.setAttribute("data-article-heading-map", "");
  const shadow = host.attachShadow({mode:"open"});
  const style = document.createElement("style");
  style.textContent = [
    ":host{all:initial;position:fixed;bottom:1rem;right:1rem;z-index:2147483000;color:#163532;font:15px/1.45 system-ui,sans-serif;direction:ltr}",
    "*{box-sizing:border-box}button,input{font:inherit}button{cursor:pointer}",
    ".toggle{display:block;margin-left:auto;padding:.5rem .85rem;border:1px solid #325d56;background:#22584f;color:white;border-radius:6px}",
    "section{width:min(21rem,calc(100vw - 2rem));background:white;border:1px solid #88a59f;padding:.85rem;margin-bottom:.45rem;border-radius:8px;box-shadow:0 4px 20px #162f292c}",
    "input{width:100%;border:1px solid #91a8a2;padding:.4rem;color:#142f29;background:white}",
    "nav{overflow:auto;max-height:min(47vh,22rem);margin-top:.45rem}nav button{display:block;text-align:left;width:100%;background:white;color:#183c35;border:0;border-bottom:1px solid #dbe5e1;padding:.4rem}",
    "button:focus-visible,input:focus-visible{outline:2px solid #146f5c;outline-offset:-2px}[hidden]{display:none}"
  ].join("\n");
  const panel = document.createElement("section"); panel.id="outline-panel"; panel.hidden=true;
  const search = document.createElement("input"); search.type="search"; search.placeholder="Filter headings"; search.setAttribute("aria-label","Filter headings");
  const list = document.createElement("nav"); list.setAttribute("aria-label","Page headings");
  const toggle=document.createElement("button"); toggle.className="toggle"; toggle.textContent="Outline";
  toggle.setAttribute("aria-controls",panel.id); toggle.setAttribute("aria-expanded","false");
  const notice=document.createElement("small");
  notice.setAttribute("role","status");
  const refresh=document.createElement("button");
  refresh.type="button";refresh.textContent="Refresh";refresh.style.margin=".45rem 0 0 .65rem";
  refresh.onclick=()=>{headings=collect();render();search.focus();};
  function setOpen(open) {
    panel.hidden=!open;toggle.setAttribute("aria-expanded",String(open));
    if(open) {
      headings=collect();
      render();search.focus();search.select();
    } else toggle.focus();
  }
  function render() {
    list.replaceChildren();
    const terms=normalize(search.value).split(" ");
    for(const {head,name,match} of headings) {
      if(!terms.every(word=>match.includes(word))) continue;
      const item=document.createElement("button");item.textContent=name;
      item.style.paddingInlineStart=(.45+(Number(head.tagName[1])-2)*.8)+"rem";
      item.onclick=()=>{
        if(!head.isConnected || !head.getClientRects().length) {refresh.click();return;}
        setOpen(false);
        head.scrollIntoView({block:"start"});
        const hadTabindex=head.hasAttribute("tabindex");
        if(!hadTabindex) head.setAttribute("tabindex","-1");
        head.focus({preventScroll:true});
        if(!hadTabindex) head.addEventListener("blur",()=>head.removeAttribute("tabindex"),{once:true});
      };
      list.append(item);
    }
    notice.textContent=list.childElementCount+" / "+headings.length+" headings";
    if(!list.childElementCount) list.textContent="No matching headings.";
  }
  search.oninput=render;
  toggle.onclick=()=>setOpen(panel.hidden);
  shadow.addEventListener("keydown",event=>{
    if (panel.hidden || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const stop=()=>{event.preventDefault();event.stopPropagation();};
    if (event.key==="Escape") {stop();setOpen(false);return;}
    if (event.key==="Enter" && event.target===search) {
      stop();list.querySelector("button")?.click();return;
    }
    const items=Array.from(list.children);
    const i=items.indexOf(event.target);
    if (!items.length || (event.target!==search && i<0)) return;
    if (event.key==="ArrowDown") {stop();items[(i+1)%items.length].focus();}
    if (event.key==="ArrowUp") {stop();(i===0?search:i<0?items.at(-1):items[i-1]).focus();}
    if (i>=0 && event.key==="Home") {stop();items[0].focus();}
    if (i>=0 && event.key==="End") {stop();items.at(-1).focus();}
  });
  panel.append(search,list,notice,refresh);shadow.append(style,panel,toggle);document.body.append(host);render();
})();
