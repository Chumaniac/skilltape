# 构建 SkillTape 桌面应用

Mac 桌面应用适用于 Apple 芯片。Windows x64 和 Ubuntu 24.04 amd64 提供独立桌面应用。Windows 可录制、编译、检查和导出，重放与验证需要 macOS 或 Linux。 [查看各平台下载](https://github.com/Chumaniac/skilltape/releases/latest)

## Windows 和 Linux

在对应的 x64 系统上，从同一次干净提交开始构建。需要 Node.js 24、Python 3.12、Rust 和 curl。Ubuntu 还需要 dpkg-deb。

```bash
npm ci --prefix apps/skilltape-console
npm ci --prefix desktop/shell --ignore-scripts
npm --prefix apps/skilltape-console run build
cargo build --locked --release -p skilltape-cli -p skilltape-console-api
python scripts/package_desktop.py --binary-dir target/release --output-dir release
```

打包脚本校验 Electron 发行文件及本机组件的版本和来源。生成的 Windows ZIP 需完整解压。Ubuntu 安装 DEB 后从应用菜单启动。命令行压缩包继续单独提供。

## Mac

下面介绍如何从源码组装 Apple 芯片版应用。请在仓库根目录操作，构建 Mac 程序需安装 Xcode Command Line Tools。打包时请使用新的空白工作区，不要带入个人数据。

## 编译源码

前提：Node 24、Rust（版本见 rust-toolchain.toml）；macOS 需 Xcode Command Line Tools，Linux 需 bubblewrap。

```sh
npm ci --prefix apps/skilltape-console
npm --prefix apps/skilltape-console run build
cargo build --locked --release -p skilltape-cli -p skilltape-console-api
```

## 准备运行时

先完成上面的源码编译，再组装新运行目录：

```sh
python3 desktop/prepare_runtime.py --output /tmp/new-runtime
# Matrix builds may add --binary-dir target/aarch64-apple-darwin/release
```

构建器复制本次构建的 CLI 和 Console API。运行仍需要系统沙箱；二进制与前端均放入程序包。

## 打包与验证

```sh
python3 desktop/build_app.py --runtime /tmp/new-runtime --output /tmp/new-apps
```

请为两个输出目录都指定尚不存在的路径，以免覆盖旧安装或数据。正式构建要求 Git 干净，运行清单绑定当前提交；本地未提交预览需在运行时组装和程序构建两步均显式使用 --preview；CLI、API与UI的版本、提交和dirty标记仍必须一致。

把生成的应用复制到新目录，确认离开源码目录也能打开「帮助 → 使用指南」。分别在桌面和 390 像素宽的窗口检查。用[快速入门](guides/quickstart.md)中的样例在本机录制并验证，核对控制台显示的退出状态和导出记录。

源码检查：

```sh
cargo test --workspace --locked
python3 -m unittest discover -s desktop/tests
```

本机生成的应用使用临时签名，未经 Apple 公证。发布时附上运行时版本、源码提交和 SHA-256 校验和，并保留随包组件的许可。

Apple 芯片版当前最低要求为 macOS 13.0。应用内含 Rust 命令行和本机服务。发布时请核对 `source-manifest.json` 与应用信息中的系统要求，按使用平台分别记录验证结果。
