# adipatel.me application map

The portfolio site at adipatel.me: illustrated model of Uptown Charlotte, illustrated Work outcomes, two project case studies with working models (SEL offline sync and the Citadel Ops reconciler), Builds, Experience, Education and Contact. A std-only Rust tool renders and checks the static site; a std-only Rust server delivers it locally and in the Cloud Run image. Browser code is TypeScript compiled by `tsc` to ES modules.

## Uptown Charlotte

The homepage pairs Adi's name and product headline with an original sunset illustration in `web/art/uptown.svg`. The skyline looks west across Uptown. Its rooflines and overlaps follow Brandon Walker's [Skyline of Charlotte 2016](https://commons.wikimedia.org/wiki/File:Skyline_of_Charlotte_2016.jpg) (CC0). From left to right, look for the V at 550 South Tryon, the arch of One Wells Fargo Center, the crown of Bank of America Corporate Center behind One Bank of America Center, and Truist Center. The drawing stylizes that view and adds the mill and Blue Line in the foreground. The photo is a drawing reference only.

The sunset palette in `web/styles/tokens.css` continues through the portfolio, project pages and Hall toolbar. Night view changes the whole homepage for the current visit. Where the View Transition API is available, a circle expands from the sun to reveal the new sky. The Charlotte clock uses `Intl.DateTimeFormat` with `America/New_York`. `web/styles/uptown.css` keeps the skyline and its four landmark buttons in the same coordinates through every crop. Hover, focus or tap to light a tower. Escape inside the guide closes it and returns focus.

`web/ts/swifts.ts` projects 820 chimney swifts over the skyline. The flock follows a rolling path, gathers into a five-point crown and scatters around the pointer. Tap the sky or use Call the swifts to regroup. The optional module uses a single WebGL 2 draw call or the same wing geometry on a 2D canvas. It stops when the sky leaves the viewport or the document is hidden. Without the module, the original illustrated birds remain. With scripting off, the sunset scene and primary links remain available.

`setupScenes` in `web/ts/boot.ts` uses IntersectionObserver to run the illustrations in `web/styles/scenes.css` only while visible. In browsers with scroll timelines, the sun sets behind the towers and the small Blue Line train below the header tracks reading progress. The header pause button stops the flock, the CSS animations and staged model playback. Reduced motion keeps the drawings at rest and skips loading the flock. Both options let the visitor operate the models with immediate results.

`web/art/district.svg` reuses two towers and the rail cars from Uptown for the Work section. `web/art/plates.svg` defines the HexThrone terrain, tile rows and castle and the ThreadPilot phone and agents. The Contact scene in `web/art/train.svg` returns to the mills and Blue Line at sunset.

The featured builds in `FEATURES` are separate from the four tools with dated repository measurements. ThreadPilot is a personal fork. Keep the T3 Code project link and contributor credit together with the description of the changes. Experience includes the interactive record under Skills by role. Fragment navigation opens the matching disclosure.

Only the homepage links to Historical Hall. Both `/hall` and `/hall/` use a standalone toolbar. The AP link returns to the portfolio, and the information button opens edition notes and credits. Keep the Hall link out of all archived pages.

## Build, run and test

| Command | Purpose |
|---|---|
| `cargo run --release` | Build into `dist/`, then serve on `127.0.0.1:8080` (`HOST`, `PORT`). Runs `npm ci` first if `node_modules/.bin/tsc` is missing. |
| `cargo run --release -- build [--out DIR]` / `serve` | Build only / serve an existing `dist/`. |
| `cargo test --release` | Server (ported Go tests plus TCP), HTML, CSS minifier, SHA-256, dates, checkers, and `tests/content.rs` (content, metadata, rendering, confirm list). |
| `cargo run --release -- check` | Build, then confidentiality, static, accessibility lint, budgets, confirm list and the Node unit tests (`web/tests/*.test.ts`). |
| `cargo run --release -- test-web` | Only the Node unit tests: sync and reconciler rules, clipboard action. |
| `cargo run --release -- test-browser` | Build, serve on a free loopback port, run `web/tests/browser/*.test.ts` in headless Chrome. |
| `cargo run --release -- confirm-list --write` | Regenerate `docs/specs/confirm-list.md` from `confirm(...)` marks and assumed skills. |
| `cargo run --release -- assets resume` / `assets images [--out DIR]` | Regenerate `web/public/adi-patel-resume.pdf`, or `og.png` and `apple-touch-icon.png`. |
| `cargo run --release -- confidential-hash "TERM"` | Print the line that adds a term to `checks/confidential-terms.txt`. |
| `bash tests/deploy/bootstrap.test.sh` | Bootstrap script against a fake `gcloud`. |
| `docker build -t adipatel-me:local . && docker run --rm --read-only -p 8080:8080 adipatel-me:local` | Container acceptance. The image build runs `cargo test` and `check`. |

`BUILD_MONTH=YYYY-MM` sets where open-ended timeline bars end (default: the current New York month, clamped to `LAST_TRACK_MONTH` 2026-12).

## Layout

| Path | Responsibility |
|---|---|
| `Cargo.toml`, `Cargo.lock`, `rustfmt.toml` | One package, two binaries, empty `[dependencies]`. |
| `src/main.rs` | Developer CLI (`adipatel-me`): build, serve, check, tests, confirm list, assets. |
| `src/bin/server.rs` | Production server binary (`server`), the container entry point. |
| `src/content.rs` | All copy, facts and links: site, nav, record rows and skills, Work briefs, projects and case-study sections, builds and excerpts, experience, education, contact, model copy for the resting figures. |
| `src/render.rs` | Page templates (`render_page`, hero, record, work, projects, figures, builds, experience, education, contact, case study, 404), Person JSON-LD, vCard, sitemap, robots. |
| `src/hall.rs`, `web/hall/` | [Historical Hall](docs/HISTORICAL_HALL.md) at `/hall/`. A typed manifest and static edition folders keep snapshots reproducible without a database. |
| `src/html.rs` | Escaping, attributes, icons, lamps and the shared button. |
| `src/site.rs` | Build pipeline: fonts, stylesheet bundles and minifier, `tsc`, pages, public files, compression. |
| `src/server.rs`, `src/server/tests.rs` | `std::net` HTTP/1.1 server and its tests. |
| `src/checks.rs`, `src/dom.rs`, `src/sha256.rs` | Release checks, the HTML parser they use, SHA-256. |
| `src/tools.rs` | System-tool calls (see below) and New York date helpers. |
| `web/ts/` | Browser modules: `boot.ts` (navigation, Charlotte clock, scenes, record, copy buttons, model loader), `swifts.ts` (flight and graphics), `kit.ts` (shared helpers and copy), `models/{motion,switch,types}.ts`, `models/sync/*`, `models/reconciler/*` (`copy.ts`, `rules.ts`, `view.ts`). |
| `web/styles/` | Source stylesheets; bundled per `STYLE_BUNDLES` in `src/site.rs`. |
| `web/fonts/` | Host Grotesk and DM Sans (variable), B612 Mono 400, Latin WOFF2, with OFL license files. |
| `web/public/` | Copied as is: resume PDF, `og.png`, `apple-touch-icon.png`, `favicon.svg`, `noscript.css`. |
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
- Browser: each primary page loads `/_assets/js-<hash>/boot.js` as a module; it imports `kit.js` and lazily imports `models/<name>/view.js`.

## Key flows

- **Historical Hall** at `/hall/` uses its own compiled module tree and static catalogue. A single sandboxed frame loads the selected archive. Its public assets support anonymous CORS. Only edition pages allow same-site framing. See [the three-step contract](docs/HISTORICAL_HALL.md) for provenance, edition budgets and checks.

- **Build** (`site::build`): validate builds (`content::validate_builds`) → clear `dist/` → copy `web/fonts/*.woff2` to `_assets/<name>.<sha10>.woff2` → for each bundle in `STYLE_BUNDLES` concatenate `web/styles/*`, point `url("../fonts/…")` at the hashed fonts, `minify_css`, write `_assets/<bundle>.<sha10>.css` → `tools::compile_typescript` (`tsc -p tsconfig.json` into `target/web/js`) → copy the JS tree to `_assets/js-<sha10 of all JS>/` (type-only modules skipped) → `render::render_page` for `/`, `/404.html`, `/projects/sel/`, `/projects/citadel-ops/` → vCard, robots, sitemap → copy `web/public/*` → `.gz` and `.br` siblings for html, css, js, svg, xml, txt, vcf, json.
- **Page head**: `render_page` writes title, description, canonical, Open Graph, Twitter, Person JSON-LD on `/`, `noindex` on the 404, two font preloads, `noscript.css` inside `<noscript>`, then stylesheet bundles in page order: home `figure, home, sections, base`; 404 `sections, base`; case studies `base, figure, case-study`. Keep these orders: they reproduce the cascade the design was tuned with.
- **Record**: `render::record` writes seven rows and 36 skills as static text with `data-caption` JSON from `content::row_caption` / `skill_caption`; open-ended bars end at `BUILD_MONTH`. `boot.ts` `setupRecord` upgrades rows and skills to toggle buttons in two toolbars, with roving focus, highlight/mute and a polite caption.
- **Navigation**: `boot.ts` `setupNavigation` marks the current section on `/`, moves focus to headings for same-page links and initial fragments, and runs the phone menu sheet (focus trap, Escape, label swap).
- **Copy**: `boot.ts` `setupCopyButtons` with `kit.ts` `createCopyAction`: `Copied` for 1,600 ms and an announcement, or the failure line and a text selection.
- **Models**: `boot.ts` `setupModelLoader` observes `.model-panel` (or the figure) with a 600 px margin, imports the view with a 10 s timeout, shows the resting figure and `Try again` on failure; a retry loads `view.js?retry=n`, and the view hands itself back through `window.portfolioModelRetries`. `models/*/rules.ts` are pure reducers; `view.ts` renders steps, motion (`motion.ts`), switches (`switch.ts`), lamps and log lines (`kit.ts`).
- **Citadel Ops** uses the same figure on the homepage and the case study. Rust fills the three racks in `web/art/citadel.svg` with six slots each. Native switches extend over the racks for pointer input and remain keyboard accessible. The beacon follows the controller with the lock and the moving signals follow the active connections. Simulate surge requests 16 sessions, up from 8. The reducer plans placement, waiting and startup. The view plays those steps along the network paths, updates the counts and writes the final log when the last step lands. Reset cancels playback and reduced motion shows the result immediately. Stalling the active controller transfers the lock to the other controller. Waking the old controller demonstrates rejection of an outdated command.
- **Serve** (`server::Site::handle`): security headers always → GET/HEAD only (405 with `Allow`) → `www.adipatel.me` 301 to the apex, `X-Forwarded-Proto: http` 301 to https except `*.run.app` → reject `\`, NUL and `/../` → `index.html` for `/` and slash paths, 301 to add the slash when `<path>/index.html` exists → file inside the canonical root (symlinks out are refused) → Brotli then gzip sibling per `Accept-Encoding` q-values → `404.html` with status 404, else `Not Found`.
- **Check** (`checks::run_all`): confidentiality (repository text, built text and HTML text, `og/og.html`, PDF text, IPv4 other than loopback), static (no inline style or handlers, same-origin scripts and styles, JSON-LD, two font preloads, pronouns, markers, U8 characters and capital words outside excerpts, palette-only colours, radii, no shadows or gradients, 3 WOFF2, approved PNG assets, LinkedIn agreement, vCard URLs, PDF one Letter page and text equal to `resume-web.html`), accessibility lint (ids, references, names, one `h1` and `main`, roles), budgets (P4 initial and lazy JS, P7 home HTML, first-load bytes and the 14-request bound, G12 Builds section, P4 total JS, P5 CSS, P6 WOFF2; the limits are in `checks::budgets`), confirm list, Node unit tests.

## System tools called through `std::process::Command`

| Tool | Called from | Why |
|---|---|---|
| `npm ci --ignore-scripts` | `tools::compile_typescript`, `tools::compile_web_tests` | Install the pinned `typescript` when `node_modules/.bin/tsc` is missing. |
| `node_modules/.bin/tsc` (runs on `node`) | `tools::compile_typescript`, `tools::compile_web_tests`, `hall::build` | Compile `web/ts`, `web/hall` and `web/tests` in strict mode. |
| `node --test` | `tools::run_web_tests`, `tools::run_browser_tests` | Run the unit and browser tests. |
| `gzip -9 -n -c` | `tools::compress`, `tools::gzip_size` | `.gz` siblings; gzip sizes for budgets. std has no deflate. |
| `brotli -q 11 -c` | `tools::compress` (when `tools::has_brotli`) | `.br` siblings. Skipped with a warning when not installed; the image installs it. |
| `pdftotext -raw`, `pdfinfo` | `tools::read_pdf` | Resume PDF text, page count and size for the checks. |
| `google-chrome` (or `CHROME`) | `checks::regenerate_assets`; `web/tests/browser/cdp.ts` | `--print-to-pdf` for the resume and `--screenshot` for the images; DevTools Protocol for browser tests. |

Deployment scripts call `git`, `tar`, `gcloud` and `jq`; Cloud Build calls `docker`.

## Boundaries and contracts

- URLs: `/`, `/projects/sel/`, `/projects/citadel-ops/`, `/404.html`, `/adi-patel.vcf`, `/adi-patel-resume.pdf` (downloads as `Adi-Patel-Resume.pdf`), `/sitemap.xml`, `/robots.txt`, `/og.png`, `/apple-touch-icon.png`, `/favicon.svg`, `/noscript.css`, hashed `/_assets/…`. The `/work/*` case-study paths return the custom 404.
- Cache: `/_assets/` one year immutable; HTML and every 404 `no-cache`; everything else one hour. `Vary: Accept-Encoding` on all responses.
- Headers: CSP `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'`, HSTS one year, `nosniff`, `strict-origin-when-cross-origin`, `Permissions-Policy` denying camera, microphone and geolocation.
- vCard 3.0 with CRLF line ends; Person JSON-LD `sameAs` = GitHub (+ LinkedIn when `LINKEDIN_URL` is set). No phone number anywhere.
- Client ↔ build: build-time values reach the client only through `data-*` attributes (captions, copy values, announcements). Model copy exists twice: `src/content.rs` for the resting HTML and `web/ts/models/*/copy.ts` for the views; `tests/content.rs::model_copy_agrees_with_the_client` keeps them equal.

## Change recipes

- **Edit a fact or sentence**: change `src/content.rs` (and `web/ts/models/*/copy.ts` for model copy). Wrap copy the owner must approve in `confirm(...)`. Run `cargo run --release -- confirm-list --write`, `cargo test --release` and `cargo run --release -- check`.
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
- No inline scripts or styles except the JSON-LD block; the CSP forbids them. Positions use classes (`m-s-N`, `m-e-N`, `pu-N`, `pl-N`).
- `minify_css` only strips comments and spaces; it never rewrites values. Spaces around `+`/`-` in `calc()` are kept.
- The JS directory hash covers every module, so any client change moves all module URLs together and caching stays immutable.
- `og/.og-render.html` is a temporary file written during `assets images`; it is gitignored.
- `checks/confidential-terms.txt` holds hashes so the public repo does not name what it protects. Matching is case-insensitive, with word boundaries for alphanumeric terms.
- Work is shown in its public-safe form (title, problem, outcome). The full Work case studies and their funnel and pipeline models are not part of this repository.
