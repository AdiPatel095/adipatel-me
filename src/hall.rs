//! Build an independent archive. A new primary design cannot overwrite an edition's assets.
use crate::html::text;
use crate::site::{files_under, run};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::process::Command;

#[path = "../web/hall/editions.rs"]
mod manifest;

#[derive(Clone, Copy)]
struct Edition<'a> {
    id: &'a str,
    title: &'a str,
    date: &'a str,
    model: &'a str,
    thesis: &'a str,
    palette: [&'a str; 4],
}

fn catalogue(root: &Path, editions: &[Edition<'_>]) -> Result<String, String> {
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

// Generated editions carry their own metadata, so simultaneous pushes add
// separate folders and never need to merge edits to the curated manifest.
fn snapshot<'a>(id: &'a str, contents: &'a str) -> Result<Edition<'a>, String> {
    let fields: Vec<_> = contents.lines().collect();
    let [timestamp, revision, design, title, date, model, thesis, colors] = fields.as_slice() else {
        return Err(format!("Incomplete archive metadata for {id}"));
    };
    let hex = |s: &str, width| s.len() == width && s.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase());
    if !hex(revision, 40)
        || !hex(design, 64)
        || id != format!("preserved-{}", &design[..20])
        || timestamp.replace(|c: char| c.is_ascii_digit(), "0") != "0000-00-00T00:00:00.000Z"
    {
        return Err(format!("Invalid archive provenance for {id}"));
    }
    let palette = colors
        .split_whitespace()
        .collect::<Vec<_>>()
        .try_into()
        .map_err(|_| format!("Invalid archive palette for {id}"))?;
    Ok(Edition { id, title, date, model, thesis, palette })
}

fn collection(source: &Path, curated: &[Edition<'_>]) -> Result<String, String> {
    let mut preserved = Vec::new();
    for entry in fs::read_dir(source.join("editions")).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let id = entry.file_name().to_string_lossy().into_owned();
        if id.starts_with("preserved-") {
            let contents = fs::read_to_string(entry.path().join("archive.txt"))
                .map_err(|e| format!("Missing metadata for {id}: {e}"))?;
            if !entry.path().join("cover.webp").is_file() {
                return Err(format!("Missing cover for {id}"));
            }
            preserved.push((id, contents));
        } else if !curated.iter().any(|edition| edition.id == id) {
            return Err(format!("Unregistered Hall entry: {id}"));
        }
    }
    // The first field is the UTC timestamp of the outgoing revision.
    preserved.sort_by(|a, b| b.1.cmp(&a.1));
    let mut entries = preserved.iter().map(|(id, data)| snapshot(id, data)).collect::<Result<Vec<_>, _>>()?;
    entries.extend_from_slice(curated);
    catalogue(source, &entries)
}

pub fn build(root: &Path, out: &Path) -> Result<(), String> {
    let source = root.join("web/hall");
    let dest = out.join("hall");
    let catalogue = collection(&source, manifest::EDITIONS)?;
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
            || (relative.to_string_lossy().starts_with("editions/preserved-")
                && relative.file_name().is_some_and(|name| name == "archive.txt"))
            || matches!(path.extension().and_then(|s| s.to_str()), Some("ts" | "rs"))
        {
            continue;
        }
        let target = dest.join(relative);
        fs::create_dir_all(target.parent().unwrap()).map_err(io_error)?;
        if relative == Path::new("index.html") {
            let page = fs::read_to_string(&path).map_err(io_error)?.replace("<!-- catalogue -->", &catalogue);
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

    fn sample(month: &str, key: &str) -> String {
        let revision = "a".repeat(40);
        let digest = key.repeat(64);
        format!(
            "2026-{month}-05T02:40:06.000Z\n{revision}\n{digest}\nDesign & {key}\nMonth\nUnrecorded\nDescription\n#123456 #ffffff #000000 #abcdef\n"
        )
    }

    #[test]
    fn preserved_ids_must_match_the_design_and_have_provenance() {
        let id = format!("preserved-{}", "a".repeat(20));
        let valid = sample("10", "a");
        assert!(snapshot(&id, &valid).is_ok());
        for data in [
            sample("10", "b"),
            valid.replace("2026-", "year-"),
            valid.replace("Unrecorded\n", ""),
            valid.replace(&"a".repeat(40), "unknown"),
            valid.replace(" #abcdef", ""),
        ] {
            assert!(snapshot(&id, &data).is_err());
        }
    }

    #[test]
    fn newest_snapshot_leads_without_replacing_the_original_catalogue() {
        let root = std::env::temp_dir().join(format!("hall-test-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let curated = &manifest::EDITIONS[..1];
        let create = |id: &str| {
            let dir = root.join("editions").join(id);
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join("index.html"), "").unwrap();
            dir
        };
        create(curated[0].id);
        for (month, key) in [("07", "a"), ("12", "b")] {
            let dir = create(&format!("preserved-{}", key.repeat(20)));
            assert!(collection(&root, curated).is_err());
            fs::write(dir.join("archive.txt"), sample(month, key)).unwrap();
            assert!(collection(&root, curated).is_err());
            fs::write(dir.join("cover.webp"), "").unwrap();
        }
        let html = collection(&root, curated).unwrap();
        assert_eq!(html.matches("data-id=").count(), 3);
        let first = html.find("Design &amp; b").unwrap();
        let second = html.find("Design &amp; a").unwrap();
        assert!(first < second && second < html.find(curated[0].id).unwrap());
        create("unknown");
        assert!(collection(&root, curated).is_err());
        fs::remove_dir_all(root).unwrap();
    }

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
