(() => {
  "use strict";
  const id = name => document.getElementById(name);
  const locale = id("locale");
  const extra = id("extra");
  const added = id("added");
  const strings = new Map(Array.from(document.querySelectorAll("[data-zh]"), n => [n, n.textContent]));
  const names = new Map(Array.from(document.querySelectorAll("[data-label]"), n => [n, n.getAttribute("aria-label")]));
  let zh = /^zh\b/i.test(navigator.language) || /^(?:#zh|#trail-zh|#moved-zh)$/.test(location.hash);
  function setExtra() {
    extra.textContent = added.hidden ? (zh ? "＋ 增补防雨章节" : "+ Insert rain cover section") :
      (zh ? "− 隐藏防雨章节" : "− Hide rain cover section");
    extra.setAttribute("aria-expanded", String(!added.hidden));
  }
  function render() {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = "Article Heading Map · " + (zh ? "录音随记" : "Field recorder notes");
    for (const [node, en] of strings) node.textContent = zh ? node.dataset.zh : en;
    for (const [node, en] of names) node.setAttribute("aria-label", zh ? node.dataset.label : en);
    locale.textContent = zh ? "English" : "中文";
    locale.lang = zh ? "en" : "zh-CN";
    setExtra();
    document.dispatchEvent(new Event("map-language"));
  }
  const show = detail => document.dispatchEvent(new CustomEvent("map-example", { detail }));
  id("find").onclick = () => show("find");
  id("sample").onclick = () => show("trail");
  id("oldLink").onclick = () => show("moved");
  extra.onclick = () => { added.hidden = !added.hidden; setExtra(); };
  locale.onclick = () => { zh = !zh; render(); };
  if (location.hash === "#rain-cover") added.hidden = false;
  window.addEventListener("hashchange", () => {
    if (location.hash === "#rain-cover") {
      added.hidden = false;
      setExtra();
      id("rain-cover").scrollIntoView();
    }
  });
  render();
  if (["#trail", "#trail-zh"].includes(location.hash)) show("trail");
  if (["#moved", "#moved-zh"].includes(location.hash)) show("moved");
})();
