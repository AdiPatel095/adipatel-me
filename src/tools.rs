//! Calls to system tools (`std::process::Command`) and small date helpers.
//! Every external program the project runs is called from here, except headless Chrome for the
//! binary assets (`checks::regenerate_assets`). `APPLICATION_MAP.md` lists them all.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::site::run;

/// `tsc -p tsconfig.json`. Runs `npm ci --ignore-scripts` first when the pinned compiler is missing.
pub fn compile_typescript(root: &Path, out_dir: &Path) -> Result<(), String> {
    let tsc = root.join("node_modules/.bin/tsc");
    if !tsc.exists() {
        eprintln!("Installing the pinned TypeScript compiler (npm ci).");
        run(
            Command::new("npm").args(["ci", "--ignore-scripts", "--no-audit", "--no-fund"]).current_dir(root),
            "npm ci",
        )?;
    }
    if out_dir.exists() {
        std::fs::remove_dir_all(out_dir).map_err(|error| error.to_string())?;
    }
    run(Command::new(&tsc).args(["-p", "tsconfig.json"]).current_dir(root), "tsc")?;
    Ok(())
}

/// Compiles the tests in `web/tests` (strict, like the site) and returns the compiled test files:
/// the unit tests, or the browser tests in `web/tests/browser`.
fn compile_web_tests(root: &Path, browser: bool) -> Result<Vec<PathBuf>, String> {
    let tsc = root.join("node_modules/.bin/tsc");
    if !tsc.exists() {
        run(
            Command::new("npm").args(["ci", "--ignore-scripts", "--no-audit", "--no-fund"]).current_dir(root),
            "npm ci",
        )?;
    }
    let out = root.join("target/web-tests");
    if out.exists() {
        std::fs::remove_dir_all(&out).map_err(|error| error.to_string())?;
    }
    run(Command::new(&tsc).args(["-p", "web/tests/tsconfig.json"]).current_dir(root), "tsc (tests)")?;
    let tests = crate::site::files_under(&out.join("tests"))?
        .into_iter()
        .filter(|path| {
            let path = path.to_string_lossy();
            path.ends_with(".test.js") && path.contains("/browser/") == browser
        })
        .collect();
    Ok(tests)
}

/// Runs the browser-side unit tests (model rules, clipboard action) with `node --test`.
pub fn run_web_tests(root: &Path) -> Result<String, String> {
    let tests = compile_web_tests(root, false)?;
    let output = run(Command::new("node").arg("--test").args(&tests).current_dir(root), "node --test")?;
    Ok(String::from_utf8_lossy(&output).into_owned())
}

/// Runs the browser tests with `node --test` against `base_url`; they drive headless Chrome.
pub fn run_browser_tests(root: &Path, base_url: &str) -> Result<(), String> {
    let tests = compile_web_tests(root, true)?;
    let status = Command::new("node")
        .args(["--test", "--test-concurrency=1"])
        .args(&tests)
        .env("BASE_URL", base_url)
        .env("CHROME", chrome())
        .current_dir(root)
        .status()
        .map_err(|error| format!("node --test: {error}"))?;
    if status.success() { Ok(()) } else { Err("browser tests failed".into()) }
}

pub fn has_brotli() -> bool {
    Command::new("brotli")
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

/// Writes `<file>.gz` (`gzip -9 -n`) and, when available, `<file>.br` (`brotli -q 11`).
pub fn compress(path: &Path, brotli: bool) -> Result<(), String> {
    let gz = run(Command::new("gzip").args(["-9", "-n", "-c"]).arg(path), "gzip")?;
    std::fs::write(format!("{}.gz", path.display()), gz).map_err(|error| error.to_string())?;
    if brotli {
        let br = run(Command::new("brotli").args(["-q", "11", "-c"]).arg(path), "brotli")?;
        std::fs::write(format!("{}.br", path.display()), br).map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Size of the bytes after `gzip -9 -n`.
pub fn gzip_size(bytes: &[u8]) -> Result<usize, String> {
    use std::io::Write;
    let mut child = Command::new("gzip")
        .args(["-9", "-n", "-c"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|error| format!("gzip: {error}"))?;
    let mut stdin = child.stdin.take().unwrap();
    let data = bytes.to_vec();
    let writer = std::thread::spawn(move || stdin.write_all(&data));
    let output = child.wait_with_output().map_err(|error| error.to_string())?;
    writer.join().map_err(|_| "gzip writer panicked".to_string())?.map_err(|error| error.to_string())?;
    Ok(output.stdout.len())
}

/// Text of a PDF (`pdftotext -raw`, which keeps line-end hyphens), with the page count and size from `pdfinfo`.
pub struct PdfInfo {
    pub text: String,
    pub pages: u32,
    pub page_size: String,
    pub links: Vec<String>,
}

pub fn read_pdf(path: &Path) -> Result<PdfInfo, String> {
    let text = run(Command::new("pdftotext").arg("-raw").arg(path).arg("-"), "pdftotext")?;
    let info = String::from_utf8_lossy(&run(Command::new("pdfinfo").arg(path), "pdfinfo")?).into_owned();
    let field = |name: &str| {
        info.lines().find_map(|line| line.strip_prefix(name).map(|rest| rest.trim().to_string())).unwrap_or_default()
    };
    let pages = field("Pages:").parse().unwrap_or(0);
    let page_size = field("Page size:");
    // Link targets sit in the PDF as `/URI (...)` entries; Chromium writes them uncompressed.
    let bytes = std::fs::read(path).map_err(|error| error.to_string())?;
    let raw = String::from_utf8_lossy(&bytes);
    let mut links = Vec::new();
    let mut rest = raw.as_ref();
    while let Some(start) = rest.find("/URI (") {
        let after = &rest[start + 6..];
        let end = after.find(')').unwrap_or(after.len());
        links.push(after[..end].to_string());
        rest = &after[end..];
    }
    Ok(PdfInfo { text: String::from_utf8_lossy(&text).into_owned(), pages, page_size, links })
}

/// Headless Chrome (`google-chrome`, or `CHROME` when set).
pub fn chrome() -> String {
    std::env::var("CHROME").unwrap_or_else(|_| "google-chrome".to_string())
}

// ---------------------------------------------------------------------------------------------
// Dates in New York (US Eastern rules: DST from the second Sunday of March, 2:00 local, to the
// first Sunday of November, 2:00 local).

/// Days since 1970-01-01 for a civil date.
pub fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

/// Civil date for days since 1970-01-01.
pub fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719468;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(month <= 2), month, day)
}

fn nth_sunday(year: i64, month: i64, n: i64) -> i64 {
    let first = days_from_civil(year, month, 1);
    let weekday = (first + 4).rem_euclid(7); // 0 = Sunday; 1970-01-01 was a Thursday.
    first + (7 - weekday) % 7 + (n - 1) * 7
}

/// Offset from UTC in seconds for New York at a UTC instant.
pub fn new_york_offset(utc_seconds: i64) -> i64 {
    let (year, _, _) = civil_from_days(utc_seconds.div_euclid(86_400));
    let start = nth_sunday(year, 3, 2) * 86_400 + 7 * 3600; // 2:00 EST is 7:00 UTC.
    let end = nth_sunday(year, 11, 1) * 86_400 + 6 * 3600; // 2:00 EDT is 6:00 UTC.
    if (start..end).contains(&utc_seconds) { -4 * 3600 } else { -5 * 3600 }
}

pub fn new_york_month(now: SystemTime) -> String {
    let utc = now.duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let local = utc + new_york_offset(utc);
    let (year, month, _) = civil_from_days(local.div_euclid(86_400));
    format!("{year:04}-{month:02}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn at(year: i64, month: i64, day: i64, hour: i64) -> SystemTime {
        UNIX_EPOCH + Duration::from_secs((days_from_civil(year, month, day) * 86_400 + hour * 3600) as u64)
    }

    #[test]
    fn civil_round_trip() {
        for days in [-1, 0, 1, 19_000, 20_786] {
            let (y, m, d) = civil_from_days(days);
            assert_eq!(days_from_civil(y, m, d), days);
        }
        assert_eq!(civil_from_days(0), (1970, 1, 1));
    }

    #[test]
    fn month_in_new_york() {
        // 03:00 UTC on Dec 1 is still Nov 30 in New York (EST).
        assert_eq!(new_york_month(at(2026, 12, 1, 3)), "2026-11");
        assert_eq!(new_york_month(at(2026, 12, 1, 6)), "2026-12");
        // 03:30 UTC on Aug 1 is Jul 31, 11:30 PM EDT.
        assert_eq!(new_york_month(at(2026, 8, 1, 3)), "2026-07");
        assert_eq!(new_york_month(at(2026, 8, 1, 4)), "2026-08");
    }

    #[test]
    fn daylight_saving_boundaries() {
        // 2026: DST runs from Mar 8 to Nov 1.
        let seconds = |t: SystemTime| t.duration_since(UNIX_EPOCH).unwrap().as_secs() as i64;
        assert_eq!(new_york_offset(seconds(at(2026, 3, 8, 6))), -5 * 3600);
        assert_eq!(new_york_offset(seconds(at(2026, 3, 8, 7))), -4 * 3600);
        assert_eq!(new_york_offset(seconds(at(2026, 11, 1, 5))), -4 * 3600);
        assert_eq!(new_york_offset(seconds(at(2026, 11, 1, 6))), -5 * 3600);
    }
}
