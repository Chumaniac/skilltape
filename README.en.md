<img src="apps/skilltape-console/src/assets/skilltape.svg" width="56" height="56" alt="" />

# SkillTape

[中文](README.md) · [All projects](https://chumaniac.github.io/Chumaniac/)

[![Build](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-555)](LICENSE)

Turn a real local workflow into a reviewable Agent Skill you can replay and verify before you share it.

**Beta** · [Release notes](https://github.com/Chumaniac/skilltape/releases/tag/v0.6.5)

**[Compare two logs](https://chumaniac.github.io/skilltape/#compare)** · [Try the inventory example](https://chumaniac.github.io/skilltape/#inventory) · [Record a command locally](docs/guides/quickstart.md)

Select **编辑原文** (Edit text), paste both logs, then select **对比输出** (Compare output). Use Back and Forward to switch between the log and inventory tools without losing edits. Text stays on the page. Share the line numbers of matching changes without including log text or search terms. Jump to a change using the original line number in either output. Full JSON reports still include both sides of each change.

In the browser, search one or both outputs and pin all matches across pages. Undo the last batch to keep earlier pins. Changing a pin manually ends batch undo. The marked-line export contains only source line numbers.

## Downloads · v0.6.5

| System | Download |
| --- | --- |
| Windows x64 | [Desktop · ZIP](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-app-v0.6.5-x86_64-pc-windows-msvc.zip) · [CLI](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-v0.6.5-x86_64-pc-windows-msvc.zip) |
| macOS · Apple silicon | [App](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-app-v0.6.5-aarch64-apple-darwin.zip) · [CLI](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-v0.6.5-aarch64-apple-darwin.tar.gz) |
| macOS · Intel | [CLI](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-v0.6.5-x86_64-apple-darwin.tar.gz) |
| Linux x64 | [Desktop · DEB](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-app-v0.6.5-x86_64-unknown-linux-gnu.deb) · [CLI](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/skilltape-v0.6.5-x86_64-unknown-linux-gnu.tar.gz) |

Windows supports recording, compiling, checking and exporting. Replay and verification require macOS or Linux. [Installation](docs/guides/installation.md) · [Checksums](https://github.com/Chumaniac/skilltape/releases/download/v0.6.5/checksums.txt)

[![SkillTape inventory example](docs/preview/online.png)](https://chumaniac.github.io/skilltape/#inventory)

## What it does

- **Capture and replay**: record a local command and its inputs, compile them into a Skill, then run it again in the system sandbox to get a Receipt.
- **Review**: inspect the Receipt, failed checks and input snapshots in the Console; in a batch, retry only the items that failed.
- **Deliver**: export inputs, results and check records together, and compare outputs byte for byte with SHA-256.

![A terminal running capture, compile, lint and verify, ending with a successful Receipt](docs/assets/quickstart-terminal.svg)

[Text version of the image](docs/assets/quickstart-terminal.txt) · [Follow along: command-line quick start](docs/guides/quickstart.md)

## Quick start

No account, API key or environment variable is needed.

1. Fill in quantities on the [online page](https://chumaniac.github.io/skilltape/#inventory), export the task input, and save the downloaded file as `request.json`.
2. On macOS or Linux, follow the [installation guide](docs/guides/installation.md) for the [v0.6.5 CLI](https://github.com/Chumaniac/skilltape/releases/tag/v0.6.5). On Windows, [create and export a Skill](docs/guides/quickstart.md#windows-create-and-export-a-skill) instead. Replay is unavailable on Windows.
3. Check your Downloads folder. If your browser used a different filename or folder, replace the path after `--request`.

```sh
work="$(mktemp -d "$HOME/skilltape.XXXXXXXX")" &&
  skilltape starter new reconcile --request "$HOME/Downloads/request.json" --output "$work/inputs" &&
  skilltape starter run "$work/inputs" --output "$work/run" --yes &&
  printf '%s\n' "$work/run/delivery/artifacts/report.json"
```

Each run creates a new folder in your home directory. The last line prints the full path to the report on success.

<details>
<summary>Build from source</summary>

Install the Rust version in [rust-toolchain.toml](rust-toolchain.toml), run these commands, then run the example above in the same shell.

```sh
git clone https://github.com/Chumaniac/skilltape.git
cd skilltape
cargo build --locked -p skilltape-cli
export PATH="$PWD/target/debug:$PATH"
```

</details>

Use `skilltape batch retry ./work --case a --case b --if-attempt 1 --yes` to retry two failed cases only if both are still on attempt 1. Inspect the batch again after interruption. Input overrides require a single case.

## System requirements

| System | Capture, compile, lint, export | Replay and verify |
| --- | --- | --- |
| macOS | Supported | Supported; needs Xcode Command Line Tools |
| Linux | Supported | Supported; needs bubblewrap |
| Windows | Supported | Not supported |

Extract the entire Windows ZIP and launch `SkillTape.exe`. On Ubuntu 24.04 amd64 install the DEB and launch SkillTape from the applications menu. The Mac app requires Apple silicon. All three share the timeline, log comparison and inventory tools.

## Documentation

- [Install and update](docs/guides/installation.md)
- [Configuration](docs/guides/configuration.md)
- [All guides](docs/guides/README.md)
- [Format reference](docs/reference/README.md)
- [Build the Console and desktop application](docs/build.md)
- [Back up and recover a workspace](docs/workspace-backup.md)

## For developers

Follow the [Rust CLI](crates/skilltape-cli/) through the [runner](crates/skilltape-runner/) to [verification](crates/skilltape-verify/). The [output comparison view](apps/skilltape-console/src/pages/OutputDesk.tsx) lives in the React console. See the [build guide](docs/build.md) for setup, then run `cargo test --workspace --locked` or `npm --prefix apps/skilltape-console run test:unit` for the part you changed.

[Contributing guide](CONTRIBUTING.md) · [Report a security issue](SECURITY.md) · License: [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option
