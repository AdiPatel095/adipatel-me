//! Ported from the Go server's handler tests.

use super::*;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};

static COUNTER: AtomicU32 = AtomicU32::new(0);
static ENV: Mutex<()> = Mutex::new(());

struct TempDir(PathBuf);

impl TempDir {
    fn new() -> TempDir {
        let path = std::env::temp_dir().join(format!(
            "adipatel-server-test-{}-{}",
            std::process::id(),
            COUNTER.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = std::fs::remove_dir_all(&path);
        std::fs::create_dir_all(&path).unwrap();
        TempDir(path)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = make_writable(&self.0);
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn make_writable(path: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755))
}

fn new_test_site(files: &[(&str, &str)]) -> (Site, TempDir) {
    let dir = TempDir::new();
    for (name, body) in files {
        let path = dir.0.join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, body).unwrap();
    }
    (Site::open(&dir.0).unwrap(), dir)
}

fn check_headers(response: &Response, want: &[(&str, &str)]) {
    for (name, value) in want {
        assert_eq!(response.header(name), *value, "header {name}");
    }
}

fn request_site(site: &Site, request: Request, status: u16, body: &str) -> Response {
    let response = site.handle(&request);
    assert_eq!(
        (response.status, String::from_utf8(response.body_bytes()).unwrap()),
        (status, body.to_string()),
        "{} {}",
        request.method,
        request.target
    );
    check_headers(
        &response,
        &[
            ("Content-Security-Policy", CONTENT_SECURITY_POLICY),
            ("Strict-Transport-Security", "max-age=31536000"),
            ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "strict-origin-when-cross-origin"),
            ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"),
            ("Vary", "Accept-Encoding"),
        ],
    );
    response
}

fn get(path: &str) -> Request {
    Request::new("GET", path).header("Host", "example.com")
}

#[test]
fn server_config_defaults_and_overrides() {
    let _lock = ENV.lock().unwrap();
    unsafe {
        std::env::set_var("PORT", "");
        std::env::set_var("SITE_DIR", "");
    }
    assert_eq!(server_config(), ("8080".to_string(), "/srv/site".to_string()));
    unsafe {
        std::env::set_var("PORT", "9000");
        std::env::set_var("SITE_DIR", "/custom/site");
    }
    assert_eq!(server_config(), ("9000".to_string(), "/custom/site".to_string()));
    unsafe {
        std::env::remove_var("PORT");
        std::env::remove_var("SITE_DIR");
    }
}

#[test]
fn listen_addresses() {
    let _lock = ENV.lock().unwrap();
    let cases: [(Option<&str>, &str, &str); 5] = [
        (None, "8080", ":8080"),
        (None, "9000", ":9000"),
        (Some(""), "8080", ":8080"),
        (Some(""), "9000", ":9000"),
        (Some("127.0.0.1"), "9000", "127.0.0.1:9000"),
    ];
    for (host, port, want) in cases {
        unsafe {
            match host {
                Some(host) => std::env::set_var("HOST", host),
                None => std::env::remove_var("HOST"),
            }
        }
        assert_eq!(listen_address(port), want);
    }
    unsafe { std::env::remove_var("HOST") };
}

#[test]
fn listens_on_loopback() {
    let listener = bind("127.0.0.1:0").unwrap();
    assert_eq!(listener.local_addr().unwrap().ip().to_string(), "127.0.0.1");
}

#[test]
fn redirects() {
    let (site, _dir) = new_test_site(&[("work/example/index.html", "Case study")]);
    let cases = [
        ("WWW.Adipatel.Me:8080", "https", "/a%20b?x=a%2Fb&flag", "https://adipatel.me/a%20b?x=a%2Fb&flag"),
        ("www.adipatel.me", "http", "/", "https://adipatel.me/"),
        ("adipatel.me", "http", "/work/example?view=1", "https://adipatel.me/work/example?view=1"),
        ("localhost:8080", "http", "/?", "https://localhost:8080/?"),
        ("adipatel.me", "https", "/work/example?view=1", "/work/example/?view=1"),
        ("adipatel.me", "https", "//work/./example", "/work/example/"),
    ];
    for (host, proto, path, location) in cases {
        let request = Request::new("GET", path).header("Host", host).header("X-Forwarded-Proto", proto);
        let response = request_site(&site, request, 301, "");
        check_headers(&response, &[("Location", location), ("Content-Length", "0")]);
    }
}

#[test]
fn cloud_run_host_serves_normally() {
    let (site, _dir) = new_test_site(&[("index.html", "Home")]);
    let request = Request::new("GET", "http://ADIPATEL-ME-abc.a.RUN.APP:8080/").header("X-Forwarded-Proto", "http");
    let response = request_site(&site, request, 200, "Home");
    check_headers(&response, &[("Location", ""), ("Cache-Control", "no-cache")]);
}

#[test]
fn file_types_and_cache_headers() {
    let (site, _dir) = new_test_site(&[
        ("index.html", "body"),
        ("work/example/index.html", "body"),
        ("_assets/hash.woff2", "body"),
        ("adi-patel.vcf", "body"),
        ("adi-patel-resume.pdf", "body"),
        ("sitemap.xml", "body"),
        ("robots.txt", "body"),
        ("unknown.extension", "body"),
    ]);
    let cases = [
        ("/", "text/html; charset=utf-8", "no-cache"),
        ("/work/example/", "text/html; charset=utf-8", "no-cache"),
        ("/_assets/hash.woff2", "font/woff2", "public, max-age=31536000, immutable"),
        ("/adi-patel.vcf", "text/vcard; charset=utf-8", "public, max-age=3600"),
        ("/adi-patel-resume.pdf", "application/pdf", "public, max-age=3600"),
        ("/sitemap.xml", "application/xml; charset=utf-8", "public, max-age=3600"),
        ("/robots.txt", "text/plain; charset=utf-8", "public, max-age=3600"),
        ("/unknown.extension", "application/octet-stream", "public, max-age=3600"),
    ];
    for (path, content_type, cache) in cases {
        let response = request_site(&site, get(path), 200, "body");
        check_headers(&response, &[("Content-Type", content_type), ("Cache-Control", cache), ("Content-Length", "4")]);
    }
}

#[test]
fn content_negotiation() {
    let (site, _dir) = new_test_site(&[
        ("index.html", "Uncompressed"),
        ("index.html.br", "Brotli"),
        ("index.html.gz", "Gzip"),
        ("noscript.css", "body"),
        ("noscript.css.gz", "Gzip CSS"),
    ]);
    let cases = [
        ("/", "", "", "Uncompressed", "text/html; charset=utf-8"),
        ("/", "gzip, br", "br", "Brotli", "text/html; charset=utf-8"),
        ("/", "gzip", "gzip", "Gzip", "text/html; charset=utf-8"),
        ("/", "br;q=0, *;q=0.5", "gzip", "Gzip", "text/html; charset=utf-8"),
        ("/", "BR; q=0.5, gzip", "br", "Brotli", "text/html; charset=utf-8"),
        ("/", "br;q=0, gzip;q=0", "", "Uncompressed", "text/html; charset=utf-8"),
        ("/noscript.css", "br, gzip", "gzip", "Gzip CSS", "text/css; charset=utf-8"),
        ("/noscript.css", "br", "", "body", "text/css; charset=utf-8"),
    ];
    for (path, accept, encoding, body, content_type) in cases {
        for method in ["GET", "HEAD"] {
            let mut request = Request::new(method, path).header("Host", "example.com");
            if !accept.is_empty() {
                request = request.header("Accept-Encoding", accept);
            }
            let expected = if method == "HEAD" { "" } else { body };
            let response = request_site(&site, request, 200, expected);
            check_headers(
                &response,
                &[
                    ("Content-Length", &body.len().to_string()),
                    ("Content-Encoding", encoding),
                    ("Content-Type", content_type),
                ],
            );
        }
    }
}

#[test]
fn not_found() {
    let (site, _dir) = new_test_site(&[
        ("404.html", "Nothing at this address"),
        ("404.html.br", "Compressed 404"),
        ("folder/file.txt", "File"),
    ]);
    for path in ["/nope", "/_assets/nope", "/folder", "/folder/", "/folder/file.txt/"] {
        let response = request_site(&site, get(path), 404, "Nothing at this address");
        check_headers(
            &response,
            &[("Content-Type", "text/html; charset=utf-8"), ("Cache-Control", "no-cache"), ("Content-Length", "23")],
        );
    }
    let request = Request::new("HEAD", "/nope").header("Accept-Encoding", "br");
    let response = request_site(&site, request, 404, "");
    check_headers(&response, &[("Content-Encoding", "br"), ("Content-Length", "14"), ("Cache-Control", "no-cache")]);
}

#[test]
fn not_found_without_page() {
    let (site, _dir) = new_test_site(&[]);
    for method in ["GET", "HEAD"] {
        let body = if method == "HEAD" { "" } else { "Not Found\n" };
        let response = request_site(&site, Request::new(method, "/nope"), 404, body);
        check_headers(
            &response,
            &[("Content-Type", "text/plain; charset=utf-8"), ("Cache-Control", "no-cache"), ("Content-Length", "10")],
        );
    }
}

#[test]
fn rejects_other_methods() {
    let (site, _dir) = new_test_site(&[]);
    for method in ["POST", "OPTIONS", "PUT", "DELETE"] {
        let request = Request::new(method, "http://www.adipatel.me/");
        let response = request_site(&site, request, 405, "Method Not Allowed\n");
        check_headers(&response, &[("Allow", "GET, HEAD"), ("Location", "")]);
    }
}

#[test]
fn paths_stay_within_site() {
    let (site, dir) = new_test_site(&[("index.html", "Home"), ("file..txt", "File")]);
    let outside = TempDir::new();
    std::os::unix::fs::symlink(&outside.0, dir.0.join("outside")).unwrap();
    std::fs::write(outside.0.join("file.txt"), "Outside").unwrap();
    for path in
        ["/folder/../index.html", "/folder/%2e%2e/index.html", "/folder/%2e%2e%2findex.html", "/outside/file.txt"]
    {
        request_site(&site, get(path), 404, "Not Found\n");
    }
    request_site(&site, get("/file..txt"), 200, "File");
}

#[test]
fn traversal_never_leaves_the_root() {
    let (site, dir) = new_test_site(&[("404.html", "Board 404")]);
    std::fs::write(dir.0.parent().unwrap().join("outside.html"), "Outside").ok();
    for path in ["/../outside.html", "/%2e%2e/outside.html", "/a/%2e%2e/%2e%2e/outside.html"] {
        request_site(&site, get(path), 404, "Board 404");
    }
}

#[test]
fn logs_method_path_and_status() {
    assert_eq!(log_line(&get("/"), 200), "GET \"/\" 200");
    assert_eq!(log_line(&get("/nope?query=1"), 404), "GET \"/nope\" 404");
    assert_eq!(log_line(&get("/a%20b"), 404), "GET \"/a%20b\" 404");
}

#[test]
fn read_only_site() {
    use std::os::unix::fs::PermissionsExt;
    let (site, dir) = new_test_site(&[("index.html", "Home")]);
    std::fs::set_permissions(dir.0.join("index.html"), std::fs::Permissions::from_mode(0o444)).unwrap();
    std::fs::set_permissions(&dir.0, std::fs::Permissions::from_mode(0o555)).unwrap();
    request_site(&site, get("/"), 200, "Home");
    request_site(&site, get("/nope"), 404, "Not Found\n");
}

#[test]
fn malformed_escapes_are_bad_requests() {
    let (site, _dir) = new_test_site(&[("index.html", "Home")]);
    request_site(&site, get("/%zz"), 400, "Bad Request\n");
}

#[test]
fn dates_are_rfc_1123() {
    assert_eq!(http_date(UNIX_EPOCH), "Thu, 01 Jan 1970 00:00:00 GMT");
    assert_eq!(http_date(UNIX_EPOCH + Duration::from_secs(1_795_000_000)), "Wed, 18 Nov 2026 11:06:40 GMT");
}

/// End to end over TCP: keep-alive, HEAD, a redirect and the request log format.
#[test]
fn serves_over_tcp() {
    let (site, _dir) = new_test_site(&[("index.html", "Home"), ("work/example/index.html", "Case")]);
    let listener = bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    std::thread::spawn(move || serve(listener, site));

    let mut stream = TcpStream::connect(address).unwrap();
    stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    stream
        .write_all(b"GET / HTTP/1.1\r\nHost: localhost\r\n\r\nGET /work/example HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .unwrap();
    let mut text = String::new();
    stream.read_to_string(&mut text).unwrap();
    assert!(text.starts_with("HTTP/1.1 200 OK\r\n"), "{text}");
    assert!(text.contains("\r\nContent-Length: 4\r\n"));
    assert!(text.contains("\r\n\r\nHomeHTTP/1.1 301 Moved Permanently\r\n"), "{text}");
    assert!(text.contains("\r\nLocation: /work/example/\r\n"));
    assert!(text.contains("\r\nConnection: close\r\n"));

    let mut stream = TcpStream::connect(address).unwrap();
    stream.write_all(b"BROKEN\r\n\r\n").unwrap();
    let mut text = String::new();
    stream.read_to_string(&mut text).unwrap();
    assert!(text.starts_with("HTTP/1.1 400 Bad Request\r\n"), "{text}");
    assert!(text.contains(CONTENT_SECURITY_POLICY));
}

#[test]
fn only_archived_pages_can_be_framed_by_this_site() {
    let (site, _dir) = new_test_site(&[
        ("hall/index.html", "archive"),
        ("hall/editions/test/index.html", "test"),
        ("hall/editions/test/app.js", "code"),
        ("hall/fonts/test.woff2", "font"),
        ("index.html", "home"),
        ("404.html", "missing"),
    ]);
    let page = site.handle(&get("/hall/editions/test/"));
    assert_eq!(page.status, 200);
    assert_eq!(
        page.header("Content-Security-Policy"),
        CONTENT_SECURITY_POLICY.replace("frame-ancestors 'none'", "frame-ancestors 'self'")
    );
    assert_eq!(page.header("Access-Control-Allow-Origin"), "");
    assert_eq!(page.header("X-Robots-Tag"), "noindex");
    for path in ["/hall/editions/test/app.js", "/hall/fonts/test.woff2"] {
        assert_eq!(site.handle(&get(path)).header("Access-Control-Allow-Origin"), "*");
    }
    for path in ["/", "/hall/", "/hall/editions/missing/"] {
        let response = site.handle(&get(path));
        assert_eq!(response.header("Content-Security-Policy"), CONTENT_SECURITY_POLICY);
        assert_eq!(response.header("Access-Control-Allow-Origin"), "");
    }
    assert_eq!(site.handle(&get("/hall")).header("Location"), "/hall/");
}
