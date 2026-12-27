# adipatel.me application map

The portfolio at adipatel.me features Adi Patel’s work, personal builds, experience and two case studies with interactive models. The static generator and production server use the Rust standard library. TypeScript compiles to ES modules.

## Phase Space

The homepage opens with Adi's full-stack role, product focus, AI-assisted workflow and resume. View highlights leads to `#work`, where `content::highlights` supplies four outcomes and their stacks. The overview links to both case studies, matching and agent examples, the previous backend role, More projects, Experience and Skills by role. At `#more-projects`, four native disclosures group `content::MORE_PROJECTS` by topic. Every entry names its current development stage. The home projects open by default. These links and the overview are ordinary HTML. In-page jumps from the overview add history entries so Back returns to it. Switching examples in a deck replaces the current entry.

The homepage layout reserves space for the illustration alongside the introduction or below it on smaller screens. Both renderers use the same center and extents measured on resize. The canvas can still cover the entire menu. The links reserve their final positions while the animation loads.

The home canvas in `web/ts/field.ts` projects numerical solutions of the Lorenz, Aizawa and Thomas systems. Move the pointer to displace particles, drag to rotate, or swipe to another system. Explore and Menu move the same points into five shapes aligned with ordinary section links. On detail pages the field loads when Menu opens. The homepage retains `web/public/phase.webp` and the section links if the field cannot load.

The field prepares all three trajectories in small batches while WebGL compiles. `field-gl.ts` uploads the paths and particle attributes once. Each frame sends camera, pointer, transition and menu coordinates to the GPU. The field reuses canvas and link bounds until a resize, scroll or menu change. The labels fade as one group. The canvas stays on a composited layer when the menu opens. Reserving space for classic scrollbars keeps the drawing buffer the same size when scrolling is locked. Instanced strips draw the orbit traces. Two fullscreen passes use a shared triangle with vertex attribute zero enabled to color the accumulated light and add the glow. The backing buffer is capped at 840,000 pixels on phones and 1,640,000 elsewhere, subject to rounding. Repeated late frames reduce the pixel and particle counts together. Text and controls stay at native resolution. `field-2d.ts` uses a smaller buffer and a packed palette if WebGL is unavailable or its context is lost.

For a private phone test, run `node tests/perf/preview.mjs <private-site-directory>` after copying a build to that directory. Open `/frame-test/` there and leave the page visible and untouched for about 26 seconds. The test uses the site's pause control to record six seconds of browser timing with a static hero. After resuming and warming up for 1.2 seconds, it records the original 18 seconds of pointer movement, system changes and menu interactions. The first 500 ms after each Explore open or close have their own rows. Each interval belongs to the action at its start.

The 1% low is 1,000 divided by the mean duration in milliseconds of the slowest 1% of animation callback intervals, rounding the sample count up. The paused and active results are independent. Browser clock precision and display refresh limit these readings. For instance, a browser reporting a repeating sequence of 17, 16 and 17 ms intervals can deliver 60 callbacks per second and show a 58.82 fps low. Counts over 20 ms and at or above 25 ms help identify delays. A callback timestamp alone cannot establish whether the display missed a refresh. The standard test keeps results on the device and has a copy button. The normal build omits the test and its optional reporting service.

For a shareable test, keep `stats.mjs` next to `report.mjs` and run `node tests/perf/report.mjs <private-config>` on the preview host. Forward only the private HTTPS path `/frame-test/report/` to the loopback port, stripping the prefix. The private JSON configuration contains the absolute local CLI path `cli`, the destination `thread`, the HTTPS preview `origin`, the loopback `port` and a random `key` of 24 bytes written in hex. Keep the configuration outside the repository and served directories. Only the private test link with the key in the `#send=` fragment enables **Send to chat**. A tap submits the two sets of frame counts, elapsed milliseconds, slowest 1% durations, maximum intervals and delay counts, plus per-phase maxima and counts, a WebGL or 2D flag and a retry ID. The server calculates the frame rates and sends a fixed message to the configured conversation. No device identifiers, raw timeline or arbitrary message text enter the conversation. Test this locally with `node --test tests/perf/report.test.mjs`.

`setupDecks` in `web/ts/boot.ts` connects fragment links to the selected work story, build, role or school. Without JavaScript every item is available in order. In Work the sample inputs are illustrative. The outcomes come from the portfolio copy. The six voxel assemblies share a drag surface. The experience branches connect to job descriptions. In Skills by role, the arcs show tenure and the highlighted connections come from the role and skill data. The study switch changes the waveform. Drag across the six stages to follow the site build. Activating the contact graphic copies the email address. The 404 graphic links home.

`setupArtwork` loads `web/ts/graphics.ts` when a drawing reaches the viewport. The drawings release their canvas buffers offscreen and stop rendering behind the open menu. Closing it resumes each visible illustration from the same point. `web/ts/interaction.ts` handles pointer and keyboard input, sample playback and case studies. The pause control and reduced motion preference stop continuous movement. Charlotte time updates on minute boundaries.

Each project cover links to a case study. An adjacent disclosure opens the same model on the homepage. Both case study openers support playback, dragging and a native range input. Treno traces a proposed launch workflow across six apps. `content::TRENO_LAUNCH` supplies the steps, which are selectable with the app buttons or the range input and available as a list without JavaScript. The `#suite` directory lists all 14 apps from `content::TRENO_SUITE`. The diagram below it moves between four chapters, including `#progress` for the implemented features. Citadel Ops regroups 60 runtimes as capacity grows from 5 to 60 per cell. In the second diagram visitors can interrupt an individual runtime and see it restored. With motion off, a second press restores it.

Only the homepage links to Historical Hall. Both `/hall` and `/hall/` use its original standalone toolbar. The AP link returns to the portfolio, and the information button opens edition notes and credits. Keep the Hall link out of archived pages.

## Build, run and test

| Command | Purpose |
|---|---|
| `cargo run --release` | Build into `dist/`, then serve on `127.0.0.1:8080` (`HOST`, `PORT`). Runs `npm ci` first if `node_modules/.bin/tsc` is missing. |
| `cargo run --release -- build [--out DIR]` / `serve` | Build only / serve an existing `dist/`. |
| `cargo test --release` | Server (ported Go tests plus TCP), HTML, CSS minifier, SHA-256, dates, checkers, and `tests/content.rs` (content, metadata, rendering, confirm list). |
| `cargo run --release -- check` | Build, then confidentiality, static, accessibility lint, budgets, confirm list and the Node unit tests (`web/tests/*.test.ts`). |
| `cargo run --release -- test-web` | Test the approval and reconciler rules and the clipboard action in Node. |
| `cargo run --release -- test-browser` | Build, serve on a free loopback port, run `web/tests/browser/*.test.ts` in headless Chrome. |
| `SITE_DISABLE_GPU=1 cargo run --release -- test-browser` | Run the browser tests with WebGL disabled to exercise the fallback. |
| `cargo run --release -- confirm-list --write` | Regenerate `docs/specs/confirm-list.md` from `confirm(...)` marks and assumed skills. |
| `cargo run --release -- assets resume` / `assets images [--out DIR]` | Regenerate `web/public/adi-patel-resume.pdf`, or `og.png` and `apple-touch-icon.png`. |
| `cargo run --release -- confidential-hash "TERM"` | Print the line that adds a term to `checks/confidential-terms.txt`. |
| `node --test tests/deploy/preserve.test.mjs` | Archive selection, resource paths, retries and publication to a temporary local Git remote. |
| `bash tests/deploy/bootstrap.test.sh` | Bootstrap script against a fake `gcloud`. |
| `docker build -t adipatel-me:local . && docker run --rm --read-only -p 8080:8080 adipatel-me:local` | Container acceptance. The image build runs `cargo test` and `check`. |

`BUILD_MONTH=YYYY-MM` sets the last month on open-ended role dials (default: the current New York month, clamped to `LAST_TRACK_MONTH` 2026-12).

## Layout

| Path | Responsibility |
|---|---|
| `Cargo.toml`, `Cargo.lock`, `rustfmt.toml` | One package, two binaries, empty `[dependencies]`. |
| `src/main.rs` | Developer CLI (`adipatel-me`): build, serve, check, tests, confirm list, assets. |
| `src/bin/server.rs` | Production server binary (`server`), the container entry point. |
| `src/content.rs` | Portfolio copy, facts and links: site, nav, record rows and skills, Work briefs, projects and case-study sections, builds and excerpts, experience, education, contact, model copy for the resting figures. |
| `src/render.rs` | Page templates (`render_page`, hero, record, work, projects, figures, builds, experience, education, contact, case study, 404), Person JSON-LD, vCard, sitemap, robots. |
| `src/hall.rs`, `web/hall/` | [Historical Hall](docs/HISTORICAL_HALL.md) at `/hall/`. Combines the curated manifest and frozen editions at build time. |
| `.github/workflows/historical-hall.yml`, `deploy/preserve.mjs`, `deploy/publish-archive.sh` | On design changes pushed to main, build the old revision and commit its snapshot. `web/edition.json` supplies the label for the outgoing design. |
| `src/html.rs` | Escaping, attributes, icons, lamps and the shared button. |
| `src/site.rs` | Build pipeline: fonts, stylesheet bundles and minifier, `tsc`, pages, public files, compression. |
| `src/server.rs`, `src/server/tests.rs` | `std::net` HTTP/1.1 server and its tests. |
| `src/checks.rs`, `src/dom.rs`, `src/sha256.rs` | Release checks, the HTML parser they use, SHA-256. |
| `src/tools.rs` | System-tool calls (see below) and New York date helpers. |
| `web/ts/` | Browser modules include `boot.ts` (navigation, Charlotte clock, scenes, record, copy buttons, model loader), `field.ts` (hero), `graphics.ts` (illustrations), `interaction.ts` (inputs and case playback), `kit.ts` (shared helpers and copy), `models/{switch,types}.ts`, `models/approval/{rules,view}.ts`, `models/reconciler/*` (`copy.ts`, `rules.ts`, `view.ts`). |
| `web/styles/` | Source stylesheets; bundled per `STYLE_BUNDLES` in `src/site.rs`. |
| `web/fonts/` | Geist and Figtree (variable), IBM Plex Mono, Latin WOFF2, with OFL license files. |
| `web/public/` | Static files include the resume PDF, `phase.webp`, `og.png`, `apple-touch-icon.png`, `favicon.svg`, `noscript.css`. |
| `web/excerpts/` | The four Builds code excerpts (`include_str!` in `content.rs`). |
| `web/tests/` | Node unit tests, the `expect` shim, Node type stubs, `browser/` CDP harness and browser tests. |
| `resume/resume-web.html` | Source of the resume PDF (LinkedIn link between `<!-- LINKEDIN -->` markers). |
| `og/og.html` | Source of the share image (`{{NAME}}`, `{{ROLE}}` filled in at render). |
| `checks/confidential-terms.txt` | SHA-256 hashes of confidential terms (the plain terms are not published). |
| `docs/specs/confirm-list.md` | Generated review list of `confirm()` copy, assumed skills, excerpts, statuses and start dates. |
| `Dockerfile`, `.dockerignore`, `cloudbuild.yaml`, `deploy/` | Container, Cloud Build pipeline and release scripts ([deploy/README.md](deploy/README.md)). |
| `package.json`, `package-lock.json`, `tsconfig.json`, `web/tests/tsconfig.json` | Pinned `typescript` 6.0.3 (the only dev dependency) and strict compiler settings. |

## Entry points

- `adipatel-me` (`src/main.rs`): default action builds and serves; subcommands above.
- `server` (`src/bin/server.rs` → `server::run_from_env`): `PORT` (8080), `SITE_DIR` (`/srv/site`), `HOST` (empty = every interface). Logs `Listening on port N`, then `METHOD "path" status` per request.
- Browser: each primary page loads `/_assets/js-<hash>/boot.js` as a module; it imports `kit.js` and lazily imports `field.js`, `graphics.js` and `models/<name>/view.js` where needed.

## Key flows

- **Historical Hall** at `/hall/` uses its own compiled module tree and static catalogue. A single sandboxed frame loads the selected archive. Its public assets support anonymous CORS. Only edition pages allow same-site framing. See [the preservation guide](docs/HISTORICAL_HALL.md) for provenance, edition budgets and checks.

- **Build** (`site::build`): validate builds (`content::validate_builds`) → clear `dist/` → copy `web/fonts/*.woff2` to `_assets/<name>.<sha10>.woff2` → for each bundle in `STYLE_BUNDLES` concatenate `web/styles/*`, point `url("../fonts/…")` at the hashed fonts, `minify_css`, write `_assets/<bundle>.<sha10>.css` → `tools::compile_typescript` (`tsc -p tsconfig.json` into `target/web/js`) → copy the JS tree to `_assets/js-<sha10 of all JS>/` (type-only modules skipped) → `render::render_page` for `/`, `/404.html`, `/projects/treno/`, `/projects/citadel-ops/` → vCard, robots, sitemap → copy `web/public/*` → build the Hall catalogue, modules and snapshots → `.gz` and `.br` siblings for html, css, js, svg, xml, txt, vcf, json.
- **Page head**: `render_page` writes title, description, canonical, Open Graph, Twitter, Person JSON-LD on `/`, `noindex` on the 404, two font preloads, `noscript.css` inside `<noscript>`, then stylesheet bundles in page order: home `base, figure, sections, home`, 404 `base, sections`, case studies `base, figure, case-study`. Keep these orders: they reproduce the cascade the design was tuned with.
- **Record**: `render::record` writes seven rows and 37 skills as static text with `data-caption` JSON from `content::row_caption` / `skill_caption`; the arcs on the role dials show the months from the start through the end of the role, using `BUILD_MONTH` for current roles. `boot.ts` `setupRecord` upgrades rows and skills to toggle buttons in two toolbars, with roving focus, highlight/mute and a polite caption.
- **Navigation**: `boot.ts` `setupNavigation` marks the current section on `/`, moves focus to headings for same-page links and initial fragments, and runs the particle menu. Opening it moves the existing navigation into a native modal dialog, which blocks background interaction without updating every section. Closing it puts the navigation back in the header and restores focus. Browsers without modal dialogs use the previous focus trap and explicit background `inert` attributes.
- **Copy**: `boot.ts` `setupCopyButtons` with `kit.ts` `createCopyAction`: `Copied` for 1,600 ms and an announcement, or the failure line and a text selection.
- **Models**: `boot.ts` `setupModelLoader` observes `.model-panel` (or the figure) with a 600 px margin, imports the view with a 10 s timeout, shows the resting figure and `Try again` on failure; a retry loads `view.js?retry=n`, and the view hands itself back through `window.portfolioModelRetries`. `models/*/rules.ts` are pure reducers; `view.ts` renders steps, animations, switches (`switch.ts`), lamps and log lines (`kit.ts`).
- **Treno** uses the same approval reducer for the interactive boards on the homepage and case study. A proposal records a destination and the current task version. A teammate edit advances the version, so approval blocks the stale move. Approving a fresh proposal moves the task. Rejection discards the pending proposal. This example runs entirely in the browser.
- **Citadel Ops** shows three cell gauges in `web/art/citadel.svg`. Each of the six segments represents 10 runtimes, for a capacity of 60 runtimes per cell. Keyboard-accessible switches control heat. The active controller and paths show who holds the lock and where signals go. Simulate surge raises demand from 80 to 160 runtimes to start the third cell. The reducer plans placement, waiting and startup. The view plays those steps along the network paths, updates the counts and writes the final log when the last step lands. Reset cancels playback and reduced motion shows the result immediately. Stalling the active controller transfers the lock to the other controller. Waking the old controller demonstrates rejection of an outdated command.
- **Serve** (`server::Site::handle`): security headers always → GET/HEAD only (405 with `Allow`) → `www.adipatel.me` 301 to the apex, `X-Forwarded-Proto: http` 301 to https except `*.run.app` → reject `\`, NUL and `/../` → `index.html` for `/` and slash paths, 301 to add the slash when `<path>/index.html` exists → file inside the canonical root (symlinks out are refused) → Brotli then gzip sibling per `Accept-Encoding` q-values → `404.html` with status 404, else `Not Found`.
- **Check** (`checks::run_all`): confidentiality (repository text, built text and HTML text, `og/og.html`, PDF text, IPv4 other than loopback), static (no inline style or handlers, same-origin scripts and styles, JSON-LD, two font preloads, pronouns, markers, U8 characters and capital words outside excerpts, palette-only colours, radii, no shadows or gradients, 3 WOFF2, approved PNG assets and the WebP poster, LinkedIn agreement, vCard URLs, PDF one Letter page and text equal to `resume-web.html`), accessibility lint (ids, references, names, one `h1` and `main`, roles), budgets (P4 initial and lazy JS, P7 home HTML, first-load bytes and the 14-request bound, G12 Builds section, P4 total JS, P5 CSS, P6 WOFF2; the limits are in `checks::budgets`), confirm list, Node unit tests.

## System tools called through `std::process::Command`

| Tool | Called from | Why |
|---|---|---|
| `npm ci --ignore-scripts` | `tools::compile_typescript`, `tools::compile_web_tests` | Install the pinned `typescript` when `node_modules/.bin/tsc` is missing. |
| `node_modules/.bin/tsc` (runs on `node`) | `tools::compile_typescript`, `tools::compile_web_tests`, `hall::build` | Compile `web/ts`, `web/hall` and `web/tests` in strict mode. |
| `node --test` | `tools::run_web_tests`, `tools::run_browser_tests` | Run the unit and browser tests. |
| `gzip -9 -n -c` | `tools::compress`, `tools::gzip_size` | `.gz` siblings; gzip sizes for budgets. std has no deflate. |
| `brotli -q 11 -c` | `tools::compress` (when `tools::has_brotli`) | `.br` siblings. Skipped with a warning when not installed; the image installs it. |
| `pdftotext -raw`, `pdfinfo` | `tools::read_pdf` | Resume PDF text, page count and size for the checks. |
| `google-chrome` (or `CHROME`) | `checks::regenerate_assets`, `web/tests/browser/cdp.ts` | Prints the résumé and captures the site images. Browser tests and Hall covers use the DevTools Protocol. |
| `cwebp` | `deploy/preserve.mjs` | Resizes the rendered viewport to a 320 × 192 WebP cover. |

Deployment scripts call `git`, `tar`, `gcloud` and `jq`; Cloud Build calls `docker`.

## Boundaries and contracts

- URLs: `/`, `/projects/treno/`, `/projects/citadel-ops/`, `/404.html`, `/adi-patel.vcf`, `/adi-patel-resume.pdf` (downloads as `Adi-Patel-Resume.pdf`), `/sitemap.xml`, `/robots.txt`, `/og.png`, `/apple-touch-icon.png`, `/favicon.svg`, `/noscript.css`, hashed `/_assets/…`. The `/work/*` case-study paths return the custom 404.
- Cache: `/_assets/` one year immutable; HTML and every 404 `no-cache`; everything else one hour. `Vary: Accept-Encoding` on all responses.
- Headers: CSP `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'`, HSTS one year, `nosniff`, `strict-origin-when-cross-origin`, `Permissions-Policy` denying camera, microphone and geolocation.
- vCard 3.0 with CRLF line ends; Person JSON-LD `sameAs` = GitHub (+ LinkedIn when `LINKEDIN_URL` is set). No phone number anywhere.
- Client ↔ build: build-time values reach the client only through `data-*` attributes (captions, copy values, announcements). The approval model reads the statements rendered by Rust. The reconciler shares its resting labels between `src/content.rs` and `web/ts/models/reconciler/copy.ts`. The test `tests/content.rs::model_copy_agrees_with_the_client` keeps them equal.

## Change recipes

- **Edit a fact or sentence**: change `src/content.rs` (and `web/ts/models/reconciler/copy.ts` for shared reconciler copy). Wrap copy the owner must approve in `confirm(...)`. Run `cargo run --release -- confirm-list --write`, `cargo test --release` and `cargo run --release -- check`.
- **LinkedIn**: set or empty `LINKEDIN_URL` in `src/content.rs`, run `cargo run --release -- assets resume`, then `check`. Empty removes it from the hero, Contact, vCard, JSON-LD and PDF.
- **Resume**: edit `resume/resume-web.html`, keep the LinkedIn markers, run `cargo run --release -- assets resume`, commit `web/public/adi-patel-resume.pdf`.
- **Share image or icon**: edit `og/og.html` or `web/public/favicon.svg`, run `cargo run --release -- assets images`, commit the PNGs.
- **Publish a build's source**: set `source_url` in `BUILDS` (or `SITE_SOURCE_URL`) to `https://github.com/AdiPatel095/<repo>`; `show_excerpt: false` hides an excerpt.
- **Add a stylesheet**: put it in `web/styles/`, add it to the right bundle in `STYLE_BUNDLES`; colours only through the palette tokens in `tokens.css`.
- **Add a browser module**: add it under `web/ts/`, import it with its `.js` name. Keep the boot graph to `boot.js` + `kit.js` (request budget); lazy code goes behind a dynamic `import()`.
- **Add a confidential term**: `cargo run --release -- confidential-hash "term"` and append the line to `checks/confidential-terms.txt`; or keep a private list outside the repo and point `CONFIDENTIAL_TERMS_FILE` at it.
- **Deploy**: see [deploy/README.md](deploy/README.md) (`bootstrap.sh`, `release.sh`, `map-domain.sh`, all with `--dry-run`).

## Invariants and gotchas

- `[dependencies]` stays empty. `typescript` is the only npm package, and only at build time.
- Keep attribute order and escaping in `html.rs` when changing templates (text escapes `& < > " '`, attributes `&` and `"`, empty attributes are bare).
- No inline scripts or styles except the JSON-LD block; the CSP forbids them. SVG path lengths, dash arrays and offsets express role dates in months.
- `minify_css` only strips comments and spaces; it never rewrites values. Spaces around `+`/`-` in `calc()` are kept.
- The JS directory hash covers every module, so any client change moves all module URLs together and caching stays immutable.
- `og/.og-render.html` is a temporary file written during `assets images`; it is gitignored.
- `checks/confidential-terms.txt` holds hashes so the public repo does not name what it protects. Matching is case-insensitive, with word boundaries for alphanumeric terms.
- Work is shown in its public-safe form (title, problem, outcome). The full Work case studies and their funnel and pipeline models are not part of this repository.
