//! Builds the static site into an output directory.
//!
//! Steps: hash the fonts, bundle and minify the stylesheets, compile the TypeScript with `tsc`,
//! render the pages and metadata files, copy the public files, then write gzip and Brotli
//! siblings for text files. System tools: `npm ci` (only when `tsc` is missing), `tsc`, `gzip`
//! and `brotli`, all through `std::process::Command`.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::content as c;
use crate::render::{self, Assets, Page};
use crate::sha256;
use crate::tools;

/// Hashed files live here and are cached for a year.
pub const ASSET_DIR: &str = "_assets";

/// Stylesheet bundles, in the order their sources cascade.
pub const STYLE_BUNDLES: [(&str, &[&str]); 5] = [
    ("base", &["tokens.css", "fonts.css", "base.css", "layout.css", "components.css", "print.css"]),
    ("figure", &["panels.css", "switch.css", "reconciler.css", "sync.css"]),
    ("home", &["builds.css", "record.css"]),
    ("sections", &["sections.css"]),
    ("case-study", &["case-study.css"]),
];

pub const COMPRESSED_EXTENSIONS: [&str; 8] = ["html", "css", "js", "svg", "xml", "txt", "vcf", "json"];

pub struct BuildOptions {
    pub root: PathBuf,
    pub out: PathBuf,
    pub build_month: String,
}

pub fn project_root() -> PathBuf {
    std::env::var_os("SITE_ROOT").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")))
}

/// `BUILD_MONTH` (YYYY-MM) or the current month in New York, never past the last track month.
pub fn build_month() -> Result<String, String> {
    let requested = match std::env::var("BUILD_MONTH") {
        Ok(value) if !value.is_empty() => value,
        _ => tools::new_york_month(std::time::SystemTime::now()),
    };
    let valid = requested.len() == 7
        && requested.as_bytes()[4] == b'-'
        && requested[..4].chars().all(|c| c.is_ascii_digit())
        && matches!(requested[5..].parse::<u32>(), Ok(1..=12))
        && requested[5..].len() == 2;
    if !valid {
        return Err("BUILD_MONTH must be in YYYY-MM format.".into());
    }
    if requested.as_str() > c::LAST_TRACK_MONTH {
        eprintln!("warning: BUILD_MONTH {requested} clamped to {}", c::LAST_TRACK_MONTH);
        return Ok(c::LAST_TRACK_MONTH.to_string());
    }
    Ok(requested)
}

fn short_hash(bytes: &[u8]) -> String {
    sha256::hex(bytes)[..10].to_string()
}

fn write(path: &Path, bytes: impl AsRef<[u8]>) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, bytes)
}

/// Removes comments and collapses whitespace. Strings are kept as written.
pub fn minify_css(source: &str) -> String {
    let mut out = String::with_capacity(source.len());
    let chars: Vec<char> = source.chars().collect();
    let mut i = 0;
    let mut pending_space = false;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '/' && chars.get(i + 1) == Some(&'*') {
            i += 2;
            while i + 1 < chars.len() && !(chars[i] == '*' && chars[i + 1] == '/') {
                i += 1;
            }
            i += 2;
            continue;
        }
        if ch == '"' || ch == '\'' {
            if pending_space && !out.is_empty() {
                out.push(' ');
            }
            pending_space = false;
            out.push(ch);
            i += 1;
            while i < chars.len() && chars[i] != ch {
                if chars[i] == '\\' && i + 1 < chars.len() {
                    out.push(chars[i]);
                    i += 1;
                }
                out.push(chars[i]);
                i += 1;
            }
            if i < chars.len() {
                out.push(ch);
            }
            i += 1;
            continue;
        }
        if ch.is_whitespace() {
            pending_space = true;
            i += 1;
            continue;
        }
        let last = out.chars().last();
        let tight_after = matches!(last, Some('{' | '}' | ';' | ',' | ':' | '>')) || last.is_none();
        let tight_before = matches!(ch, '{' | '}' | ';' | ',' | '>' | ')');
        if pending_space && !tight_after && !tight_before {
            out.push(' ');
        }
        pending_space = false;
        if ch == '}' && out.ends_with(';') {
            out.pop();
        }
        out.push(ch);
        i += 1;
    }
    out
}

/// Builds the site. Returns how many files it wrote before adding compressed siblings.
pub fn build(options: &BuildOptions) -> Result<usize, String> {
    let root = &options.root;
    let out = &options.out;
    let web = root.join("web");
    c::validate_builds()?;

    if out.exists() {
        fs::remove_dir_all(out).map_err(|error| format!("clear {}: {error}", out.display()))?;
    }
    let assets_dir = out.join(ASSET_DIR);
    fs::create_dir_all(&assets_dir).map_err(|error| error.to_string())?;

    // Fonts: content-hashed names.
    let mut fonts = BTreeMap::new();
    for entry in sorted_files(&web.join("fonts"))? {
        if entry.extension().and_then(|e| e.to_str()) != Some("woff2") {
            continue;
        }
        let bytes = fs::read(&entry).map_err(|error| error.to_string())?;
        let stem = entry.file_stem().unwrap().to_string_lossy().to_string();
        let name = format!("{stem}.{}.woff2", short_hash(&bytes));
        write(&assets_dir.join(&name), &bytes).map_err(|error| error.to_string())?;
        fonts.insert(format!("{stem}.woff2"), format!("/{ASSET_DIR}/{name}"));
    }
    let font_url = |file: &str| fonts.get(file).cloned().ok_or_else(|| format!("missing font {file}"));

    // Stylesheets: concatenate each bundle, point font URLs at the hashed files, minify, hash.
    let mut styles = Vec::new();
    for (bundle, files) in STYLE_BUNDLES {
        let mut source = String::new();
        for file in files {
            let path = web.join("styles").join(file);
            source.push_str(&fs::read_to_string(&path).map_err(|error| format!("{}: {error}", path.display()))?);
            source.push('\n');
        }
        for (file, url) in &fonts {
            source = source.replace(&format!("url(\"../fonts/{file}\")"), &format!("url(\"{url}\")"));
        }
        if source.contains("../fonts/") {
            return Err(format!("stylesheet bundle {bundle} refers to a font that is not in web/fonts"));
        }
        let minified = minify_css(&source);
        let name = format!("{bundle}.{}.css", short_hash(minified.as_bytes()));
        write(&assets_dir.join(&name), &minified).map_err(|error| error.to_string())?;
        styles.push((bundle.to_string(), format!("/{ASSET_DIR}/{name}")));
    }

    // Scripts: compile with tsc, then publish the module tree under one hashed directory.
    let js_out = root.join("target/web/js");
    tools::compile_typescript(root, &js_out)?;
    let mut scripts = Vec::new();
    for path in files_under(&js_out)? {
        if path.extension().and_then(|e| e.to_str()) != Some("js") {
            continue;
        }
        let source = fs::read_to_string(&path).map_err(|error| error.to_string())?;
        if source.trim() == "export {};" {
            continue; // Type-only module.
        }
        let relative = path.strip_prefix(&js_out).unwrap().to_string_lossy().replace('\\', "/");
        scripts.push((relative, source));
    }
    scripts.sort();
    let mut combined = Vec::new();
    for (relative, source) in &scripts {
        combined.extend_from_slice(relative.as_bytes());
        combined.push(0);
        combined.extend_from_slice(source.as_bytes());
    }
    let js_dir = format!("js-{}", short_hash(&combined));
    for (relative, source) in &scripts {
        write(&assets_dir.join(&js_dir).join(relative), source).map_err(|error| error.to_string())?;
    }

    let assets = Assets {
        display_font: font_url("big-shoulders-display-latin-wght-normal.woff2")?,
        body_font: font_url("b612-latin-400-normal.woff2")?,
        styles,
        boot_script: format!("/{ASSET_DIR}/{js_dir}/boot.js"),
    };

    // Pages and metadata.
    let page_options = render::Options { build_month: &options.build_month, linkedin_url: c::LINKEDIN_URL };
    let page = |page: &Page| render::render_page(page, &assets, &page_options);
    write(&out.join("index.html"), page(&Page::Home)).map_err(|e| e.to_string())?;
    write(&out.join("404.html"), page(&Page::NotFound)).map_err(|e| e.to_string())?;
    for project in &c::PROJECTS {
        let path = out.join(project.href.trim_matches('/')).join("index.html");
        write(&path, page(&Page::CaseStudy(project))).map_err(|e| e.to_string())?;
    }
    write(&out.join("adi-patel.vcf"), render::vcard(c::LINKEDIN_URL)).map_err(|e| e.to_string())?;
    write(&out.join("robots.txt"), render::robots()).map_err(|e| e.to_string())?;
    write(&out.join("sitemap.xml"), render::sitemap()).map_err(|e| e.to_string())?;

    // Public files, copied as they are.
    let public = web.join("public");
    if !public.join(c::RESUME.href.trim_start_matches('/')).exists() {
        return Err(format!("Missing web/public{}. Run cargo run --release -- assets resume.", c::RESUME.href));
    }
    for path in sorted_files(&public)? {
        let name = path.file_name().unwrap();
        fs::copy(&path, out.join(name)).map_err(|error| error.to_string())?;
    }

    crate::hall::build(root, out)?;

    // Precompressed siblings.
    let brotli = tools::has_brotli();
    if !brotli {
        eprintln!(
            "warning: brotli is not installed, so only gzip siblings were written. The container build installs it."
        );
    }
    let files = files_under(out)?;
    for path in &files {
        let extension = path.extension().and_then(|e| e.to_str()).unwrap_or("");
        if COMPRESSED_EXTENSIONS.contains(&extension) {
            tools::compress(path, brotli)?;
        }
    }
    Ok(files.len())
}

pub fn sorted_files(directory: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files: Vec<PathBuf> = fs::read_dir(directory)
        .map_err(|error| format!("{}: {error}", directory.display()))?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path.is_file())
        .collect();
    files.sort();
    Ok(files)
}

/// Every file under a directory, recursively, sorted.
pub fn files_under(directory: &Path) -> Result<Vec<PathBuf>, String> {
    let mut found = Vec::new();
    let mut stack = vec![directory.to_path_buf()];
    while let Some(current) = stack.pop() {
        let entries = fs::read_dir(&current).map_err(|error| format!("{}: {error}", current.display()))?;
        for entry in entries {
            let entry = entry.map_err(|error| error.to_string())?;
            let kind = entry.file_type().map_err(|error| error.to_string())?;
            if kind.is_dir() {
                stack.push(entry.path());
            } else if kind.is_file() {
                found.push(entry.path());
            }
        }
    }
    found.sort();
    Ok(found)
}

/// Runs a command and fails with its stderr when it does not succeed.
pub fn run(command: &mut Command, what: &str) -> Result<Vec<u8>, String> {
    let output = command.output().map_err(|error| format!("{what}: could not start: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "{what} failed ({}):\n{}{}",
            output.status,
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(output.stdout)
}

#[cfg(test)]
mod tests {
    use super::minify_css;

    #[test]
    fn minifier_keeps_meaningful_spaces() {
        let css = "/* note */\n.a > .b ,\n.c {\n  inline-size: calc(100% - var(--gutter) * 2);\n  font: 700 var(--x) / var(--y) \"B612 Mono\";\n}\n";
        assert_eq!(
            minify_css(css),
            ".a>.b,.c{inline-size:calc(100% - var(--gutter) * 2);font:700 var(--x) / var(--y) \"B612 Mono\"}"
        );
        assert_eq!(minify_css(".a :where(b) { color: red; }"), ".a :where(b){color:red}");
        assert_eq!(
            minify_css("@media (min-width: 768px) { :root { --a: 1px; } }"),
            "@media (min-width:768px){:root{--a:1px}}"
        );
    }
}
