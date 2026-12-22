//! Build an independent archive. A new primary design cannot overwrite an edition's assets.
use crate::html::text;
use crate::render::{self, Assets};
use crate::site::{files_under, run};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::process::Command;

#[path = "../web/hall/editions.rs"]
mod manifest;

struct Edition {
    id: &'static str,
    title: &'static str,
    date: &'static str,
    model: &'static str,
    thesis: &'static str,
    palette: [&'static str; 4],
}

fn catalogue(root: &Path, editions: &[Edition]) -> Result<String, String> {
    let mut seen = HashSet::new();
    let mut group = "";
    let mut html = String::new();
    for edition in editions {
        let Edition { id, title, date, model, thesis, palette } = *edition;
        let valid_id = id
            .split('-')
            .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()));
        if !valid_id || !seen.insert(id) {
            return Err(format!("Invalid or duplicate Hall id: {id}"));
        }
        if [title, date, model, thesis].iter().any(|s| s.trim().is_empty())
            || !palette
                .iter()
                .all(|s| s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit()))
        {
            return Err(format!("Incomplete Hall metadata or invalid palette for {id}"));
        }
        let directory = root.join("editions").join(id);
        if !directory.join("index.html").is_file() {
            return Err(format!("Missing Hall entry: editions/{id}/index.html"));
        }
        if date != group {
            group = date;
            html.push_str(&format!("<h2>{}</h2>", text(date)));
        }
        let cover = if directory.join("cover.webp").is_file() {
            format!(r#"<img alt="" width="160" height="96" src="/hall/editions/{id}/cover.webp">"#)
        } else {
            let bars: String = palette
                .iter()
                .enumerate()
                .map(|(i, color)| format!(r#"<rect x="{}" width="5" height="12" fill="{color}"/>"#, i * 5))
                .collect();
            format!(r#"<svg aria-hidden="true" viewBox="0 0 20 12">{bars}</svg>"#)
        };
        html.push_str(&format!(
            r#"<a href="/hall/editions/{id}/" data-id="{id}" data-date="{}" data-model="{}" data-thesis="{}" data-palette="{}">{cover}<span>{}</span></a>"#,
            text(date), text(model), text(thesis), palette.join(" "), text(title)
        ));
    }
    if html.is_empty() {
        return Err("The Historical Hall needs at least one edition".into());
    }
    Ok(html)
}

pub fn build(root: &Path, out: &Path, assets: &Assets) -> Result<(), String> {
    let source = root.join("web/hall");
    let dest = out.join("hall");
    let catalogue = catalogue(&source, manifest::EDITIONS)?;
    for entry in fs::read_dir(source.join("editions")).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        if !manifest::EDITIONS.iter().any(|edition| edition.id == entry.file_name()) {
            return Err(format!("Unregistered Hall entry: {}", entry.path().display()));
        }
    }
    let io_error = |e: std::io::Error| format!("building Historical Hall: {e}");
    // The primary build has already installed the pinned compiler and cleaned the output tree.
    run(
        Command::new(root.join("node_modules/.bin/tsc"))
            .current_dir(root)
            .args(["-p", "web/hall", "--outDir"])
            .arg(&dest),
        "tsc (Historical Hall)",
    )?;
    for path in files_under(&source)? {
        let relative = path.strip_prefix(&source).unwrap();
        if relative == Path::new("tsconfig.json")
            || matches!(path.extension().and_then(|s| s.to_str()), Some("ts" | "rs"))
        {
            continue;
        }
        let target = dest.join(relative);
        fs::create_dir_all(target.parent().unwrap()).map_err(io_error)?;
        if relative == Path::new("index.html") {
            let page = fs::read_to_string(&path)
                .map_err(io_error)?
                .replace("{{base}}", assets.style("base"))
                .replace("{{boot}}", &assets.boot_script)
                .replace("<!-- navigation -->", &render::nav(false))
                .replace("<!-- catalogue -->", &catalogue);
            fs::write(target, page).map_err(io_error)?;
        } else {
            fs::copy(path, target).map_err(io_error)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_archive_and_rejects_duplicate_or_unsafe_entries() {
        let root = crate::site::project_root().join("web/hall");
        let all = manifest::EDITIONS;
        let html = catalogue(&root, all).unwrap();
        assert_eq!(html.matches("data-id=").count(), all.len());
        assert!(catalogue(&root, &[]).is_err());
        for id in ["../board", "two words", "missing-edition", all[0].id] {
            let entries = [Edition { id, ..all[0] }, Edition { ..all[0] }];
            assert!(catalogue(&root, &entries).is_err());
        }
    }
}
