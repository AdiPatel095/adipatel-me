//! Developer entry point.
//!
//! `cargo run --release` builds the site into `dist/` and serves it on 127.0.0.1:8080
//! (`HOST` and `PORT` override). Subcommands:
//!
//! - `build [--out DIR]`: build only.
//! - `serve`: serve an existing `dist/`.
//! - `check`: build, then run the confidentiality, static, accessibility and budget checks,
//!   the confirm-list check and the browser-side unit tests.
//! - `confirm-list [--write]`: compare (or rewrite) `docs/specs/confirm-list.md`.
//! - `assets <resume|images> [--out DIR]`: regenerate the resume PDF or the share and touch
//!   icon PNGs with headless Chrome. The committed files are the source of truth.
//! - `confidential-hash TERM`: print the hashed line to add a term to the confidentiality check.
//! - `test-web`: compile and run the browser-side unit tests with Node's test runner.
//! - `test-browser`: build, serve on a free loopback port and run the browser tests in
//!   headless Chrome (`google-chrome`, or `CHROME`).

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use adipatel_me::{checks, server, site, tools};

fn usage() -> ExitCode {
    eprintln!(
        "Usage: adipatel-me [build [--out DIR] | serve | check | confirm-list [--write] | assets <resume|images> [--out DIR] | confidential-hash TERM | test-web | test-browser]"
    );
    ExitCode::from(2)
}

fn option(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|arg| arg == name).and_then(|index| args.get(index + 1).cloned())
}

fn build(root: &Path, out: PathBuf) -> Result<PathBuf, String> {
    let month = site::build_month()?;
    let count =
        site::build(&site::BuildOptions { root: root.to_path_buf(), out: out.clone(), build_month: month.clone() })?;
    println!("Built {count} files, plus their compressed siblings, into {} (BUILD_MONTH {month}).", out.display());
    Ok(out)
}

fn serve_dev(dist: PathBuf) -> Result<(), String> {
    let port = std::env::var("PORT").ok().filter(|p| !p.is_empty()).unwrap_or_else(|| "8080".into());
    let host = std::env::var("HOST").ok().filter(|h| !h.is_empty()).unwrap_or_else(|| "127.0.0.1".into());
    let site = server::Site::open(&dist).map_err(|error| format!("{}: {error}", dist.display()))?;
    let address = if host.contains(':') { format!("[{host}]:{port}") } else { format!("{host}:{port}") };
    let listener = server::bind(&address).map_err(|error| format!("{address}: {error}"))?;
    println!("Serving {} on http://{address}/", dist.display());
    server::serve(listener, site).map_err(|error| error.to_string())
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let root = site::project_root();
    let dist = root.join("dist");
    let result = match args.first().map(String::as_str) {
        None => build(&root, dist).and_then(serve_dev),
        Some("build") => build(&root, option(&args, "--out").map(PathBuf::from).unwrap_or(dist)).map(|_| ()),
        Some("serve") => serve_dev(dist),
        Some("check") => build(&root, dist).and_then(|dist| checks::run_all(&root, &dist)),
        Some("confirm-list") => checks::confirm_list(&root, args.iter().any(|arg| arg == "--write")),
        Some("assets") => match args.get(1).map(String::as_str) {
            Some(kind @ ("resume" | "images")) => {
                let out = option(&args, "--out").map(PathBuf::from).unwrap_or_else(|| root.join("web/public"));
                checks::regenerate_assets(&root, kind, &out)
            }
            _ => return usage(),
        },
        Some("confidential-hash") => match args.get(1) {
            Some(term) => {
                println!("{}", checks::term_line(term));
                Ok(())
            }
            None => return usage(),
        },
        Some("test-web") => tools::run_web_tests(&root).map(|output| print!("{output}")),
        Some("test-browser") => build(&root, dist).and_then(|dist| {
            let site = server::Site::open(&dist).map_err(|error| error.to_string())?;
            let listener = server::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
            let base = format!("http://{}", listener.local_addr().map_err(|error| error.to_string())?);
            std::thread::spawn(move || server::serve(listener, site));
            tools::run_browser_tests(&root, &base)
        }),
        Some(_) => return usage(),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
