# CSS Explorer

Open [site/index.html](site/index.html) in a browser. No server, install or build is required.

Choose a context and type CSS. The syntax pane shows the tokens or component values produced by CSSTools. The browser pane and preview use the current browser's CSS implementation. Switch between browsers with **Copy link** to compare a case. The URL fragment includes the input, context and property name. A file link works only at the same local path.

## Experiments

- **Color & shorthand** highlights an escaped property name and repeated margin values. Hover the serialized margin to find the original declaration. Choose **Resolved** to see the longhands.
- Compare **Ignored value** and **Missing variable**. Both start with red. Only the missing variable causes the sample to inherit teal.
- Try **Error recovery** in different engines. Compare each declaration in isolation with the complete style attribute.
- **Use as input** reparses the browser's serialization. Copy the original first if you need to preserve it.

## Compare two inputs

Click **Pin results**, then edit the source, switch contexts or load another example. The comparison shows both inputs and serializations, the first difference in the ordered token types and raw spellings (including whitespace and comments), and changed values among the properties enumerated by getComputedStyle() on the sample. An unlisted property was absent from that snapshot. Matching results do not establish semantic equivalence. Timing, viewport and context can change resolved values. **Unpin** discards the snapshot, which stays in memory and is excluded from copied links.

## Interpretation

- The source is the textarea value, with line breaks normalized to LF. Offsets are UTF-16 code units. Components show up to 160 source units. Tables display up to 1,500 rows. Use short test cases.
- The independent [CSS Syntax](https://www.w3.org/TR/css-syntax-3/) view includes comments. The browser does not expose its tokenizer or a complete record of rejected declarations.
- In style attributes, declaration probes split on top-level semicolons and set each piece as a separate attribute. Hover matching uses the intersection of CSSOM property names, so it includes overridden candidates. CSSOM does not record which source ranges produced each value.
- Stylesheets use a style element. Single rules use insertRule(). Selector mode tests the sample with matches() and serializes the selector through a style rule. Property value mode uses setProperty(), CSS.supports() and, when available, the Typed OM value class.
- Resolved values come from getComputedStyle() on div#sample.card in a sandboxed frame. Stylesheet declarations show the last value in source order for each name, including unmatched rules. This column does not evaluate the cascade. Results update after edits and resizing. Animated values are snapshots.
- The frame accepts CSS as text only. Its own Content Security Policy blocks external resources. The sample inherits teal and an 18px system font from the body. Relative units depend on the preview viewport.

## Development

[site/inspect.js](site/inspect.js) separates syntax inspection from native CSSOM operations. The latter accept a document with a style element named by the ID rules and an element with the ID sample. The UI lives in [site/app.js](site/app.js).

## Layout

- `site/` holds the published files. `sf.jsonc` tells Spacefast to publish only this folder, with no build or install step.
- `tests/` holds the syntax tests and the browser suite.
- `tools/vendor/` builds the committed CSSTools bundle. It is not part of the deploy.

## Tests

Run `node --test` from the repository root with Node.js 22 or later. It runs the syntax tests, which use only built-in modules. GitHub Actions runs them on every push to `main` and every pull request.

The browser suite drives Chromium, Firefox and WebKit through Playwright:

```sh
cd tests
npm ci
npx playwright install
cd ..
node --test tests/browser.cjs
```

## Vendored parser

The committed [bundle](site/vendor/syntax.js) includes @csstools/css-tokenizer 3.0.4 and @csstools/css-parser-algorithms 3.0.5 under the [MIT license](site/vendor/LICENSE.md). To rebuild it:

```sh
cd tools/vendor && npm ci && npm run build
```

Review the diff of `site/vendor/` before committing. To change versions, update `tools/vendor/package.json` and the versions named here.
