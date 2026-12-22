//! The static file server (std::net). It replaces the Go server with the same behavior:
//! security headers on every response, GET and HEAD only, `www` and forwarded-HTTP redirects,
//! slash redirects for directory pages, precompressed siblings (Brotli, then gzip), cache rules
//! and one log line per request.

use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const CONTENT_SECURITY_POLICY: &str = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'";

const SECURITY_HEADERS: [(&str, &str); 6] = [
    ("Content-Security-Policy", CONTENT_SECURITY_POLICY),
    ("Strict-Transport-Security", "max-age=31536000"),
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "strict-origin-when-cross-origin"),
    ("Permissions-Policy", "camera=(), microphone=(), geolocation=()"),
    ("Vary", "Accept-Encoding"),
];

const IMMUTABLE_PREFIX: &str = "_assets/";
const MAX_HEADER_BYTES: usize = 64 * 1024;
const HEADER_TIMEOUT: Duration = Duration::from_secs(5);
const IDLE_TIMEOUT: Duration = Duration::from_secs(60);

/// `PORT` (default 8080) and `SITE_DIR` (default `/srv/site`).
pub fn server_config() -> (String, String) {
    let or = |name: &str, default: &str| match std::env::var(name) {
        Ok(value) if !value.is_empty() => value,
        _ => default.to_string(),
    };
    (or("PORT", "8080"), or("SITE_DIR", "/srv/site"))
}

/// `HOST:PORT`. An empty or unset `HOST` listens on every interface.
pub fn listen_address(port: &str) -> String {
    let host = std::env::var("HOST").unwrap_or_default();
    if host.contains(':') { format!("[{host}]:{port}") } else { format!("{host}:{port}") }
}

pub fn bind(address: &str) -> io::Result<TcpListener> {
    if let Some(port) = address.strip_prefix(':') {
        // All interfaces: IPv6 (dual stack on Linux), else IPv4.
        return TcpListener::bind(format!("[::]:{port}")).or_else(|_| TcpListener::bind(format!("0.0.0.0:{port}")));
    }
    let addresses: Vec<SocketAddr> = address.to_socket_addrs()?.collect();
    TcpListener::bind(&addresses[..])
}

pub struct Request {
    pub method: String,
    /// The request target as sent (origin form or absolute form).
    pub target: String,
    pub headers: Vec<(String, String)>,
}

impl Request {
    pub fn new(method: &str, target: &str) -> Self {
        Request { method: method.into(), target: target.into(), headers: Vec::new() }
    }

    pub fn header(mut self, name: &str, value: &str) -> Self {
        self.headers.push((name.into(), value.into()));
        self
    }

    fn values<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a str> + 'a {
        self.headers.iter().filter(move |(key, _)| key.eq_ignore_ascii_case(name)).map(|(_, value)| value.as_str())
    }

    fn first<'a>(&'a self, name: &'a str) -> Option<&'a str> {
        self.values(name).next()
    }
}

pub enum Body {
    Empty,
    Text(String),
    File(PathBuf),
}

pub struct Response {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Body,
    pub head: bool,
}

impl Response {
    pub fn header(&self, name: &str) -> &str {
        self.headers
            .iter()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
            .unwrap_or("")
    }

    fn set(&mut self, name: &str, value: impl Into<String>) {
        let value = value.into();
        match self.headers.iter_mut().find(|(key, _)| key.eq_ignore_ascii_case(name)) {
            Some(entry) => entry.1 = value,
            None => self.headers.push((name.to_string(), value)),
        }
    }

    /// The body bytes a GET would send (empty for HEAD).
    pub fn body_bytes(&self) -> Vec<u8> {
        if self.head {
            return Vec::new();
        }
        match &self.body {
            Body::Empty => Vec::new(),
            Body::Text(text) => text.as_bytes().to_vec(),
            Body::File(path) => std::fs::read(path).unwrap_or_default(),
        }
    }
}

pub fn status_text(status: u16) -> &'static str {
    match status {
        200 => "OK",
        301 => "Moved Permanently",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        408 => "Request Timeout",
        431 => "Request Header Fields Too Large",
        _ => "Internal Server Error",
    }
}

pub struct Site {
    root: PathBuf,
}

/// The parts of a request target, with Go's `net/url` semantics for paths.
struct Target {
    host: Option<String>,
    raw_path: String,
    path: String,
    raw_query: Option<String>,
}

fn parse_target(target: &str) -> Option<Target> {
    let mut host = None;
    let mut rest = target;
    for scheme in ["http://", "https://"] {
        if rest.len() >= scheme.len() && rest[..scheme.len()].eq_ignore_ascii_case(scheme) {
            let after = &rest[scheme.len()..];
            let end = after.find(['/', '?']).unwrap_or(after.len());
            host = Some(after[..end].to_string());
            rest = &after[end..];
            if !rest.starts_with('/') {
                rest = if rest.is_empty() { "/" } else { rest };
            }
        }
    }
    let (raw_path, raw_query) = match rest.split_once('?') {
        Some((path, query)) => (path.to_string(), Some(query.to_string())),
        None => (rest.to_string(), None),
    };
    let raw_path = if raw_path.is_empty() && host.is_some() { "/".to_string() } else { raw_path };
    let path = percent_decode(&raw_path)?;
    Some(Target { host, raw_path, path, raw_query })
}

fn percent_decode(raw: &str) -> Option<String> {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = raw.get(i + 1..i + 3)?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Go's `url.PathEscape`-style escaping for a path (`encodePath` mode).
fn escape_path(path: &str) -> String {
    let mut out = String::new();
    for byte in path.bytes() {
        let keep = byte.is_ascii_alphanumeric() || b"-_.~$&+,/:;=@".contains(&byte);
        if keep {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// The raw path when it is a valid encoding of the decoded path, else the escaped path.
fn escaped_path(raw: &str, path: &str) -> String {
    let valid = !raw.is_empty()
        && percent_decode(raw).as_deref() == Some(path)
        && raw.bytes().all(|b| b == b'%' || b.is_ascii_alphanumeric() || b"-_.~$&+,/:;=@!'()*[]".contains(&b));
    if valid { raw.to_string() } else { escape_path(path) }
}

/// `path.Clean` for absolute slash paths.
fn clean(path: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            _ => parts.push(part),
        }
    }
    format!("/{}", parts.join("/"))
}

fn content_type(extension: &str) -> &'static str {
    match extension {
        "vcf" => "text/vcard; charset=utf-8",
        "woff2" => "font/woff2",
        "pdf" => "application/pdf",
        "xml" => "application/xml; charset=utf-8",
        "txt" => "text/plain; charset=utf-8",
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "wasm" => "application/wasm",
        _ => "application/octet-stream",
    }
}

/// Accept-Encoding names mapped to whether their quality is acceptable (0 < q <= 1).
fn accepted_encodings<'a>(values: impl Iterator<Item = &'a str>) -> Vec<(String, bool)> {
    let mut accepted: Vec<(String, bool)> = Vec::new();
    for field in values {
        for item in field.split(',') {
            let (name, params) = item.split_once(';').unwrap_or((item, ""));
            let mut quality = 1.0;
            for param in params.split(';') {
                let (key, value) = param.split_once('=').unwrap_or((param, ""));
                if key.trim().eq_ignore_ascii_case("q") {
                    quality = value.trim().parse::<f64>().unwrap_or(0.0);
                    break;
                }
            }
            let name = name.trim().to_ascii_lowercase();
            let allowed = quality > 0.0 && quality <= 1.0;
            match accepted.iter_mut().find(|(key, _)| *key == name) {
                Some(entry) => entry.1 = allowed,
                None => accepted.push((name, allowed)),
            }
        }
    }
    accepted
}

impl Site {
    pub fn open(root: impl AsRef<Path>) -> io::Result<Site> {
        let root = root.as_ref().canonicalize()?;
        if !root.is_dir() {
            return Err(io::Error::new(io::ErrorKind::NotFound, "site directory is not a directory"));
        }
        Ok(Site { root })
    }

    /// A regular file inside the site root. Paths that leave the root, also through symlinks, are refused.
    fn regular(&self, name: &str) -> Option<(PathBuf, u64)> {
        let relative = Path::new(name);
        if relative.components().any(|part| !matches!(part, Component::Normal(_))) {
            return None;
        }
        let resolved = self.root.join(relative).canonicalize().ok()?;
        if !resolved.starts_with(&self.root) {
            return None;
        }
        let metadata = std::fs::metadata(&resolved).ok()?;
        metadata.is_file().then_some((resolved, metadata.len()))
    }

    pub fn handle(&self, request: &Request) -> Response {
        let mut response = base_response(request.method == "HEAD");
        self.serve(request, &mut response);
        response
    }

    fn serve(&self, request: &Request, response: &mut Response) {
        if request.method != "GET" && request.method != "HEAD" {
            response.set("Allow", "GET, HEAD");
            return write_text(response, 405);
        }
        let Some(target) = parse_target(&request.target) else {
            return write_text(response, 400);
        };

        let host_header = target.host.clone().or_else(|| request.first("Host").map(str::to_string)).unwrap_or_default();
        let host = split_host(&host_header).to_ascii_lowercase();
        let query = match &target.raw_query {
            Some(query) => format!("?{query}"),
            None => String::new(),
        };
        let escaped = escaped_path(&target.raw_path, &target.path);
        if host == "www.adipatel.me" {
            return redirect(response, format!("https://adipatel.me{escaped}{query}"));
        }
        let forwarded_http = request.first("X-Forwarded-Proto").is_some_and(|proto| proto.eq_ignore_ascii_case("http"));
        if forwarded_http && !host.ends_with(".run.app") {
            return redirect(response, format!("https://{host_header}{escaped}{query}"));
        }

        let request_path = &target.path;
        if !request_path.starts_with('/')
            || request_path.contains(['\\', '\0'])
            || format!("{request_path}/").contains("/../")
        {
            return self.not_found(request, response);
        }

        let clean_path = clean(request_path);
        let mut name = clean_path.trim_start_matches('/').to_string();
        let index = if name.is_empty() { "index.html".to_string() } else { format!("{name}/index.html") };
        if clean_path == "/" || request_path == "/hall" || request_path.ends_with('/') {
            name = index;
        } else if self.regular(&index).is_some() {
            let location = if clean_path == *request_path {
                format!("{escaped}/")
            } else {
                escape_path(&format!("{clean_path}/"))
            };
            return redirect(response, format!("{location}{query}"));
        }

        if !self.write_file(request, response, &name, 200) {
            self.not_found(request, response);
        }
    }

    fn not_found(&self, request: &Request, response: &mut Response) {
        if !self.write_file(request, response, "404.html", 404) {
            write_text(response, 404);
        }
    }

    fn write_file(&self, request: &Request, response: &mut Response, name: &str, status: u16) -> bool {
        let Some((mut path, mut size)) = self.regular(name) else {
            return false;
        };
        let accepted = accepted_encodings(request.values("Accept-Encoding"));
        for (encoding, extension) in [("br", ".br"), ("gzip", ".gz")] {
            let lookup = |key: &str| accepted.iter().find(|(name, _)| name == key).map(|(_, allowed)| *allowed);
            let allowed = lookup(encoding).unwrap_or_else(|| lookup("*").unwrap_or(false));
            if !allowed {
                continue;
            }
            if let Some((encoded, encoded_size)) = self.regular(&format!("{name}{extension}")) {
                path = encoded;
                size = encoded_size;
                response.set("Content-Encoding", encoding);
                break;
            }
        }

        let extension = Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        // Preview frames have an opaque origin. Only public archive assets need anonymous CORS.
        if name.starts_with("hall/") {
            if extension == "html" && name.starts_with("hall/editions/") {
                response.set(
                    "Content-Security-Policy",
                    CONTENT_SECURITY_POLICY.replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
                );
                response.set("X-Robots-Tag", "noindex");
            } else if extension != "html" {
                response.set("Access-Control-Allow-Origin", "*");
            }
        }
        response.set("Content-Type", content_type(&extension));
        response.set("Content-Length", size.to_string());
        let cache = if status == 404 || extension == "html" {
            "no-cache"
        } else if name.starts_with(IMMUTABLE_PREFIX) {
            "public, max-age=31536000, immutable"
        } else {
            "public, max-age=3600"
        };
        response.set("Cache-Control", cache);
        response.status = status;
        response.body = Body::File(path);
        true
    }
}

fn base_response(head: bool) -> Response {
    Response {
        status: 200,
        headers: SECURITY_HEADERS.iter().map(|(name, value)| (name.to_string(), value.to_string())).collect(),
        body: Body::Empty,
        head,
    }
}

fn split_host(host: &str) -> &str {
    if let Some(rest) = host.strip_prefix('[') {
        return rest.split(']').next().unwrap_or(rest);
    }
    match host.rsplit_once(':') {
        Some((name, port)) if !name.contains(':') && port.bytes().all(|b| b.is_ascii_digit()) => name,
        _ => host,
    }
}

fn redirect(response: &mut Response, location: String) {
    response.status = 301;
    response.set("Location", location);
    response.set("Content-Length", "0");
    response.body = Body::Empty;
}

fn write_text(response: &mut Response, status: u16) {
    let body = format!("{}\n", status_text(status));
    response.status = status;
    response.set("Cache-Control", "no-cache");
    response.set("Content-Type", "text/plain; charset=utf-8");
    response.set("Content-Length", body.len().to_string());
    response.body = Body::Text(body);
}

/// Go's `%q` for the logged path.
pub fn quote(value: &str) -> String {
    let mut out = String::from("\"");
    for c in value.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\t' => out.push_str("\\t"),
            '\r' => out.push_str("\\r"),
            c if c.is_control() => out.push_str(&format!("\\x{:02x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// The log line for a request: method, escaped path and status.
pub fn log_line(request: &Request, status: u16) -> String {
    let path = match parse_target(&request.target) {
        Some(target) => escaped_path(&target.raw_path, &target.path),
        None => request.target.split('?').next().unwrap_or("").to_string(),
    };
    format!("{} {} {status}", request.method, quote(&path))
}

pub fn http_date(now: SystemTime) -> String {
    let seconds = now.duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
    let days = seconds.div_euclid(86_400);
    let (year, month, day) = crate::tools::civil_from_days(days);
    let weekday = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"][days.rem_euclid(7) as usize];
    let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let rest = seconds.rem_euclid(86_400);
    format!(
        "{weekday}, {day:02} {} {year} {:02}:{:02}:{:02} GMT",
        months[(month - 1) as usize],
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

enum ReadError {
    Closed,
    Status(u16),
}

fn read_request(reader: &mut BufReader<TcpStream>, first: bool) -> Result<(Request, bool), ReadError> {
    let stream = reader.get_ref();
    let _ = stream.set_read_timeout(Some(if first { HEADER_TIMEOUT } else { IDLE_TIMEOUT }));
    let mut line = String::new();
    let mut total = 0;
    // Skip empty lines before a request line, as HTTP/1.1 allows.
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => return Err(ReadError::Closed),
            Ok(n) => total += n,
            Err(error) if matches!(error.kind(), io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut) => {
                return Err(if first { ReadError::Status(408) } else { ReadError::Closed });
            }
            Err(_) => return Err(ReadError::Closed),
        }
        if !line.trim().is_empty() {
            break;
        }
    }
    let _ = reader.get_ref().set_read_timeout(Some(HEADER_TIMEOUT));
    let request_line = line.trim_end().to_string();
    let mut parts = request_line.split(' ');
    let (Some(method), Some(target), Some(version), None) = (parts.next(), parts.next(), parts.next(), parts.next())
    else {
        return Err(ReadError::Status(400));
    };
    if !version.starts_with("HTTP/1.") || method.is_empty() || target.is_empty() {
        return Err(ReadError::Status(400));
    }
    let version = version.to_string();
    let mut request = Request::new(method, target);
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => return Err(ReadError::Closed),
            Ok(n) => total += n,
            Err(_) => return Err(ReadError::Status(408)),
        }
        if total > MAX_HEADER_BYTES {
            return Err(ReadError::Status(431));
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        let Some((name, value)) = trimmed.split_once(':') else {
            return Err(ReadError::Status(400));
        };
        request.headers.push((name.trim().to_string(), value.trim().to_string()));
    }
    let connection = request.first("Connection").unwrap_or("").to_ascii_lowercase();
    let has_body = request.first("Transfer-Encoding").is_some()
        || request.first("Content-Length").is_some_and(|length| length.trim() != "0");
    let keep_alive =
        if version == "HTTP/1.0" { connection.contains("keep-alive") } else { !connection.contains("close") };
    Ok((request, keep_alive && !has_body))
}

fn write_response(stream: &mut TcpStream, response: &Response, keep_alive: bool) -> io::Result<()> {
    let mut head = format!("HTTP/1.1 {} {}\r\n", response.status, status_text(response.status));
    for (name, value) in &response.headers {
        head.push_str(&format!("{name}: {value}\r\n"));
    }
    head.push_str(&format!("Date: {}\r\n", http_date(SystemTime::now())));
    if !keep_alive {
        head.push_str("Connection: close\r\n");
    }
    head.push_str("\r\n");
    stream.write_all(head.as_bytes())?;
    if response.head {
        return stream.flush();
    }
    match &response.body {
        Body::Empty => {}
        Body::Text(text) => stream.write_all(text.as_bytes())?,
        Body::File(path) => {
            let mut file = File::open(path)?;
            io::copy(&mut file, stream)?;
        }
    }
    stream.flush()
}

fn connection(site: &Site, stream: TcpStream) {
    let _ = stream.set_write_timeout(Some(IDLE_TIMEOUT));
    let _ = stream.set_nodelay(true);
    let Ok(read_half) = stream.try_clone() else { return };
    let mut reader = BufReader::new(read_half);
    let mut writer = stream;
    let mut first = true;
    loop {
        match read_request(&mut reader, first) {
            Ok((request, keep_alive)) => {
                let response = site.handle(&request);
                println!("{}", log_line(&request, response.status));
                if write_response(&mut writer, &response, keep_alive).is_err() || !keep_alive {
                    break;
                }
            }
            Err(ReadError::Closed) => break,
            Err(ReadError::Status(status)) => {
                let mut response = base_response(false);
                write_text(&mut response, status);
                let _ = write_response(&mut writer, &response, false);
                break;
            }
        }
        first = false;
    }
    // Drain anything left so the client sees an orderly close.
    let _ = reader.get_ref().set_read_timeout(Some(Duration::from_millis(50)));
    let _ = reader.read(&mut [0u8; 1024]);
}

/// Accepts connections forever, one thread per connection.
pub fn serve(listener: TcpListener, site: Site) -> io::Result<()> {
    let site = Arc::new(site);
    println!("Listening on port {}", listener.local_addr()?.port());
    for stream in listener.incoming() {
        let Ok(stream) = stream else { continue };
        let site = Arc::clone(&site);
        std::thread::spawn(move || connection(&site, stream));
    }
    Ok(())
}

/// Starts the server from `HOST`, `PORT` and `SITE_DIR`.
pub fn run_from_env() -> Result<(), String> {
    let (port, site_dir) = server_config();
    let site = Site::open(&site_dir).map_err(|error| format!("{site_dir}: {error}"))?;
    let listener = bind(&listen_address(&port)).map_err(|error| error.to_string())?;
    serve(listener, site).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests;
