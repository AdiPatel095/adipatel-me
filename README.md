# adipatel.me

The source of [adipatel.me](https://adipatel.me), Adi Patel’s portfolio. In Phase Space, you can
rotate three chaotic attractors and turn their particles into the site menu. Run a sample through a
matching pipeline, follow a launch through Treno’s planned 14-app suite or see how Citadel Ops fits
60 runtimes in one cell. The project list covers home design and automation, apps, experiments and early concepts.
Swipe between six personal builds to explore the code. The pause control and system motion
preference stop continuous animation.

The site is static. A Rust program that uses only the standard library renders the pages, bundles the
stylesheets, runs the TypeScript compiler, writes compressed copies and checks the result. A second Rust
binary, also standard library only, serves the files. The browser code is plain TypeScript compiled by
`tsc` to ES modules, with no framework and no runtime packages.

## Run it

Requirements: Rust (1.85 or newer), Node.js 24 with npm (for `tsc` only), `gzip`. Optional: `brotli`
for Brotli copies, `pdftotext` and `pdfinfo` (poppler-utils) for the checks, and `google-chrome` for the
browser tests and for regenerating the PDF and images.

```sh
cargo run --release
```

This installs the pinned TypeScript compiler on first use (`npm ci`), builds the site into `dist/` and
serves it on <http://127.0.0.1:8080/>. Set `PORT` or `HOST` to change the address.

## Commands

| Command | What it does |
|---|---|
| `cargo run --release` | Build into `dist/` and serve it locally. |
| `cargo run --release -- build [--out DIR]` | Build only. |
| `cargo run --release -- serve` | Serve an existing `dist/`. |
| `cargo test --release` | Server, content, rendering and checker tests. |
| `cargo run --release -- check` | Build, then run the confidentiality, static, accessibility and budget checks, the confirm-list check and the browser-side unit tests. |
| `cargo run --release -- test-browser` | Build, serve on a free port and run the browser tests in headless Chrome. |
| `cargo run --release -- confirm-list --write` | Regenerate `docs/specs/confirm-list.md`. |
| `cargo run --release -- assets resume` / `assets images` | Regenerate the resume PDF, or the share image and touch icon, with headless Chrome. |
| `bash tests/deploy/bootstrap.test.sh` | Test the deployment bootstrap script against a fake `gcloud`. |
| `node --test tests/deploy/preserve.test.mjs` | Test archive selection, link rewriting, cover capture with Chrome and `cwebp`, and publication to a temporary local Git remote. |

`BUILD_MONTH=YYYY-MM` sets the last month on the open-ended role dials. The default is the current month in New York.

## Historical Hall

The [Hall](docs/HISTORICAL_HALL.md) keeps earlier designs playable at `/hall/`. On a design push to
`main`, GitHub Actions builds the previous tip and commits its frozen pages and assets in one new
edition folder. A repeat of the same design uses its existing entry. Update `web/edition.json` with a
new design’s title, description, credit and colors so it has the right label when it leaves the homepage.
Cloud Run releases are manual. Release the tip of `main` that includes the archive commit.

## Layout

- `src/content.rs`: every fact, sentence and link on the site.
- `src/render.rs`: the page templates. `src/site.rs`: the build. `src/server.rs`: the file server.
- `src/checks.rs`: the release checks. `checks/confidential-terms.txt`: the hashed term list they use.
- `web/ts/`: browser code. `web/styles/`: stylesheets. `web/fonts/`: self-hosted fonts with their licenses.
- `web/public/`: files served as they are (resume PDF, share image, icons).
- `deploy/`, `Dockerfile`, `cloudbuild.yaml`: the Cloud Run container and release scripts.

[APPLICATION_MAP.md](APPLICATION_MAP.md) describes the flows, contracts and invariants in more detail.

## License

The code is under the [MIT License](LICENSE). The fonts in `web/fonts/` are under the SIL Open Font
License 1.1; their license files sit next to them. The site's text, resume and images describe a real
person and are included so the site builds; please do not reuse them as your own.
