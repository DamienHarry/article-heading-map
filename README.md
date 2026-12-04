# Article Heading Map

A keyboard-accessible Tampermonkey userscript for searchable page outlines on MDN, Wikipedia and the Python docs. 为长文档添加可检索的标题导航，可用键盘跳转。

[Open the live demo](https://damienharry.github.io/article-heading-map/)

## Install and try

With a compatible userscript manager installed, open [heading-map.user.js](https://damienharry.github.io/article-heading-map/heading-map.user.js), review the three website patterns and install. On a supported article, choose **Outline**, type part of a heading, and press Enter. Escape closes the panel. Tab moves between the heading buttons.

To test the demo locally, download both `index.html` and `heading-map.user.js` into the same folder. The demo uses the same implementation as the installed script. Visible h2, h3 and h4 headings are indexed once at startup. Refresh after a page swaps article content dynamically. Works without storage, telemetry, external scripts or privileged APIs.

## License

[MIT](./LICENSE).
