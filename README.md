# Article Heading Map

[Try a moved link](https://damienharry.github.io/article-heading-map/#moved) · [Try a three-stop list](https://damienharry.github.io/article-heading-map/#trail) · [Install userscript](https://damienharry.github.io/article-heading-map/heading-map.user.js) · [中文](README.zh-CN.md)

**Which “Gain” did you mean?** Find a heading by parent, jump to the right section, and share a short reading list. On a later visit, paste the list back to check whether its links still land on the same headings.

A keyboard-friendly userscript for MDN, Wikipedia and the Python docs. The [single-file example](index.html) runs offline in a browser. The script keeps no reading history.

![The second link is stale. Only the Gain under Studio is suggested, leaving Outdoors alone.](docs/review.png)

## Try it in a minute

1. Open the [sample manual](https://damienharry.github.io/article-heading-map/). Choose **Find “Gain”**. Type `studio gain` to narrow two matches to one. Enter focuses that heading.
2. Choose **Check an old link** at the top, then **Check saved list**. The second stop in [this saved list](examples/previous.txt) used `#old-studio-gain`. The example page changed that ID.
3. Check that **Studio › Gain** is the right section. Accept **Use new target #studio-gain**. The list is ready once all three links have targets.
4. Choose **Start**, then **Next** twice. Reopen the list to change the order, copy Markdown, or save `reading-list.md`. Only a successful check enables those controls.

In the example, **Insert rain cover section** changes the page while you read. Try saving that heading, hiding it, and reopening your list. Changing the language of the article also changes its section names. Changing only the panel language keeps them intact.

## Use it on documentation sites

Install a userscript manager such as Tampermonkey. Open [heading-map.user.js](https://damienharry.github.io/article-heading-map/heading-map.user.js), review its metadata and approve it in the manager. Reload an article on a matching site. Choose **Outline** in the bottom corner.

| Task | Control |
| --- | --- |
| Find a section | Words in any order, including parent headings and normalized Latin accents. Try `ＮＡＶ keyboard` or `#studio-gain`. |
| Move and jump | ↑ and ↓ cycle through matches. Home and End work in results. Enter jumps. Esc closes. |
| Make a list | Use **+** or Shift + Enter to toggle a result. Move stops with the arrow buttons. A list holds up to 24 stops on one page. |
| Resume | Open an empty **Reading list** on the original page. Paste the exported Markdown exactly as saved and choose **Check saved list**. |

The map starts when the first visible h2–h4 appears. It rechecks after document changes and before a jump, copy or download. Use the refresh button to force a scan. Typing shortcuts stay inside the panel. The script does not assign IDs to headings or change the address bar on a jump.

## What a check means

- The script reads a heading's own ID, a MediaWiki headline span, or a containing section that owns that first heading. It ignores navigation, sidebars, collapsed content and common edit controls. Hidden sections may need to be expanded.
- A missing ID can still work for a local jump. A duplicate, including a literal percent-encoded target or legacy named anchor elsewhere in the page, blocks export for that target. For example, `é` and `%C3%A9` can compete for the same URL.
- Each stop must keep its exact ID and full chain of heading names. If an ID changes, a unique unused match for the whole chain can be proposed for manual review. A renamed, ambiguous or missing heading needs a fresh choice. A check cannot verify unchanged **body text** or predict a future site revision.
- Only the script's own numbered Markdown format is accepted for rechecking. Other pages, repeat stops, additional prose and unfamiliar query parameters are rejected. Recognized campaign parameters are omitted. A page with a revision query is for in-page jumps only.
- The demo always exports the public sample address, including when you open it from disk. Inspect the file before sharing. Section names and URLs may be sensitive.

## Privacy and limits

No network calls by the script, tracking, saved state, privileged grants or remote libraries. The list is lost on reload or a change of page. The host site still runs its own code and can inspect changes in its page. Clipboard access happens only on **Copy**. If unavailable, the text is selected for manual copying. The sample's install and repository links lead online.

This is for ordinary article pages. Very large, virtualized or site-specific layouts may omit headings. A site's styles, navigation shortcuts or extension policy can affect it. Browser tests exercise the script directly on fixtures, without a live userscript manager.

## Develop

Use Node.js 22 or 24. There is no package installation step. Edit `src/`, then rebuild both release files. The demo embeds the exact generated userscript.

```sh
node build.cjs
node build.cjs --check
node --test test.cjs
node examples/replay.cjs
```

For optional browser checks, install Python Playwright and the matching engine, then run `python browser_test.py`. Set `ENGINE` to `chromium`, `firefox` or `webkit`. Synthetic fixtures cover delayed headings, modifier keys, a changed parent, duplicate targets, an outdated list, manual repair, clipboard fallback, actual downloads and small screens. No live articles are fetched.

[MIT](LICENSE)
