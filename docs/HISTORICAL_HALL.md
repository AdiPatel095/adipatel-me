# Historical Hall

Only the live homepage links to `<a href="/hall">Historical Hall</a>`. Both `/hall` and `/hall/` serve the catalogue directly. A permanent edition link looks like `/hall/#stackup`. The shared AP. link returns to `/`. The Hall uses the primary navigation renderer, base stylesheet and menu behavior. The catalogue owns edition fragments. Its header keeps the same brand and section links without a button back to itself.

**Archive navigation.** Remove the Historical Hall button from every saved page, including case studies and mobile menus. The rule applies to standalone snapshots and iframe previews alike. Keep navigation inside the edition relative to its own folder. Check both preview widths and the standalone page.

## Add an edition in three steps

1. **Drop in one folder.** Create `web/hall/editions/<id>/index.html`. Use a permanent lowercase ASCII slug with digits and single hyphens. Put local CSS, strict TypeScript, licensed assets and nested pages beside it. Use relative URLs or paths under `/hall/editions/<id>/`. A module named `main.ts` loads as `<script type="module" src="./main.js"></script>`. Give each page a title, language, main landmark and one h1. A 320 × 192 `cover.webp` is optional. The palette supplies the fallback.
2. **Add one record** to `EDITIONS` in [web/hall/editions.rs](../web/hall/editions.rs). Put the newest group first. Adjacent matching dates share a heading. The first record opens by default. Use four six-digit hex colors, a verified model credit or `Unrecorded`, and a short note about what visitors can do. For example, this is the existing Stackup record.

   ```rust
   Edition {
       id: "stackup",
       title: "Stackup",
       date: "December 2026",
       model: "Unrecorded",
       thesis: "Six layers of a circuit board hold the sections of the site. Turn the stack or pull it apart to see how the layers fit.",
       palette: ["#103f50", "#17546a", "#d8b25c", "#dedad3"],
   },
   ```

3. **Verify and commit the pair.** Run `cargo run --release` and open `/hall/#<id>`. Try both viewport widths, links, keyboard navigation, a working control and the outer AP. return link. Run `cargo run --release -- check` and `cargo run --release -- test-browser` before committing. The build rejects missing entry pages, unregistered folders, duplicate or unsafe IDs, empty fields and invalid colors.

## How the collection works

Rust turns the manifest into escaped HTML links and metadata. The entry path is always derived from the ID. Without scripting, the links open the standalone pages. With scripting, one sandboxed iframe runs at a time. Selecting a different edition disposes the previous frame. Reselecting one restarts it. Use the arrow keys outside the preview, the previous and next buttons, or the collection drawer on small screens. Browser Back and Forward restore edition links. Changing preview width retains the live document.

The preview has an opaque origin. Keep scripts, styles and fonts local. Avoid storage, parent access, inline handlers, external libraries and reliance on clipboard permissions. Only archive HTML under `/hall/editions/` permits same-site framing and receives `X-Robots-Tag: noindex`. Non-HTML Hall assets allow anonymous cross-origin reads so ES modules and fonts work in the sandbox. External profile links open in a separate tab. The frame permits downloads and user-activated popups. The main site retains its original framing policy.

The pinned compiler reads [web/hall/tsconfig.json](../web/hall/tsconfig.json). Use .js import paths. Everything in this directory except Rust source, TypeScript source and the compiler config ships to visitors. The release checks scan each snapshot for confidential terms, unsafe markup and accessibility errors. The main site keeps its original design rules and byte limits. After gzip, initial JavaScript must fit within 25 KB per archived page and 15 KB for the Hall itself.

## Provenance

The archive holds fourteen home pages and their twenty-eight project case studies. Lab experiments are preserved as design studies. The dates do not claim public deployments.

| Group | Editions | Evidence |
|---|---|---|
| November 2026 | The board | The single commit in the Rust repository's original main history, `5afdcf8e6acd94622cb9a1636f05ed6483d6147f`. Built with `BUILD_MONTH=2026-11`. The Opus 5.5 credit refers to the co-authored Rust port. |
| November 2026 | Maquette, Running text, Streamlines, Hands-on, House lights | The original project's design briefs dated November 22 and its design-lab handoff identify the Fable designers and model. Preserved from the Rust lab's public-safe November page snapshots, styles and TypeScript. |
| December 2026 | Trade & Tryon | Opus 5.6, `d0450a282b4e496568333f19ec98f29778f795c9`. The export includes the city model, compiled ES modules and licenses. Keep the “Map data from OpenStreetMap” footer link on all three pages. |
| December 2026 | Golden Angle | Opus 5.6, `4467d8e0947263893f2fb00b678e47547e7db145`. The export includes the TypeScript flower renderer and fallback images. |
| December 2026 | Rooftop | Astra 6.3, `1ddf6d04f5b02765cda6e34dddf954c535ca278d` with `BUILD_MONTH=2026-12`. The snapshot includes both project pages, local fonts, the sunset and moonlight scenes and the original TypeScript. |
| December 2026 | Stackup, Reactive essay, Lifelines, Paper trail, Rough cut | The local `feat/design-lab-v2` working tree based on `5afdcf8`, including the December 2 design notes and rendered build. The notes do not identify the generating model. |

Both Opus 5.6 editions were exported with `BUILD_MONTH=2026-12 cargo run --release -- edition --out <dir>`. Golden Angle writes a subdirectory and Trade & Tryon writes directly into the output directory. Remove all links back to the Hall and open external links in separate tabs after export.

The main checkout had uncommitted lab work. The Hall incorporates its files directly and requires no other checkout at build time. The five December editions use their authored flat mode, retaining CSS depth, paper handling, editable text, sequence diagrams, timeline controls and working project models. The optional Three.js scenes and models are omitted to keep the archive dependency-free. The old switcher was removed and navigation was rebased to each edition. The resume, contact card and site icons use the current public files.

The legacy lab scripts share frozen code in `web/hall/legacy/`. Fonts and their licenses live in `web/hall/fonts/`. Covers are scaled Chrome captures of the actual home pages at 1280 × 768 with reduced motion. New editions can keep all their assets inside their own directory.
