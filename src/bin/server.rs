//! The production server: serves `SITE_DIR` (default `/srv/site`) on `HOST:PORT`
//! (default every interface, port 8080). The container runs this binary.

fn main() {
    if let Err(error) = adipatel_me::server::run_from_env() {
        eprintln!("{error}");
        std::process::exit(1);
    }
}
