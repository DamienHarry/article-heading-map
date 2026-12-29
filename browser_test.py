"""Optional offline checks for the release userscript and the single-file demo.

Only in-memory, synthetic pages are ever served. No userscript manager, account,
extension, network, browser history or private reading data are required.
"""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = Path(__file__).resolve().parent
DEMO = "https://map.test/index.html"
DOC = "https://docs.python.org/3/library/mock.html"
HOME = "https://damienharry.github.io/article-heading-map/"
SCRIPT = (BASE / "heading-map.user.js").read_text(encoding="utf-8")
HOST = "[data-article-heading-map]"
FIXTURE = """<!doctype html>
<html lang=en><title>Local docs fixture</title>
<body><aside><h2 id="sidebar">Not content</h2><a name="alias"></a>
<span id="shared"></span><span id="%C3%A9"></span></aside>
<main><article></article></main></body></html>"""
CHAPTERS = """
<h2 id="shared">Duplicate</h2>
<h2 id="alias">Named</h2>
<h2 id="é">Encoded</h2>
<h2>Draft</h2>
<h2 id="outer">Manual</h2>
<section id="real"><h3><span>Steps</span><a href="#real" class="headerlink">¶</a></h3>
<h4>Extra</h4></section>
<h3 id="details" tabindex="0">Details</h3>
<h3><span id="an-id" class="mw-headline">Two</span><span class="mw-editsection">[edit]</span></h3>
<details><summary>Reveal</summary><h3 id="fold">Folded</h3></details>
<div hidden><h2>Secret</h2></div><h3 aria-hidden="true">Decoration</h3>
<h3 style="display:none">Missing</h3>
<nav><h2>Skip me</h2></nav>
"""


def verify(browser, engine, locale):
    zh = locale == "zh-CN"
    errors = []
    ctx = browser.new_context(
        locale=locale, accept_downloads=True, offline=engine == "chromium",
        viewport={"width": 1280, "height": 880},
    )
    pages = {DEMO: (BASE / "index.html").read_bytes(), DOC: FIXTURE}

    def serve(route):
        url = route.request.url.split("#", 1)[0]
        if url not in pages:
            errors.append("Unexpected request " + url)
            return route.abort()
        route.fulfill(body=pages[url], content_type="text/html; charset=utf-8")

    ctx.route("**/*", serve)
    p = ctx.new_page()
    p.set_default_timeout(7000)
    p.on("pageerror", lambda exc: errors.append(str(exc)))
    p.on("console", lambda item: errors.append(item.text[:200]) if item.type == "error" else None)
    get = p.locator
    search = get(".panel input")
    output = get(".panel .output")
    keyboard = p.keyboard
    jumps = get("nav .jump")
    names = get("nav .jump strong")
    pressed = get(".add[aria-pressed=true]")

    def click(selector):
        get(selector).click()

    def size():
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        assert get(".panel").evaluate(
            """n=> {const r=n.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1
              && r.top>=-1 && r.bottom<=innerHeight+1 && n.scrollWidth<=n.clientWidth+1
              && n.querySelector("nav").scrollWidth<=n.querySelector("nav").clientWidth+1;}"""
        )

    def shot(name):
        if os.environ.get("SCREENSHOTS") and engine == "chromium":
            dest = Path(os.environ["SCREENSHOTS"])
            dest.mkdir(exist_ok=True, parents=True)
            p.screenshot(path=dest / (name + "-" + locale + ".png"))

    p.goto(DEMO)
    expect(get(".toggle")).to_be_visible()
    expect(get(".toggle")).to_contain_text("13")
    click("#find")
    expect(search).to_be_focused()
    expect(names).to_have_text(["增益", "增益"] if zh else ["Gain", "Gain"])
    size()
    shot("search")
    expect(get(".jump small")).to_have_text(["户外", "录音室"] if zh else ["Outdoors", "Studio"])
    search.evaluate("""e=>e.dispatchEvent(new KeyboardEvent("keydown",
        {bubbles:true, key:"Enter", composed:true, isComposing:true}))""")
    expect(search).to_be_focused()
    keyboard.press("ArrowUp")
    expect(jumps.nth(1)).to_be_focused()
    keyboard.press("Home")
    expect(jumps.first).to_be_focused()
    keyboard.press("End")
    expect(jumps.last).to_be_focused()
    keyboard.press("ArrowDown")
    expect(jumps.first).to_be_focused()
    keyboard.press("Shift+Enter")
    expect(pressed).to_have_count(1)
    expect(jumps.first).to_be_focused()
    keyboard.press("Shift+Enter")
    expect(pressed).to_have_count(0)
    click(".close")
    expect(get(".toggle")).to_be_focused()
    click("#sample")
    expect(jumps).to_have_count(3)
    expect(output).to_be_visible()
    size()
    shot("trail")
    sample = output.input_value()
    lines = sample.strip().splitlines()
    assert len(lines) == 3 and sample.endswith("\n")
    for row, anchor in zip(lines, ["outdoor-gain", "studio-gain", "credits"], strict=True):
        assert row.endswith("(" + HOME + "#" + anchor + ")")
    assert ("发布 › 元数据 › 署名" if zh else "Publish › Metadata › Credits") in sample
    assert DEMO not in sample
    get(".down").first.click()
    assert "#studio-gain" in output.input_value().splitlines()[0]
    get(".up").nth(1).click()
    assert output.input_value() == sample
    with p.expect_download() as event:
        click(".download")
    assert event.value.suggested_filename == "reading-list.md"
    assert event.value.path().read_bytes() == sample.encode("utf-8")
    p.evaluate("""Object.defineProperty(navigator, "clipboard", { configurable:true, value:{
        writeText:value=>{ window.copied=value; return Promise.resolve(); }
    }})""")
    click(".copy")
    assert p.evaluate("window.copied") == sample
    p.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined})")
    click(".copy")
    expect(output).to_be_focused()
    assert output.evaluate("e=>e.selectionEnd-e.selectionStart===e.value.length")
    click(".start")
    expect(get("#outdoor-gain")).to_be_focused()
    click(".next")
    expect(get("#studio-gain h3")).to_be_focused()
    assert get("#outdoor-gain").get_attribute("tabindex") is None
    click(".next")
    expect(get("article h4")).to_be_focused()
    expect(get(".next")).not_to_be_visible()
    click(".toggle")
    click(".outline")
    search.fill("#studio-gain")
    expect(jumps).to_have_count(1)
    keyboard.press("Escape")
    expect(get(".toggle")).to_have_attribute("aria-expanded", "false")
    click("#extra")
    click(".toggle")
    search.fill("#rain-cover")
    expect(jumps).to_have_count(1)
    keyboard.press("Shift+Enter")
    expect(pressed).to_have_count(1)
    expect(search).to_be_focused()
    click(".trail")
    expect(jumps).to_have_count(4)
    p.evaluate("document.getElementById('extra').click()")
    expect(get(".missing")).to_have_count(1)
    expect(output).to_be_hidden()
    expect(get(".download")).to_be_disabled()
    expect(get(".start")).to_be_disabled()
    click(".missing .remove")
    assert output.input_value() == sample
    for w, h in [(320, 568), (375, 780), (720, 340), (920, 760), (1280, 880)]:
        p.set_viewport_size({"width": w, "height": h})
        size()
        click(".outline")
        search.fill("")
        size()
        click(".trail")
    click(".close")
    click("#locale")
    click(".toggle")
    expect(get(".missing")).to_have_count(3)
    expect(output).to_be_hidden()
    click(".close")
    click("#locale")
    click(".toggle")
    expect(output).to_have_value(sample)
    click(".close")
    p.goto(DEMO + "#trail")
    p.reload()
    expect(output).to_have_value(sample)
    click(".close")
    p.goto(DEMO + "#moved")
    p.reload()
    assert p.evaluate("window.scrollY") == 0
    expect(get(".pasted")).to_have_value(sample.replace("#studio-gain)", "#old-studio-gain)"))
    click(".load")
    expect(get(".missing")).to_have_count(1)
    expect(get(".start")).to_be_disabled()
    expect(output).to_be_hidden()
    expect(get(".repair")).to_contain_text("#studio-gain")
    size()
    shot("review")
    click(".repair")
    expect(output).to_have_value(sample)
    expect(get(".download")).to_be_enabled()
    for _ in range(3):
        get(".remove").first.click()
    expect(get(".pasted")).to_be_visible()
    get(".pasted").fill(sample.replace(HOME, DOC))
    click(".load")
    expect(jumps).to_have_count(0)
    expect(get(".notice")).to_contain_text("原页面" if zh else "original page")
    get(".pasted").fill(sample)
    click(".load")
    expect(output).to_have_value(sample)
    click(".close")
    p.goto(DOC)
    p.add_script_tag(content=SCRIPT)
    p.add_script_tag(content=SCRIPT)
    expect(get(HOST)).to_have_count(1)
    expect(get(".toggle")).to_be_hidden()
    get("article").evaluate("(e,value)=>{e.innerHTML=value}", CHAPTERS)
    expect(get(".toggle")).to_be_visible()
    click(".toggle")
    expect(names).to_have_text(["Duplicate", "Named", "Encoded", "Draft", "Manual", "Steps", "Extra", "Details", "Two"])
    expect(get(".add:disabled")).to_have_count(5)
    expect(get("nav .why").first).to_contain_text("Duplicate anchor")
    search.fill("Steps")
    keyboard.press("Shift+Enter")
    expect(search).to_be_focused()
    search.fill("#details")
    keyboard.press("Enter")
    expect(get("#details")).to_be_focused()
    click(".toggle")
    assert get("#details").get_attribute("tabindex") == "0"
    click(".trail")
    assert output.input_value() == "1. [Manual › Steps](" + DOC + "#real)\n"
    # A replacement retaining the same id and text is fine. A renamed parent
    # is not, even when the child id and title both stay unchanged.
    get("#real h3").evaluate("e=>e.replaceWith(e.cloneNode(true))")
    click(".refresh")
    expect(get(".missing")).to_have_count(0)
    get("#outer").evaluate("e=>e.textContent='Changed'")
    expect(get(".missing")).to_have_count(1)
    expect(get(".copy")).to_be_disabled()
    get("#outer").evaluate("e=>e.textContent='Manual'")
    expect(get(".missing")).to_have_count(0)
    # Never export after a last-moment duplicate, before the observer fires.
    result = p.evaluate("""() => {
      const shadow=document.querySelector("[data-article-heading-map]").shadowRoot;
      const twin=document.createElement("aside");twin.id="real";document.body.prepend(twin);
      shadow.querySelector(".copy").click();
      return [shadow.querySelector(".output").hidden,shadow.querySelector(".copy").disabled];
    }""")
    assert result == [True, True]
    get("aside#real").evaluate("e=>e.remove()")
    expect(get(".copy")).to_be_enabled()
    click(".outline")
    search.fill("two")
    keyboard.press("ArrowDown")
    expect(jumps.first).to_be_focused()
    get("details").evaluate("d=>d.open=true")
    expect(get(".toggle")).to_contain_text("10")
    expect(jumps.first).to_be_focused()
    p.evaluate("history.replaceState(null,'','?edition=draft')")
    click(".refresh")
    expect(get(".trail")).to_contain_text("0")
    expect(get(".add:enabled")).to_have_count(0)
    p.evaluate("history.replaceState(null,'','?utm_medium=example')")
    click(".refresh")
    search.fill("#an-id")
    keyboard.press("Shift+Enter")
    click(".trail")
    assert output.input_value() == "1. [Manual › Two](" + DOC + "#an-id)\n"
    ctx.close()
    assert not errors, errors
    print(engine, locale, "navigation, list, downloads, layout, live updates and stale targets passed", flush=True)


def main():
    engine = os.getenv("ENGINE", "chromium")
    with sync_playwright() as pw:
        browser = getattr(pw, engine).launch(executable_path=os.getenv(engine.upper() + "_PATH") or None)
        for locale in ("en-US", "zh-CN"):
            verify(browser, engine, locale)
        browser.close()


if __name__ == "__main__":
    main()
