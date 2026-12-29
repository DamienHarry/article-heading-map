# Article Heading Map

A keyboard-accessible Tampermonkey userscript for searchable page outlines on MDN, Wikipedia and the Python docs. 为长文档添加可检索的标题导航，可用键盘跳转。

[Open the live demo](https://damienharry.github.io/article-heading-map/)

## Install and try

With a compatible userscript manager installed, open [heading-map.user.js](https://damienharry.github.io/article-heading-map/heading-map.user.js), review the three website patterns and install. On a supported article, choose **Outline**, type part of a heading, and press Enter. Escape closes the panel. Tab moves between the heading buttons.

To test the demo locally, download both `index.html` and `heading-map.user.js` into the same folder. The demo uses the same implementation as the installed script. Visible h2, h3 and h4 headings are indexed at startup and on each open. Choose **Refresh** to rescan a changed article while the panel stays open. Pages without headings when the script initially runs need a reload. Works without storage, telemetry, external scripts or privileged APIs.

## Find a heading with the keyboard

Search words in any order, including full-width forms. Type `ＮＡＶ keyboard` in the demo. Press ↓ to focus the first match or ↑ for the last. Home and End work within the results, leaving text-field shortcuts alone. Enter during IME composition does not trigger a jump. The outline ignores navigation, footers, sidebars and common edit-link decorations.

**键盘导航**　输入多个关键词可按任意顺序匹配。上下键切换结果，回车跳转，Esc 关闭。页面局部更新后重新打开面板或点击 Refresh。

Run `node --test test.cjs` on Node 18+ for indexing and metadata tests. For a manual browser check, search the demo for `keyboard`, navigate with ↓, press Enter, and verify focus on the heading.

## License

[MIT](./LICENSE).
