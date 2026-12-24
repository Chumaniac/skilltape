use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;

use clap::Parser;

#[derive(Debug, Parser)]
#[command(name = "skilltape-console-api")]
struct Args {
    #[arg(long)]
    build_info: bool,
    #[arg(long, default_value = ".")]
    workspace: PathBuf,
    #[arg(long, default_value = "127.0.0.1")]
    bind: IpAddr,
    #[arg(long, default_value_t = 0)]
    port: u16,
    #[arg(long)]
    static_root: Option<PathBuf>,
    /// Desktop hosts own the write side of a private pipe. Stop even if the host crashes.
    #[arg(long)]
    exit_on_stdin_close: bool,
}

#[tokio::main]
async fn main() -> Result<(), skilltape_console_api::ServeError> {
    let args = Args::parse();
    if args.build_info {
        println!(
            "{}",
            skilltape_core::build_info::build_info(env!("CARGO_PKG_VERSION"))
        );
        return Ok(());
    }
    if args.exit_on_stdin_close {
        std::thread::spawn(|| {
            let _ = std::io::copy(&mut std::io::stdin().lock(), &mut std::io::sink());
            std::process::exit(0);
        });
    }
    skilltape_console_api::serve_with_static(
        &args.workspace,
        SocketAddr::new(args.bind, args.port),
        args.static_root.as_deref(),
    )
    .await
}
