//! Release checks, run by `cargo run --release -- check` after a build:
//!
//! - confidentiality: the whole repository, the built site, the share image source and the
//!   resume PDF text against the hashed term list in `checks/confidential-terms.txt`;
//! - static: CSP-safe markup, palette and effects in CSS, copy rules, fonts, rasters, the vCard
//!   and the resume PDF against its web source;
//! - accessibility lint: names, references, ids and landmarks on every page;
//! - budgets: request, byte and gzip limits;
//! - the confirm list and the browser-side unit tests.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::content as c;
use crate::dom::Document;
use crate::render;
use crate::sha256;
use crate::site::{self, files_under, run};
use crate::tools;

pub const TEXT_EXTENSIONS: [&str; 8] = ["html", "js", "css", "xml", "txt", "vcf", "json", "svg"];

struct Report {
    failures: Vec<String>,
}

impl Report {
    fn fail(&mut self, path: impl AsRef<str>, reason: impl AsRef<str>) {
        self.failures.push(format!("{}: {}", path.as_ref(), reason.as_ref()));
    }
}

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('\\', "/")
}

fn extension(path: &Path) -> &str {
    path.extension().and_then(|e| e.to_str()).unwrap_or("")
}

/// Runs every check against a built `dist`.
pub fn run_all(root: &Path, dist: &Path) -> Result<(), String> {
    let mut failed = Vec::new();
    for (name, result) in [
        ("Confidentiality", confidentiality(root, dist)),
        ("Static", static_checks(root, dist)),
        ("Accessibility lint", accessibility(root, dist)),
        ("Budgets", budgets(dist)),
        ("Confirm list", confirm_list(root, false).map(|()| "docs/specs/confirm-list.md is current.".to_string())),
        ("Browser unit tests", tools::run_web_tests(root).map(|output| summarize_node_tests(&output))),
    ] {
        match result {
            Ok(summary) => println!("{name}: passed. {summary}"),
            Err(error) => {
                eprintln!("{name}: FAILED\n{error}");
                failed.push(name);
            }
        }
    }
    if failed.is_empty() { Ok(()) } else { Err(format!("Failed checks: {}", failed.join(", "))) }
}

fn summarize_node_tests(output: &str) -> String {
    output
        .lines()
        .filter_map(|line| line.strip_prefix("ℹ ").or_else(|| line.strip_prefix("# ")))
        .filter(|line| line.starts_with("tests ") || line.starts_with("pass ") || line.starts_with("fail "))
        .collect::<Vec<_>>()
        .join(", ")
}

fn finish(report: Report, summary: String) -> Result<String, String> {
    if report.failures.is_empty() { Ok(summary) } else { Err(report.failures.join("\n")) }
}

// ---------------------------------------------------------------------------------------------
// Confidentiality

pub struct Term {
    hash: String,
    length: usize,
    word: bool,
}

pub fn term_line(term: &str) -> String {
    let lower = term.to_ascii_lowercase();
    let word = lower.bytes().all(|b| b.is_ascii_alphanumeric());
    format!("{} {} {}", sha256::hex(lower.as_bytes()), lower.len(), if word { "b" } else { "s" })
}

pub fn load_terms(root: &Path) -> Result<Vec<Term>, String> {
    let path = root.join("checks/confidential-terms.txt");
    let source = fs::read_to_string(&path).map_err(|error| format!("{}: {error}", path.display()))?;
    let mut terms = Vec::new();
    for line in source.lines().map(str::trim).filter(|line| !line.is_empty() && !line.starts_with('#')) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        let [hash, length, kind] = parts[..] else {
            return Err(format!("{}: malformed line {line}", path.display()));
        };
        terms.push(Term {
            hash: hash.to_string(),
            length: length.parse().map_err(|_| "bad length")?,
            word: kind == "b",
        });
    }
    // Extra plain-text terms from a file outside the repository.
    if let Ok(extra) = std::env::var("CONFIDENTIAL_TERMS_FILE") {
        let text = fs::read_to_string(&extra).map_err(|error| format!("{extra}: {error}"))?;
        for line in text.lines().map(str::trim).filter(|line| !line.is_empty() && !line.starts_with('#')) {
            let parts: Vec<String> = term_line(line).split(' ').map(str::to_string).collect();
            terms.push(Term { hash: parts[0].clone(), length: parts[1].parse().unwrap(), word: parts[2] == "b" });
        }
    }
    Ok(terms)
}

/// Matches of the hashed terms in a text (case-insensitive, word boundaries for alphanumeric terms).
pub fn confidential_matches(text: &str, terms: &[Term]) -> Vec<String> {
    let lower: Vec<u8> = text.bytes().map(|b| b.to_ascii_lowercase()).collect();
    let lengths: BTreeSet<usize> = terms.iter().map(|term| term.length).collect();
    let mut found = BTreeSet::new();
    for length in lengths {
        let wanted: Vec<&Term> = terms.iter().filter(|term| term.length == length).collect();
        if lower.len() < length {
            continue;
        }
        for start in 0..=lower.len() - length {
            let window = &lower[start..start + length];
            let boundary = (start == 0 || !lower[start - 1].is_ascii_alphanumeric())
                && lower.get(start + length).is_none_or(|b| !b.is_ascii_alphanumeric());
            // Most windows cannot match; only hash the plausible ones.
            let alnum = window.iter().all(|b| b.is_ascii_alphanumeric());
            let candidates: Vec<&&Term> = wanted.iter().filter(|term| !term.word || (alnum && boundary)).collect();
            if candidates.is_empty() {
                continue;
            }
            let hash = sha256::hex(window);
            if candidates.iter().any(|term| term.hash == hash) {
                let line = lower[..start].iter().filter(|&&b| b == b'\n').count() + 1;
                found.insert(format!("confidential term (sha256 {}…) on line {line}", &hash[..12]));
            }
        }
    }
    let mut matches: Vec<String> = found.into_iter().collect();
    if let Some(address) = ipv4(text) {
        matches.push(format!("IPv4 address \"{address}\""));
    }
    matches
}

fn octet(value: &str) -> bool {
    match value.len() {
        1 | 2 => value.bytes().all(|b| b.is_ascii_digit()),
        3 => {
            value.bytes().all(|b| b.is_ascii_digit())
                && (value.starts_with('1') || (value.starts_with('2') && value <= "255"))
        }
        _ => false,
    }
}

/// The first dotted IPv4 address standing on its own, other than loopback or the unspecified address.
pub fn ipv4(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_digit() || bytes[i] == b'.' {
            let start = i;
            while i < bytes.len() && (bytes[i].is_ascii_digit() || bytes[i] == b'.') {
                i += 1;
            }
            let run = &text[start..i];
            let parts: Vec<&str> = run.split('.').collect();
            if parts.len() == 4 && parts.iter().all(|part| octet(part)) && !run.starts_with("127.") && run != "0.0.0.0"
            {
                return Some(run.to_string());
            }
        } else {
            i += 1;
        }
    }
    None
}

/// Files of the repository that are scanned: everything except build output, dependencies and Git.
pub fn repository_files(root: &Path) -> Result<Vec<PathBuf>, String> {
    let skip = ["target", "node_modules", "dist", ".git"];
    let mut found = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(directory) = stack.pop() {
        for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            // In a linked worktree .git is a file containing a private checkout path.
            if directory == root && skip.contains(&name.as_str()) {
                continue;
            }
            if entry.file_type().map_err(|error| error.to_string())?.is_dir() {
                stack.push(path);
            } else {
                found.push(path);
            }
        }
    }
    found.sort();
    Ok(found)
}

fn confidentiality(root: &Path, dist: &Path) -> Result<String, String> {
    let terms = load_terms(root)?;
    let mut report = Report { failures: Vec::new() };
    let mut scanned = 0;
    let mut scan = |report: &mut Report, label: &str, text: &str| {
        scanned += 1;
        for found in confidential_matches(text, &terms) {
            report.fail(label, found);
        }
    };

    // The repository: source, docs, deployment files. Binary files are skipped.
    for path in repository_files(root)? {
        let bytes = fs::read(&path).map_err(|error| error.to_string())?;
        if bytes.contains(&0) || bytes.len() > 4 * 1024 * 1024 {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        scan(&mut report, &relative(root, &path), &text);
    }

    // The built site, including the text a reader sees.
    for path in files_under(dist)? {
        if !TEXT_EXTENSIONS.contains(&extension(&path)) {
            continue;
        }
        let source = fs::read_to_string(&path).map_err(|error| error.to_string())?;
        let text = if extension(&path) == "html" {
            format!("{source}\n{}", Document::parse(&source).all_text())
        } else {
            source
        };
        scan(&mut report, &format!("dist/{}", relative(dist, &path)), &text);
    }

    // The share image source with the words it renders.
    let og = fs::read_to_string(root.join("og/og.html")).map_err(|error| error.to_string())?;
    let og_text = format!("{og}\n{}\n{}\n{}", Document::parse(&og).all_text(), c::SITE.name, c::SITE.role);
    scan(&mut report, "og/og.html", &og_text);

    // The resume PDF text.
    let pdf = dist.join(c::RESUME.href.trim_start_matches('/'));
    if pdf.exists() {
        let info = tools::read_pdf(&pdf)?;
        scan(&mut report, &format!("dist{}", c::RESUME.href), &normalize_pdf_text(&info.text));
    } else {
        report.fail(format!("dist{}", c::RESUME.href), "missing resume PDF");
    }
    finish(report, format!("Scanned {scanned} files against {} terms.", terms.len()))
}

// ---------------------------------------------------------------------------------------------
// Static checks

const PALETTE: [(&str, &str); 12] = [
    ("--stock", "#04070b"),
    ("--ink", "#f3f7f9"),
    ("--ink-2", "#adb9c6"),
    ("--panel", "#080c11"),
    ("--well", "#111923"),
    ("--line", "#2a3643"),
    ("--action", "#76ffdc"),
    ("--fault", "#ff947f"),
    ("--hold", "#163c42"),
    ("--accent", "#b7abff"),
    ("--slate", "#8193a6"),
    ("--deep", "#678aff"),
];

const PRINT_COLORS: [&str; 6] = ["black", "white", "#000", "#fff", "#000000", "#ffffff"];

const ALLOWED_CAPITAL_WORDS: [&str; 30] = [
    "AES", "AI", "AP", "API", "BRW", "CD", "CI", "CPU", "CSS", "GB", "GCM", "HTML", "ID", "III", "JS", "LEA", "LLM",
    "MCP", "NC", "NET", "PDF", "PKCE", "REST", "NFL", "SQL", "UNC", "URL", "US", "UX", "VM",
];

pub const CSS_COLOR_NAMES: &str = "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen";

fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty())
}

fn third_person(text: &str) -> Option<String> {
    let forbidden = ["he", "him", "his", "himself", "she", "her", "hers", "herself"];
    words(text).find(|word| forbidden.contains(&word.to_lowercase().as_str())).map(str::to_string)
}

fn disallowed_character(text: &str) -> Option<String> {
    if text.contains("=>") {
        return Some("=>".into());
    }
    if text.contains("->") {
        return Some("->".into());
    }
    text.chars()
        .find(|&ch| {
            "·←→↑↓⇒➜".contains(ch)
                || ch == '\u{20e3}'
                || ('\u{1f1e6}'..='\u{1f1ff}').contains(&ch)
                || ('\u{1f300}'..='\u{1faff}').contains(&ch)
                || ('\u{2600}'..='\u{27bf}').contains(&ch)
        })
        .map(String::from)
}

fn same_origin(value: &str) -> bool {
    if value.is_empty() {
        return false;
    }
    if value.starts_with("//") {
        return false;
    }
    match value.split_once("://") {
        Some((_, rest)) => {
            value.starts_with(c::SITE_ORIGIN)
                && (rest.len() == "adipatel.me".len() || rest["adipatel.me".len()..].starts_with('/'))
        }
        None => !value.to_ascii_lowercase().starts_with("javascript:") && !value.starts_with("data:"),
    }
}

fn is_javascript_url(value: &str) -> bool {
    let compact: String = value.chars().filter(|c| !matches!(c, '\t' | '\n' | '\r')).collect();
    compact.trim().to_ascii_lowercase().starts_with("javascript:")
}

fn inside_build_excerpt(doc: &Document, index: usize) -> bool {
    let node = &doc.nodes[index];
    if node.tag != "code" || node.parent.map(|p| doc.nodes[p].tag.as_str()) != Some("pre") {
        return false;
    }
    doc.ancestors(index).any(|id| doc.nodes[id].tag == "section" && doc.nodes[id].attr("id") == Some("builds"))
}

fn check_html(report: &mut Report, label: &str, source: &str, is_home: bool) {
    let doc = Document::parse(source);
    let mut copy = Vec::new();
    let mut preloaded = Vec::new();
    let mut linked_data = Vec::new();
    for (_, node) in doc.elements() {
        for (name, value) in &node.attrs {
            if name == "style" || name.starts_with("on") {
                report.fail(label, format!("inline \"{name}\" on <{}>", node.tag));
            }
            if ["href", "src", "action", "formaction", "poster", "data", "cite", "srcset"].contains(&name.as_str())
                && is_javascript_url(value)
            {
                report.fail(label, format!("javascript: URL on <{}>", node.tag));
            }
            if ["alt", "aria-label", "title"].contains(&name.as_str()) {
                copy.push(value.clone());
            }
        }
        if label.starts_with("dist/hall/editions/") && node.tag == "a" {
            let href = node.attr("href").unwrap_or_default();
            let path = href.split(['#', '?']).next().unwrap_or_default();
            if path.trim_start_matches(c::SITE_ORIGIN).trim_end_matches('/') == "/hall" {
                report.fail(label, "archived pages must not link back to the Hall");
            }
        }
        match node.tag.as_str() {
            "style" => report.fail(label, "inline style element"),
            "img" if is_home && node.attr("src") == Some("/phase.webp") => {}
            "img" if !label.starts_with("dist/hall/") => report.fail(label, "image element outside the design"),
            "meta" => copy.extend(node.attr("content").map(str::to_string)),
            "link" => {
                let rel = node.attr("rel").unwrap_or("").to_ascii_lowercase();
                let rel: Vec<&str> = rel.split_whitespace().collect();
                let href = node.attr("href").unwrap_or("");
                if rel.contains(&"stylesheet") && !same_origin(href) {
                    report.fail(label, "stylesheet must be same-origin");
                }
                if rel.contains(&"preload") && node.attr("as") == Some("font") {
                    preloaded.push(href.to_string());
                    if !same_origin(href) {
                        report.fail(label, "preloaded font must be same-origin");
                    }
                }
            }
            "script" => {
                let body = node.text.trim();
                if node.attr("type") == Some("application/ld+json") && node.attr("src").is_none() {
                    if !(body.starts_with('{') && body.ends_with('}')) {
                        report.fail(label, "invalid JSON-LD");
                    }
                    linked_data.push(body.to_string());
                    copy.push(body.to_string());
                } else if node.attr("src").is_none_or(|src| !same_origin(src)) || !body.is_empty() {
                    report.fail(label, "script must be an external same-origin file or inline JSON-LD");
                }
            }
            _ => {}
        }
    }
    // The remaining copy and typography rules apply to the primary site.
    if label.starts_with("dist/hall/") {
        return;
    }
    let expected_fonts = ["/geist.", "/figtree."];
    if preloaded.len() != 2 || expected_fonts.iter().any(|name| !preloaded.iter().any(|href| href.contains(name))) {
        report.fail(label, "expected only Geist and Figtree font preloads");
    }

    let visible = format!("{} {}", doc.all_text(), copy.join(" "));
    if let Some(word) = third_person(&visible) {
        report.fail(label, format!("third-person pronoun \"{word}\""));
    }
    let lower = visible.to_lowercase();
    if lower.contains("[placeholder") || lower.contains("[confirm]") {
        report.fail(label, "unrendered confirmation or placeholder marker");
    }
    if c::LINKEDIN_URL.is_empty() && lower.contains("linkedin") {
        report.fail(label, "LinkedIn present with an empty URL");
    }
    let without_excerpts =
        format!("{} {}", doc.text(0, &|doc, index| inside_build_excerpt(doc, index)), copy.join(" "));
    if let Some(character) = disallowed_character(&without_excerpts) {
        report.fail(label, format!("disallowed character \"{character}\""));
    }
    for word in words(&without_excerpts) {
        if word.len() >= 2 && word.chars().all(|ch| ch.is_ascii_uppercase()) && !ALLOWED_CAPITAL_WORDS.contains(&word) {
            report.fail(label, format!("all-capital word \"{word}\""));
            break;
        }
    }

    if is_home {
        let section = |id: &str| doc.by_id(id);
        let has_link = |region: Option<usize>, text: &str, href: &str| {
            region.is_some_and(|region| {
                doc.elements().any(|(index, node)| {
                    node.tag == "a"
                        && node.attr("href") == Some(href)
                        && doc.ancestors(index).any(|id| id == region)
                        && doc.text(index, &|_, _| false).split_whitespace().collect::<Vec<_>>().join(" ") == text
                })
            })
        };
        if !c::LINKEDIN_URL.is_empty() {
            if !has_link(section("top"), c::LINKEDIN_TEXT, c::LINKEDIN_URL) {
                report.fail(label, "the hero must link to LINKEDIN_URL as LinkedIn");
            }
            let shown = c::LINKEDIN_URL.trim_start_matches("https://").trim_start_matches("www.");
            if !has_link(section("contact"), shown, c::LINKEDIN_URL) {
                report.fail(label, "Contact must show the LinkedIn row with the profile link");
            }
        }
        let same_as = render::person_json_ld(c::LINKEDIN_URL);
        let expected = same_as.split("\"sameAs\":").nth(1).and_then(|rest| rest.split(']').next()).unwrap_or("");
        if !linked_data.iter().any(|data| data.contains(&format!("\"sameAs\":{expected}]"))) {
            report.fail(label, "Person JSON-LD sameAs does not agree with the configured profiles");
        }
    }
}

/// Declarations of a stylesheet with their at-rule context: (property, value, in print, in font-face).
pub fn css_declarations(source: &str) -> Vec<(String, String, bool, bool)> {
    let mut out = Vec::new();
    let mut contexts: Vec<String> = Vec::new();
    let mut buffer = String::new();
    let mut chars = source.chars().peekable();
    let mut quote: Option<char> = None;
    let mut depth_paren = 0;
    while let Some(ch) = chars.next() {
        if let Some(q) = quote {
            buffer.push(ch);
            if ch == q {
                quote = None;
            }
            continue;
        }
        match ch {
            '"' | '\'' => {
                quote = Some(ch);
                buffer.push(ch);
            }
            '/' if chars.peek() == Some(&'*') => {
                chars.next();
                let mut previous = ' ';
                for next in chars.by_ref() {
                    if previous == '*' && next == '/' {
                        break;
                    }
                    previous = next;
                }
            }
            '(' => {
                depth_paren += 1;
                buffer.push(ch);
            }
            ')' => {
                depth_paren -= 1;
                buffer.push(ch);
            }
            '{' if depth_paren == 0 => {
                contexts.push(buffer.trim().to_string());
                buffer.clear();
            }
            ';' | '}' if depth_paren == 0 => {
                let declaration = buffer.trim().to_string();
                buffer.clear();
                if let Some((property, value)) = declaration.split_once(':') {
                    if !declaration.starts_with('@') && !contexts.is_empty() {
                        let print = contexts.iter().any(|ctx| ctx.starts_with("@media print"));
                        let font_face = contexts.iter().any(|ctx| ctx.starts_with("@font-face"));
                        out.push((property.trim().to_ascii_lowercase(), value.trim().to_string(), print, font_face));
                    }
                }
                if ch == '}' {
                    contexts.pop();
                }
            }
            _ => buffer.push(ch),
        }
    }
    out
}

fn css_urls(value: &str) -> Vec<String> {
    let mut urls = Vec::new();
    let mut rest = value;
    while let Some(start) = rest.find("url(") {
        let after = &rest[start + 4..];
        let end = after.find(')').unwrap_or(after.len());
        urls.push(after[..end].trim().trim_matches(['"', '\'']).to_string());
        rest = &after[end..];
    }
    urls
}

fn strip_css_strings_and_urls(value: &str) -> String {
    let mut out = String::new();
    let mut rest = value;
    while let Some(start) = rest.find("url(") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 4..];
        rest = &after[after.find(')').map(|e| e + 1).unwrap_or(after.len())..];
    }
    out.push_str(rest);
    let mut cleaned = String::new();
    let mut quote = None;
    for ch in out.chars() {
        match quote {
            Some(q) if ch == q => quote = None,
            Some(_) => {}
            None if ch == '"' || ch == '\'' => quote = Some(ch),
            None => cleaned.push(ch),
        }
    }
    // Drop custom property names (`var(--ink)`).
    cleaned
        .split(|c: char| c.is_whitespace() || "(),/".contains(c))
        .filter(|token| !token.starts_with("--"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn check_css(report: &mut Report, label: &str, source: &str, seen: &mut HashSet<&'static str>) {
    let names: HashSet<&str> = CSS_COLOR_NAMES.split(' ').collect();
    for (property, value, print, font_face) in css_declarations(source) {
        if label.starts_with("dist/hall/") {
            for url in css_urls(&value) {
                if !same_origin(&url) {
                    report.fail(label, "Hall styles must use local assets");
                }
            }
            continue;
        }
        if property == "text-transform" && value.to_lowercase().contains("uppercase") {
            report.fail(label, "uppercase text transform");
        }
        let lower_value = value.to_lowercase();
        if property.ends_with("shadow")
            || ["gradient(", "blur(", "drop-shadow("].iter().any(|f| lower_value.contains(f))
        {
            report.fail(label, format!("prohibited effect in {property}"));
        }
        if property == "--radius" && value != "2px" {
            report.fail(label, "radius token must be 2px");
        }
        if property.ends_with("radius")
            && property != "--radius"
            && !["2px", "50%", "var(--radius)", ".55em", "2em"].contains(&value.as_str())
        {
            report.fail(label, format!("invalid border radius \"{value}\""));
        }
        for url in css_urls(&value) {
            if font_face && !same_origin(&url) {
                report.fail(label, "font must be an external same-origin file");
            }
        }
        let plain = strip_css_strings_and_urls(&lower_value);
        for function in [
            "rgb(",
            "rgba(",
            "hsl(",
            "hsla(",
            "hwb(",
            "lab(",
            "lch(",
            "oklab(",
            "oklch(",
            "color(",
            "color-mix(",
            "light-dark(",
        ] {
            if format!(" {lower_value}").contains(&format!(" {function}"))
                || lower_value.contains(&format!("({function}"))
            {
                report.fail(label, format!("color function in {property}"));
            }
        }
        for token in plain.split(|c: char| c.is_whitespace() || c == ',') {
            let token = token.trim();
            let is_hex = token.starts_with('#')
                && (4..=9).contains(&token.len())
                && token[1..].chars().all(|c| c.is_ascii_hexdigit());
            if !is_hex && !names.contains(token) {
                continue;
            }
            match PALETTE.iter().find(|(name, color)| *name == property && *color == token) {
                Some((name, _)) => {
                    seen.insert(name);
                }
                None if print && PRINT_COLORS.contains(&token) => {}
                None => report.fail(label, format!("color \"{token}\" outside its palette token")),
            }
        }
    }
}

pub fn normalize_pdf_text(text: &str) -> String {
    // Chromium wraps after hyphens within words and writes list bullets as text.
    let mut joined = String::new();
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '-' && i > 0 && chars[i - 1].is_alphanumeric() {
            let mut j = i + 1;
            while j < chars.len() && (chars[j] == ' ' || chars[j] == '\t') {
                j += 1;
            }
            if j < chars.len() && chars[j] == '\n' {
                let mut k = j + 1;
                while k < chars.len() && (chars[k] == ' ' || chars[k] == '\t') {
                    k += 1;
                }
                if k < chars.len() && chars[k].is_alphanumeric() {
                    joined.push('-');
                    i = k;
                    continue;
                }
            }
        }
        joined.push(chars[i]);
        i += 1;
    }
    let words: Vec<&str> = joined.split_whitespace().filter(|word| *word != "•").collect();
    words.join(" ")
}

/// The resume web source with the LinkedIn link set or removed.
pub fn transform_resume_html(source: &str, linkedin_url: &str) -> Result<String, String> {
    let start = source.find("<!-- LINKEDIN -->").ok_or("Missing LinkedIn marker in resume/resume-web.html.")?;
    let end_marker = "<!-- /LINKEDIN -->";
    let end = source.find(end_marker).ok_or("Missing LinkedIn marker in resume/resume-web.html.")?;
    let span = &source[start + "<!-- LINKEDIN -->".len()..end];
    if !span.contains("{{LINKEDIN_URL}}") {
        return Err("Missing LinkedIn marker in resume/resume-web.html.".into());
    }
    let replacement = if linkedin_url.is_empty() {
        String::new()
    } else {
        span.replace("{{LINKEDIN_URL}}", &linkedin_url.replace('&', "&amp;").replace('"', "&quot;"))
    };
    Ok(format!("{}{replacement}{}", &source[..start], &source[end + end_marker.len()..]))
}

/// The words of the resume body, as a PDF reader would extract them.
pub fn resume_html_text(source: &str) -> String {
    let doc = Document::parse(source);
    let Some((body, _)) = doc.elements().find(|(_, node)| node.tag == "body") else { return String::new() };
    let mut text = String::new();
    for &child in &doc.nodes[body].children {
        let node = &doc.nodes[child];
        if node.attr("class") == Some("role") {
            // The flex row separates the employer and dates even though its spans touch.
            let parts: Vec<String> = node.children.iter().map(|&id| doc.text(id, &|_, _| false)).collect();
            text.push_str(&parts.join(" "));
        } else {
            text.push_str(&doc.text(child, &|_, _| false));
        }
    }
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn static_checks(root: &Path, dist: &Path) -> Result<String, String> {
    let mut report = Report { failures: Vec::new() };
    let files = files_under(dist)?;
    let mut seen = HashSet::new();
    let fonts = files.iter().filter(|path| extension(path) == "woff2" && !path.starts_with(dist.join("hall"))).count();
    if fonts != 3 {
        report.fail("dist", format!("expected 3 WOFF2 files, found {fonts}"));
    }
    if !dist.join("index.html").exists() {
        report.fail("dist", "missing home page");
    }
    for path in &files {
        let label = format!("dist/{}", relative(dist, path));
        let ext = extension(path);
        if ["png", "jpg", "jpeg", "gif", "webp", "avif", "ico"].contains(&ext)
            && !label.starts_with("dist/hall/")
            && !["og.png", "apple-touch-icon.png", "phase.webp"].contains(&relative(dist, path).as_str())
        {
            report.fail(&label, "raster asset outside the design");
        }
        if !TEXT_EXTENSIONS.contains(&ext) {
            continue;
        }
        let source = fs::read_to_string(path).map_err(|error| error.to_string())?;
        let lower = source.to_lowercase();
        if lower.contains("[placeholder") || lower.contains("[confirm]") {
            report.fail(&label, "unrendered confirmation or placeholder marker");
        }
        if ext == "js"
            && (lower.contains("linkedin") || (!c::LINKEDIN_URL.is_empty() && source.contains(c::LINKEDIN_URL)))
        {
            report.fail(&label, "LinkedIn present in client JavaScript");
        } else if c::LINKEDIN_URL.is_empty() && lower.contains("linkedin") {
            report.fail(&label, "LinkedIn present with an empty URL");
        }
        match ext {
            "html" => check_html(&mut report, &label, &source, relative(dist, path) == "index.html"),
            "css" => check_css(&mut report, &label, &source, &mut seen),
            "vcf" => {
                if let Some(word) = third_person(&source) {
                    report.fail(&label, format!("third-person pronoun \"{word}\""));
                }
            }
            _ => {}
        }
    }
    for (token, _) in PALETTE {
        if !seen.contains(token) {
            report.fail("dist", format!("missing color token {token}"));
        }
    }

    // vCard URL lines.
    let vcard_path = dist.join(c::VCARD.href.trim_start_matches('/'));
    let vcard = fs::read_to_string(&vcard_path).map_err(|error| error.to_string())?;
    let urls: Vec<&str> = vcard.split("\r\n").filter(|line| line.starts_with("URL:")).collect();
    let mut expected = vec![format!("URL:{}/", c::SITE_ORIGIN), format!("URL:{}", c::GITHUB.href)];
    if !c::LINKEDIN_URL.is_empty() {
        expected.push(format!("URL:{}", c::LINKEDIN_URL));
    }
    if urls != expected.iter().map(String::as_str).collect::<Vec<_>>() {
        report.fail("dist/adi-patel.vcf", "vCard URL lines do not agree with the configured profiles");
    }

    // The resume PDF matches its web source, and its LinkedIn link agrees with LINKEDIN_URL.
    let resume = fs::read_to_string(root.join("resume/resume-web.html")).map_err(|error| error.to_string())?;
    let expected_text = resume_html_text(&transform_resume_html(&resume, c::LINKEDIN_URL)?);
    for pdf in [dist.join("adi-patel-resume.pdf"), root.join("web/public/adi-patel-resume.pdf")] {
        let label = relative(root, &pdf);
        if !pdf.exists() {
            report.fail(&label, "missing resume PDF");
            continue;
        }
        let info = tools::read_pdf(&pdf)?;
        if info.pages != 1 || !info.page_size.starts_with("612 x 792 pts") {
            report.fail(&label, format!("expected one Letter page, got {} page(s) of {}", info.pages, info.page_size));
        }
        let mentions = info.text.to_lowercase().contains("linkedin");
        let links: Vec<&String> = info.links.iter().filter(|url| url.to_lowercase().contains("linkedin")).collect();
        let links_ok = if c::LINKEDIN_URL.is_empty() {
            links.is_empty()
        } else {
            links.iter().all(|url| *url == c::LINKEDIN_URL) && !links.is_empty()
        };
        if mentions != !c::LINKEDIN_URL.is_empty() || !links_ok {
            report.fail(
                &label,
                "LinkedIn text and link target must agree with LINKEDIN_URL. Run cargo run --release -- assets resume.",
            );
        }
        let text = normalize_pdf_text(&info.text);
        if text != expected_text {
            let at = text.chars().zip(expected_text.chars()).take_while(|(a, b)| a == b).count();
            report.fail(
                &label,
                format!(
                    "text differs from the web resume near \"{}\" (PDF) / \"{}\" (web)",
                    text.chars().skip(at.saturating_sub(20)).take(60).collect::<String>(),
                    expected_text.chars().skip(at.saturating_sub(20)).take(60).collect::<String>()
                ),
            );
        }
    }
    finish(report, format!("CSP, palette, copy, {fonts} WOFF2 fonts, the vCard and the resume PDF."))
}

// ---------------------------------------------------------------------------------------------
// Accessibility lint

fn accessible_name(doc: &Document, index: usize) -> String {
    let node = &doc.nodes[index];
    if let Some(label) = node.attr("aria-label") {
        return label.to_string();
    }
    if let Some(ids) = node.attr("aria-labelledby") {
        return ids
            .split_whitespace()
            .filter_map(|id| doc.by_id(id))
            .map(|id| doc.text(id, &|_, _| false))
            .collect::<Vec<_>>()
            .join(" ")
            .trim()
            .to_string();
    }
    doc.text(index, &|doc, id| doc.nodes[id].attr("aria-hidden") == Some("true")).trim().to_string()
}

fn accessibility(root: &Path, dist: &Path) -> Result<String, String> {
    let _ = root;
    let mut report = Report { failures: Vec::new() };
    let mut pages = 0;
    for path in files_under(dist)? {
        if extension(&path) != "html" {
            continue;
        }
        pages += 1;
        let label = format!("dist/{}", relative(dist, &path));
        let source = fs::read_to_string(&path).map_err(|error| error.to_string())?;
        let doc = Document::parse(&source);
        let mut ids = BTreeMap::new();
        for (_, node) in doc.elements() {
            if let Some(id) = node.attr("id") {
                *ids.entry(id.to_string()).or_insert(0) += 1;
            }
        }
        for (id, count) in &ids {
            if *count > 1 {
                report.fail(&label, format!("duplicate id \"{id}\""));
            }
        }
        if doc
            .elements()
            .find(|(_, node)| node.tag == "html")
            .and_then(|(_, node)| node.attr("lang"))
            .is_none_or(str::is_empty)
        {
            report.fail(&label, "html element without lang");
        }
        let count = |tag: &str| doc.elements().filter(|(_, node)| node.tag == tag).count();
        if count("h1") != 1 {
            report.fail(&label, format!("expected one h1, found {}", count("h1")));
        }
        if count("main") != 1 {
            report.fail(&label, "expected one main landmark");
        }
        if doc.elements().all(|(_, node)| node.tag != "title") {
            report.fail(&label, "missing title");
        }
        for (index, node) in doc.elements() {
            for attribute in ["aria-labelledby", "aria-describedby", "aria-controls"] {
                for id in node.attr(attribute).unwrap_or("").split_whitespace() {
                    if !ids.contains_key(id) {
                        report.fail(&label, format!("{attribute} on <{}> names missing id \"{id}\"", node.tag));
                    }
                }
            }
            if node.tag == "label" && node.attr("for").is_some_and(|id| !ids.contains_key(id)) {
                report.fail(&label, "label for a missing id");
            }
            if let Some(tabindex) = node.attr("tabindex") {
                if tabindex.parse::<i32>().is_ok_and(|value| value > 0) {
                    report.fail(&label, format!("positive tabindex on <{}>", node.tag));
                }
            }
            let role = node.attr("role").unwrap_or("");
            if ["switch", "radio", "checkbox"].contains(&role) && node.attr("aria-checked").is_none() {
                report.fail(&label, format!("{role} without aria-checked"));
            }
            let hidden =
                doc.ancestors(index).chain([index]).any(|id| doc.nodes[id].attr("aria-hidden") == Some("true"));
            let needs_name = (node.tag == "a" && node.attr("href").is_some()) || node.tag == "button";
            if needs_name && !hidden && accessible_name(&doc, index).is_empty() {
                report.fail(&label, format!("<{}> without an accessible name", node.tag));
            }
            if node.tag == "img" && node.attr("alt").is_none() {
                report.fail(&label, "img without alt");
            }
        }
    }
    finish(report, format!("{pages} pages: ids, references, names, headings, landmarks and roles."))
}

// ---------------------------------------------------------------------------------------------
// Budgets

fn js_imports(source: &str) -> Vec<(String, bool)> {
    let mut imports = Vec::new();
    for (pattern, dynamic) in [
        ("from '", false),
        ("from \"", false),
        ("import '", false),
        ("import \"", false),
        ("import('", true),
        ("import(\"", true),
    ] {
        let quote = pattern.chars().last().unwrap();
        let mut rest = source;
        while let Some(start) = rest.find(pattern) {
            let after = &rest[start + pattern.len()..];
            let end = after.find(quote).unwrap_or(after.len());
            imports.push((after[..end].to_string(), dynamic));
            rest = &after[end..];
        }
    }
    imports
}

fn resolve(base: &str, specifier: &str) -> Option<String> {
    if specifier.starts_with("http")
        || specifier.starts_with("//")
        || specifier.starts_with('#')
        || specifier.is_empty()
    {
        return None;
    }
    let mut parts: Vec<&str> = if specifier.starts_with('/') {
        Vec::new()
    } else {
        let mut parts: Vec<&str> = base.split('/').collect();
        parts.pop();
        parts
    };
    for part in specifier.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    let joined = parts.into_iter().filter(|p| !p.is_empty()).collect::<Vec<_>>().join("/");
    Some(format!("/{}", joined.split(['?', '#']).next().unwrap_or("")))
}

fn budgets(dist: &Path) -> Result<String, String> {
    let mut report = Report { failures: Vec::new() };
    let mut lines = Vec::new();
    let files = files_under(dist)?;
    let url = |path: &Path| format!("/{}", relative(dist, path));
    let paths: BTreeMap<String, PathBuf> = files.iter().map(|path| (url(path), path.clone())).collect();
    let size = |path: &str, compressed: bool| -> u64 {
        let disk = &paths[path];
        let gz = PathBuf::from(format!("{}.gz", disk.display()));
        let measured = if compressed && gz.exists() { gz } else { disk.clone() };
        fs::metadata(measured).map(|m| m.len()).unwrap_or(0)
    };
    let mut over = Vec::new();
    let mut limit = |label: String, value: u64, maximum: u64, units: &str| {
        lines.push(format!("{label}: {value} / {maximum} {units}"));
        if value > maximum {
            over.push(format!("budget: {label}: {value} exceeds {maximum} {units}"));
        }
    };

    let mut imports: BTreeMap<String, Vec<(String, bool)>> = BTreeMap::new();
    for (path, disk) in &paths {
        if path.ends_with(".js") {
            let source = fs::read_to_string(disk).map_err(|error| error.to_string())?;
            let edges = js_imports(&source)
                .into_iter()
                .filter_map(|(specifier, dynamic)| {
                    resolve(path, &specifier).filter(|p| paths.contains_key(p)).map(|p| (p, dynamic))
                })
                .collect();
            imports.insert(path.clone(), edges);
        }
    }
    let mut stylesheet_assets: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (path, disk) in &paths {
        if path.ends_with(".css") {
            let source = fs::read_to_string(disk).map_err(|error| error.to_string())?;
            let assets = css_urls(&source)
                .into_iter()
                .filter_map(|u| resolve(path, &u))
                .filter(|p| paths.contains_key(p))
                .collect();
            stylesheet_assets.insert(path.clone(), assets);
        }
    }
    let graph = |roots: &BTreeSet<String>, dynamic_too: bool| {
        let mut found: BTreeSet<String> = roots.clone();
        let mut queue: Vec<String> = roots.iter().cloned().collect();
        while let Some(file) = queue.pop() {
            for (dependency, dynamic) in imports.get(&file).cloned().unwrap_or_default() {
                if (dynamic_too || !dynamic) && found.insert(dependency.clone()) {
                    queue.push(dependency);
                }
            }
            for dependency in stylesheet_assets.get(&file).cloned().unwrap_or_default() {
                if found.insert(dependency.clone()) {
                    queue.push(dependency);
                }
            }
        }
        found
    };

    for (path, disk) in paths.iter().filter(|(path, _)| path.ends_with(".html")) {
        let source = fs::read_to_string(disk).map_err(|error| error.to_string())?;
        let doc = Document::parse(&source);
        let mut initial = BTreeSet::from([path.clone()]);
        let mut scripts = BTreeSet::new();
        for (index, node) in doc.elements() {
            if doc.ancestors(index).any(|id| doc.nodes[id].tag == "noscript") {
                continue; // Inert while scripting is on.
            }
            if node.tag == "script" && node.attr("type") != Some("application/ld+json") {
                if node.attr("type") != Some("module") && node.attr("defer").is_none() && node.attr("async").is_none() {
                    report.fail(path, "render-blocking script");
                }
                if let Some(src) = node.attr("src").and_then(|src| resolve(path, src)).filter(|p| paths.contains_key(p))
                {
                    scripts.insert(src);
                }
            }
            if node.tag == "img" && path == "/index.html" {
                match node.attr("src").and_then(|src| resolve(path, src)) {
                    Some(src) if paths.contains_key(&src) => {
                        initial.insert(src);
                    }
                    _ => report.fail(path, "missing homepage image"),
                }
            }
            if node.tag == "link" {
                let rel = node.attr("rel").unwrap_or("").to_ascii_lowercase();
                if let Some(href) =
                    node.attr("href").and_then(|href| resolve(path, href)).filter(|p| paths.contains_key(p))
                {
                    if rel
                        .split_whitespace()
                        .any(|word| ["stylesheet", "preload", "modulepreload", "icon"].contains(&word))
                    {
                        initial.insert(href.clone());
                    }
                    if href.ends_with(".js") && rel.contains("preload") {
                        scripts.insert(href);
                    }
                }
            }
        }
        let early = graph(&scripts, false);
        let early_js: u64 = early.iter().filter(|p| p.ends_with(".js")).map(|p| size(p, true)).sum();
        let edition = path.starts_with("/hall/editions/");
        limit(format!("P4 initial JS ({path}, gzip)"), early_js, if edition { 25_000 } else { 15_000 }, "bytes");
        let mut deferred = BTreeSet::new();
        for script in &early {
            for (dependency, dynamic) in imports.get(script).cloned().unwrap_or_default() {
                if dynamic && !early.contains(&dependency) {
                    deferred.insert(dependency);
                }
            }
        }
        for entry in &deferred {
            let bundle = graph(&BTreeSet::from([entry.clone()]), true);
            let bytes: u64 = bundle.iter().filter(|p| !early.contains(*p)).map(|p| size(p, true)).sum();
            limit(format!("P4 lazy JS ({entry}, gzip)"), bytes, 15_000, "bytes");
        }
        if path == "/index.html" {
            let mut roots = initial.clone();
            roots.extend(early.iter().cloned());
            let requests = graph(&roots, false);
            limit("P7 home HTML (gzip)".into(), size(path, true), 45_000, "bytes");
            limit(
                "P7 home first-load asset bound (gzip when present)".into(),
                requests.iter().map(|p| size(p, true)).sum(),
                250_000,
                "bytes",
            );
            limit("P7 home first-load request bound".into(), requests.len() as u64, 14, "requests");
            let builds = doc
                .elements()
                .find(|(_, node)| node.tag == "section" && node.attr("id") == Some("builds"))
                .map(|(_, node)| &source[node.start..node.end]);
            match builds {
                Some(slice) if slice.ends_with("</section>") => {
                    limit("G12 Builds section (raw)".into(), slice.len() as u64, 12_000, "bytes");
                    limit(
                        "G12 Builds section (gzip)".into(),
                        tools::gzip_size(slice.as_bytes())? as u64,
                        5_000,
                        "bytes",
                    );
                }
                _ => report.fail("/index.html", "expected a complete section#builds for the G12 budget"),
            }
        }
    }
    let total = |ext: &str, compressed: bool| -> u64 {
        paths.keys().filter(|p| !p.starts_with("/hall/") && p.ends_with(ext)).map(|p| size(p, compressed)).sum()
    };
    limit("P4 total JS (gzip)".into(), total(".js", true), 75_000, "bytes");
    limit("P5 total CSS (gzip)".into(), total(".css", true), 20_000, "bytes");
    limit("P6 total WOFF2".into(), total(".woff2", false), 100_000, "bytes");
    report.failures.extend(over);
    let summary = lines.join("\n  ");
    finish(report, format!("\n  {summary}"))
}

// ---------------------------------------------------------------------------------------------
// Confirm list

fn markdown_cell(value: &str) -> String {
    value.replace('|', "\\|")
}

/// `confirm("…")` calls in `src/content.rs`, with their line numbers.
fn confirm_calls(source: &str) -> Vec<(usize, String)> {
    let mut calls = Vec::new();
    for (number, line) in source.lines().enumerate() {
        let mut rest = line;
        while let Some(start) = rest.find("confirm(\"") {
            let after = &rest[start + 9..];
            let mut end = 0;
            let bytes = after.as_bytes();
            while end < bytes.len() && !(bytes[end] == b'"' && (end == 0 || bytes[end - 1] != b'\\')) {
                end += 1;
            }
            calls.push((number + 1, after[..end].replace("\\\"", "\"")));
            rest = &after[end..];
        }
    }
    calls
}

fn line_of(source: &str, needle: &str) -> usize {
    source.lines().position(|line| line.contains(needle)).map(|index| index + 1).unwrap_or(0)
}

/// The page and anchor that show a sentence, from the rendered pages.
fn confirm_page(pages: &[(String, Document)], sentence: &str) -> String {
    for (path, doc) in pages {
        for (index, node) in doc.nodes.iter().enumerate() {
            if !node.is_text() || !node.text.contains(sentence) {
                continue;
            }
            for ancestor in doc.ancestors(index) {
                let element = &doc.nodes[ancestor];
                let anchor_element = matches!(element.tag.as_str(), "article" | "section")
                    || element.attr("class").is_some_and(|class| class.split(' ').any(|c| c == "site-flow"));
                if !anchor_element {
                    continue;
                }
                let heading = element
                    .children
                    .iter()
                    .find(|&&child| doc.nodes[child].tag.starts_with('h') && doc.nodes[child].attr("id").is_some());
                let anchor = element
                    .attr("id")
                    .or_else(|| element.attr("aria-labelledby").filter(|_| element.tag == "article"))
                    .or_else(|| heading.and_then(|&h| doc.nodes[h].attr("id")));
                if let Some(anchor) = anchor.filter(|anchor| *anchor != "case-study-title") {
                    return if path == "/" { format!("/#{anchor}") } else { format!("{path}#{anchor}") };
                }
            }
            return path.clone();
        }
    }
    "(not rendered)".into()
}

pub fn render_confirm_list(root: &Path) -> Result<String, String> {
    let source_path = "src/content.rs";
    let source = fs::read_to_string(root.join(source_path)).map_err(|error| error.to_string())?;
    let assets = render::Assets {
        display_font: String::new(),
        body_font: String::new(),
        styles: site::STYLE_BUNDLES.iter().map(|(name, _)| (name.to_string(), String::new())).collect(),
        boot_script: String::new(),
    };
    let options = render::Options { build_month: c::LAST_TRACK_MONTH, linkedin_url: c::LINKEDIN_URL };
    let mut pages =
        vec![("/".to_string(), Document::parse(&render::render_page(&render::Page::Home, &assets, &options)))];
    for project in &c::PROJECTS {
        pages.push((
            project.href.to_string(),
            Document::parse(&render::render_page(&render::Page::CaseStudy(project), &assets, &options)),
        ));
    }

    let mut out = String::from(
        "# Confirm list\n\nGenerated from `src/content.rs`. Regenerate this file with `cargo run --release -- confirm-list --write`.\n\n## Copy marked for confirmation\n\n| Page | Exact copy | Source |\n| --- | --- | --- |\n",
    );
    for (line, sentence) in confirm_calls(&source) {
        out.push_str(&format!(
            "| {} | {} | {source_path}:{line} |\n",
            confirm_page(&pages, &sentence),
            markdown_cell(&sentence)
        ));
    }

    out.push_str("\n## Assumed skills\n\n| Page | Skill | Timeline row | Source |\n| --- | --- | --- | --- |\n");
    for skill in &c::SKILLS {
        for (row, used) in skill.used_in {
            if *used == c::Use::Assumed {
                let row = c::row(row);
                let line = line_of(&source, &format!("id: \"{}\"", skill.id));
                out.push_str(&format!(
                    "| /#record | {} | {} ({}) | {source_path}:{line} |\n",
                    skill.name, row.name, row.title
                ));
            }
        }
    }

    out.push_str("\n## Builds excerpts\n");
    for build in &c::BUILDS {
        let excerpt = &build.excerpt;
        let file = format!("web/excerpts/{}.txt", build.id);
        let switch_line = source
            .lines()
            .enumerate()
            .skip(line_of(&source, &format!("id: \"{}\"", build.id)))
            .find(|(_, line)| line.contains("show_excerpt:"))
            .map(|(index, _)| index + 1)
            .unwrap_or(0);
        let language = excerpt.language.to_lowercase();
        out.push_str(&format!(
            "\n### {}\n\nPage `/#{}`. File shown `{}`, lines {}–{}, kept in `{file}`.\nSwitch `show_excerpt: {}` at `{source_path}:{switch_line}`.\n\n```{language}\n{}\n```\n",
            build.name,
            build.id,
            excerpt.path,
            excerpt.first_line,
            excerpt.last_line,
            build.show_excerpt,
            excerpt.text.trim_end_matches('\n')
        ));
    }

    out.push_str("\n## Builds statuses\n\n| Page | Build | Status | Source |\n| --- | --- | --- | --- |\n");
    for build in &c::BUILDS {
        if let Some(("In use", _)) = build.status {
            let line = source
                .lines()
                .enumerate()
                .skip(line_of(&source, &format!("id: \"{}\"", build.id)))
                .find(|(_, line)| line.contains("status:"))
                .map(|(index, _)| index + 1)
                .unwrap_or(0);
            out.push_str(&format!("| /#{} | {} | In use | {source_path}:{line} |\n", build.id, build.name));
        }
    }

    let atlas = c::BUILDS.iter().find(|build| build.id == "session-atlas").unwrap();
    let builds_row = c::row("builds");
    out.push_str("\n## Session Atlas and the Builds timeline start\n\n| Page | Entry | Start | Source |\n| --- | --- | --- | --- |\n");
    out.push_str(&format!(
        "| /#session-atlas | Session Atlas | {} | {source_path}:{} |\n",
        atlas.started.unwrap_or(""),
        source
            .lines()
            .enumerate()
            .skip(line_of(&source, "id: \"session-atlas\""))
            .find(|(_, l)| l.contains("started:"))
            .map(|(i, _)| i + 1)
            .unwrap_or(0)
    ));
    out.push_str(&format!(
        "| /#record | Builds timeline | {} ({}) | {source_path}:{} |\n",
        builds_row.dates_text,
        builds_row.start,
        source
            .lines()
            .enumerate()
            .skip(line_of(&source, "id: \"builds\""))
            .find(|(_, l)| l.contains("start:"))
            .map(|(i, _)| i + 1)
            .unwrap_or(0)
    ));
    Ok(out)
}

pub fn confirm_list(root: &Path, write: bool) -> Result<(), String> {
    let path = root.join("docs/specs/confirm-list.md");
    let generated = render_confirm_list(root)?;
    if write {
        fs::write(&path, &generated).map_err(|error| error.to_string())?;
        println!("Wrote {}.", path.display());
        return Ok(());
    }
    let current = fs::read_to_string(&path).unwrap_or_default();
    if current != generated {
        return Err(
            "docs/specs/confirm-list.md is out of date. Run cargo run --release -- confirm-list --write.".into()
        );
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Binary assets (headless Chrome)

fn png_size(bytes: &[u8]) -> Option<(u32, u32)> {
    if bytes.len() < 24 || &bytes[1..4] != b"PNG" {
        return None;
    }
    let read = |at: usize| u32::from_be_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]);
    Some((read(16), read(20)))
}

fn file_url(path: &Path) -> String {
    format!("file://{}", path.display())
}

/// Regenerates the resume PDF or the share and touch icon PNGs into `out`.
pub fn regenerate_assets(root: &Path, kind: &str, out: &Path) -> Result<(), String> {
    let scratch = root.join("target/assets");
    fs::create_dir_all(&scratch).map_err(|error| error.to_string())?;
    fs::create_dir_all(out).map_err(|error| error.to_string())?;
    let chrome = tools::chrome();
    let headless = ["--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars"];
    let profile = format!("--user-data-dir={}", scratch.join("profile").display());
    if kind == "resume" {
        let source = fs::read_to_string(root.join("resume/resume-web.html")).map_err(|error| error.to_string())?;
        let page = scratch.join("resume.html");
        fs::write(&page, transform_resume_html(&source, c::LINKEDIN_URL)?).map_err(|error| error.to_string())?;
        let target = out.join("adi-patel-resume.pdf");
        run(
            Command::new(&chrome)
                .args(headless)
                .arg(&profile)
                .arg("--no-pdf-header-footer")
                .arg(format!("--print-to-pdf={}", target.display()))
                .arg(file_url(&page)),
            "google-chrome --print-to-pdf",
        )?;
        let info = tools::read_pdf(&target)?;
        if info.pages != 1 || !info.page_size.starts_with("612 x 792 pts") {
            return Err(format!("Expected one Letter page (612 x 792 pts), got {} of {}.", info.pages, info.page_size));
        }
        println!("Wrote {} (1 Letter page).", target.display());
        return Ok(());
    }

    // The share image: og/og.html with the name and role, fonts and tokens from web/.
    let og = fs::read_to_string(root.join("og/og.html")).map_err(|error| error.to_string())?;
    let page = root.join("og/.og-render.html");
    fs::write(
        &page,
        og.replace("{{NAME}}", &crate::html::text(c::SITE.name)).replace("{{ROLE}}", &crate::html::text(c::SITE.role)),
    )
    .map_err(|error| error.to_string())?;
    let og_target = out.join("og.png");
    let shot = |target: &Path, size: &str, url: &str| {
        run(
            Command::new(&chrome)
                .args(headless)
                .arg(&profile)
                .arg("--virtual-time-budget=5000")
                .arg(format!("--window-size={size}"))
                .arg(format!("--screenshot={}", target.display()))
                .arg(url),
            "google-chrome --screenshot",
        )
    };
    let result = shot(&og_target, "1200,630", &file_url(&page));
    let _ = fs::remove_file(&page);
    result?;
    let touch = scratch.join("touch.html");
    fs::write(
        &touch,
        format!(
            "<!doctype html><meta charset=\"utf-8\"><style>body{{margin:0}}img{{display:block}}</style><img src=\"{}\" width=\"180\" height=\"180\" alt=\"\">",
            file_url(&root.join("web/public/favicon.svg"))
        ),
    )
    .map_err(|error| error.to_string())?;
    let touch_target = out.join("apple-touch-icon.png");
    shot(&touch_target, "180,180", &file_url(&touch))?;
    for (target, width, height) in [(&og_target, 1200, 630), (&touch_target, 180, 180)] {
        let bytes = fs::read(target).map_err(|error| error.to_string())?;
        if png_size(&bytes) != Some((width, height)) || bytes.len() > 200 * 1024 {
            return Err(format!("{} is not {width} x {height} px within 200 KB.", target.display()));
        }
        println!("Wrote {} ({width} x {height} px, {} bytes).", target.display(), bytes.len());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn terms(list: &[&str]) -> Vec<Term> {
        list.iter()
            .map(|term| {
                let line = term_line(term);
                let parts: Vec<&str> = line.split(' ').collect();
                Term { hash: parts[0].into(), length: parts[1].parse().unwrap(), word: parts[2] == "b" }
            })
            .collect()
    }

    #[test]
    fn repository_scan_excludes_git_metadata_in_both_checkouts_and_worktrees() {
        let root = std::env::temp_dir().join(format!("portfolio-scan-{}", std::process::id()));
        let metadata = root.join(".git");
        fs::create_dir_all(&metadata).unwrap();
        let source = root.join("example.txt");
        fs::write(&source, "source").unwrap();
        fs::write(metadata.join("HEAD"), "metadata").unwrap();
        assert_eq!(repository_files(&root).unwrap(), std::slice::from_ref(&source));
        fs::remove_dir_all(&metadata).unwrap();
        fs::write(&metadata, "gitdir: metadata").unwrap();
        assert_eq!(repository_files(&root).unwrap(), [source]);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn confidential_terms_match_case_insensitively_on_word_boundaries() {
        let list = terms(&["acme", "x.example"]);
        assert_eq!(confidential_matches("Hello ACME team", &list).len(), 1);
        assert!(confidential_matches("acmes and preacme", &list).is_empty());
        assert_eq!(confidential_matches("see x.Example/path", &list).len(), 1);
        let address = ["10", "1", "2", "3"].join(".");
        assert_eq!(
            confidential_matches(&format!("host {address} here"), &[]),
            vec![format!("IPv4 address \"{address}\"")]
        );
        assert!(confidential_matches("version 1.2.3 and 127.0.0.1 and 0.0.0.0 and 1.2.3.4.5", &[]).is_empty());
    }

    #[test]
    fn copy_rules() {
        assert_eq!(third_person("This is his site"), Some("his".into()));
        assert_eq!(third_person("They shipped it. Their site."), None);
        assert_eq!(disallowed_character("a -> b"), Some("->".into()));
        assert_eq!(disallowed_character("plain text, with commas"), None);
    }

    #[test]
    fn css_declarations_know_their_context() {
        let css = "@media print{.a{color:black}}@font-face{src:url(\"/f.woff2\")}.b{color:var(--ink)}";
        let declarations = css_declarations(css);
        assert_eq!(declarations.len(), 3);
        assert!(declarations[0].2 && !declarations[0].3);
        assert!(declarations[1].3);
        let mut report = Report { failures: Vec::new() };
        let mut seen = HashSet::new();
        check_css(&mut report, "t", ".a{color:red}@media print{.b{color:black}}:root{--ink:#f3f7f9}", &mut seen);
        assert_eq!(report.failures, vec!["t: color \"red\" outside its palette token".to_string()]);
        assert!(seen.contains("--ink"));
    }

    #[test]
    fn pdf_text_normalization() {
        assert_eq!(normalize_pdf_text("full-\nstack and • bullets\n\n  here"), "full-stack and bullets here");
    }

    #[test]
    fn resume_linkedin_marker() {
        let source = "<p>A | <!-- LINKEDIN --><a href=\"{{LINKEDIN_URL}}\">LinkedIn</a> | <!-- /LINKEDIN -->B</p>";
        assert_eq!(transform_resume_html(source, "").unwrap(), "<p>A | B</p>");
        assert!(transform_resume_html(source, "https://x.test/?a&b").unwrap().contains("https://x.test/?a&amp;b"));
    }

    #[test]
    fn import_resolution() {
        assert_eq!(
            resolve("/_assets/js-1/models/approval/view.js", "../../kit.js").as_deref(),
            Some("/_assets/js-1/kit.js")
        );
        let imports = js_imports("import { a } from './a.js';\nconst v = import('./b.js');");
        assert_eq!(imports, vec![("./a.js".to_string(), false), ("./b.js".to_string(), true)]);
    }
}
