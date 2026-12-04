// ==UserScript==
// @name         Article Heading Map
// @namespace    https://github.com/DamienHarry/article-heading-map
// @version      1.0.0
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
  const root = document.querySelector("main article, main .mw-parser-output, #mw-content-text .mw-parser-output, main, article, [role=main]") || document.body;
  const headings = [...root.querySelectorAll("h2,h3,h4")].filter(h => h.textContent.trim() && h.getClientRects().length);
  if (!headings.length) return;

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
  function setOpen(open) {
    panel.hidden=!open;toggle.setAttribute("aria-expanded",String(open));
    if(open) search.focus(); else toggle.focus();
  }
  function render() {
    list.replaceChildren();
    const term=search.value.toLocaleLowerCase();
    for(const head of headings) {
      const name=(head.querySelector(".mw-headline") || head).textContent.replace(/\[edit\]\s*$/i,"").trim();
      if(!name.toLocaleLowerCase().includes(term)) continue;
      const item=document.createElement("button");item.textContent=name;
      item.style.paddingInlineStart=(.45+(Number(head.tagName[1])-2)*.8)+"rem";
      item.onclick=()=>{
        setOpen(false);
        head.scrollIntoView({block:"start"});
        const hadTabindex=head.hasAttribute("tabindex");
        if(!hadTabindex) head.setAttribute("tabindex","-1");
        head.focus({preventScroll:true});
        if(!hadTabindex) head.addEventListener("blur",()=>head.removeAttribute("tabindex"),{once:true});
      };
      list.append(item);
    }
    if(!list.childElementCount) list.textContent="No matching headings.";
  }
  search.oninput=render;
  toggle.onclick=()=>setOpen(panel.hidden);
  shadow.addEventListener("keydown",event=>{
    if(event.key==="Escape" && !panel.hidden){ event.preventDefault();setOpen(false); }
    if(event.key==="Enter" && event.target===search) list.querySelector("button")?.click();
  });
  panel.append(search,list);shadow.append(style,panel,toggle);document.body.append(host);render();
})();
