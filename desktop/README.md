# SkillTape macOS application

Build the Console and native API, then build the independent macOS window from a clean source checkout:

```sh
npm ci --prefix apps/skilltape-console
npm --prefix apps/skilltape-console run build
cargo build --locked --release -p skilltape-console-api
python3 desktop/build_app.py --output /a/new/output/directory
```

The local application uses system WebKit and the existing read-only native Console API. The command above without `--runtime` builds a source-bound development window. The portable program in this repository’s Releases embeds the CLI, API and UI and runs without a source checkout, terminal or browser tab. The app includes its built UI; it does not embed user artifacts or credentials. The builder refuses to replace an existing application; working-tree previews require `--preview`.

Use **File → Open workspace** to select an existing evidence directory. The API remains read-only and does not execute capture, Skills, verification commands or scripts. Existing CLI workflows retain their own permissions and execution boundaries.

Explicitly saved quantity calculations persist in this application's local storage across window/application restarts, up to 20 records / 512 KB. Browser-only use keeps its original tab-session retention. Neither mode produces a verified Receipt. Unsaved local edits are checked before leaving the view or closing. Command-S invokes the current calculation's save button when available. Removing a saved calculation requires confirmation.

Only the API process started by this application is stopped on exit. Listener ownership is verified before loading the origin; other project services are not reused or killed. Startup and isolated native-window checks use different ports (19001 and 19011) and separate workspaces. The same App ID and normal port should remain stable across upgrades.

`--smoke-check /private/result.json --snapshot /private/view.png` uses nonpersistent WebKit storage and its own empty temporary evidence directory; it never reads the selected real workspace. Native asset and child lifecycle checks are in `desktop/tests/`. Local applications use ad-hoc signing, not a notarized redistribution release.

The repository also includes a Swift Package Manager target for native-host compilation and repository analysis: `swift build --package-path .`. It has no third-party dependencies. Use the Python builder above to produce the installable application with its assets and profile.

The dedicated Native Swift analysis workflow compiles this target, checks fixture boundaries and retains CodeQL SARIF as an Actions artifact. It fails on any reported finding. SARIF and database uploads to Code Scanning are disabled (`upload: never`, `upload-database: false`), preserving the repository’s existing default setup and Rust coverage.

完整可移动程序的构建步骤、运行时闭包和许可要求见[构建说明](../docs/build.md)。

For a matrix build, pass `--binary-dir target/aarch64-apple-darwin/release` to `desktop/prepare_runtime.py`. The release workflow packages the Apple Silicon app from the same clean CLI/API/UI build and checks its isolated native window. The optional runtime recovery tool needs Python 3; ordinary application use does not. App ZIPs remain ad-hoc signed, without a notarization claim.

The application opens the saved Capture timeline first. Use File → Open workspace for an existing evidence directory. The quantity worksheet remains available as a separate local calculation; changing the initial page does not execute or mutate a workspace.

Publication manifest inspection is non-executing: it checks the prepared runtime identity and actual hashes. Invoke `scripts/application_manifest.py` from a trusted parent directory containing both app and ZIP; it refuses paths that escape that directory. The runtime builder only executes known `target/release` or `target/<host>/release` compiler outputs from this checkout.

## 早期独立桌面版

SkillTape 的桌面应用和命令行工具在本仓库一起维护。[当前下载](../README.md)包含各平台的版本和使用说明。

需要复现 2026 年 11 月 11 日的版本时，可查看[独立仓库最后一次提交的源码](https://github.com/Chumaniac/skilltape/tree/01af82bb869e4aa35b71581cd3027a294e898408)，或从对应发行页下载当时的 Mac 安装包、使用指南和校验文件。

- [初版](https://github.com/Chumaniac/skilltape/releases/tag/user-2026.11.11)
- [中文界面版](https://github.com/Chumaniac/skilltape/releases/tag/user-2026.11.11-zh)

## Windows and Linux

The Electron host in `shell/` loads the same production UI and read-only Rust API as the Swift app. It accepts only the port announced by its own child. A sandboxed renderer has a stable app origin for persistent calculations and no Node or filesystem bridge. The child exits on control-pipe EOF, including after a host crash. Workspace selection and export use the system dialogs. See [build steps](../docs/build.md) and the [desktop installation guide](../docs/guides/installation.md).
