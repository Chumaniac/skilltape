<img src="apps/skilltape-console/src/assets/skilltape.svg" width="56" height="56" alt="" />

# SkillTape

[English](README.en.md) · [全部项目](https://chumaniac.github.io/Chumaniac/)

[![Build](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-555)](LICENSE)

同一条命令上次能跑通，这次改了什么？SkillTape 把命令和输入录成可复用的 Agent 技能。重放后，你可以对照两次输出，找到变化的行，单独重试失败的任务。当前为测试版。

**[粘贴两份输出](https://chumaniac.github.io/skilltape/#compare)** · [试用库存核对示例](https://chumaniac.github.io/skilltape/#inventory) · [在本机录制第一条命令](docs/guides/quickstart.md)

网页只在当前页面处理文本。录制命令、查看退出状态要用本机版。重放和验证需要 macOS 或 Linux。

## 下载 · v0.6.4

| 系统 | 下载 |
| --- | --- |
| Windows x64 | [桌面应用 · ZIP](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-app-v0.6.4-x86_64-pc-windows-msvc.zip) · [命令行](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-v0.6.4-x86_64-pc-windows-msvc.zip) |
| macOS · Apple 芯片 | [桌面应用](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-app-v0.6.4-aarch64-apple-darwin.zip) · [命令行](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-v0.6.4-aarch64-apple-darwin.tar.gz) |
| macOS · Intel | [命令行](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-v0.6.4-x86_64-apple-darwin.tar.gz) |
| Linux x64 | [桌面应用 · DEB](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-app-v0.6.4-x86_64-unknown-linux-gnu.deb) · [命令行](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/skilltape-v0.6.4-x86_64-unknown-linux-gnu.tar.gz) |

Windows 支持录制、编译、检查和导出。[安装说明](docs/guides/installation.md) · [文件校验](https://github.com/Chumaniac/skilltape/releases/download/v0.6.4/checksums.txt)

## 找出两次运行的差别

1. 点「编辑原文」，分别粘贴上次和本次的日志，或点「打开日志」读取本机的 UTF-8 文本文件，再点「对比输出」。按 Ctrl/⌘ + Enter 直接进入对比结果，F7 跳到下一处。每侧最近一次导入或大段粘贴可用 Ctrl/⌘ + Z 撤销，Ctrl/⌘ + Shift + Z 重做。继续编辑这一侧后，快捷键恢复为普通文本撤销。网页保留空格和空行，忽略换行格式。
2. 搜索错误码。选「只导出行号」，把改动位置发给同事。这个文件不含搜索词或日志原文，普通差异文件仍包含原文。
3. 收到行号的人打开相同的日志，在「按行号定位」里选择上次或本次输出，输入行号即可查看。

遇到需要复查的差异，点「☆ 待核对」。用「上一标记」和「下一标记」来回定位，点「导出标记行号」只保存这几处的前后行号。换一组日志重新对比时，已读状态和标记都会清空。

在网页或桌面打开两份日志，点「保存审阅进度」。下次在同一顺序的日志中点「载入进度」，先核对新增的已读和待核对数量，再决定是否合并。保留现有标记，重复导入不会重复计数。文件包含日志内容的 SHA-256 摘要和标记，不包含日志原文、搜索词或文件名。

切换「对比输出」和「核对数量」后，可用浏览器的前进和后退返回刚才的工具，已输入的内容会保留到刷新或关闭页面。

手头没有日志？打开[库存核对示例](https://chumaniac.github.io/skilltape/#inventory)，改一项实收数量，计算差异，再下载表格。

[![SkillTape 库存示例，填写清单后查看多收和少收的物品](docs/preview/online.png)](https://chumaniac.github.io/skilltape/)

<details><summary>如何导入自己的清单、筛选和下载</summary>

展开「导入清单」，下载示例表格后替换数据，保留第一行「物品,应有数量,实收数量」。请用 UTF-8 编码的 CSV 文件，最多 1,000 行。清单每页 25 行，结果每页 50 项。手动改过清单后，结果不再显示原始行号。

先保存一次结果，再修改清单并重新计算。展开「与历史记录对比」，可以查看新增、移除和数量有变的物品，并下载全部变化。

按 Enter 到下一行，Shift + Enter 回上一行，Ctrl/⌘ + Enter 计算，Ctrl/⌘ + K 搜索，Esc 清空。下载的表格包含所有页内符合筛选条件的物品。JSON 和已保存记录保留完整结果，关闭网页前请下载要保留的文件。

</details>

## 录制与重放

在本机录制命令和输入，生成技能。重放会在系统隔离环境中运行，结束后可以检查每步结果，导出输入、结果和校验记录。分享前请先检查文件里的敏感内容。

![终端里依次运行 capture、compile、lint、verify 四条命令并得到成功的 Receipt](docs/assets/quickstart-terminal.svg)

[上图的文字版](docs/assets/quickstart-terminal.txt) · [照着做一遍：命令行入门](docs/guides/quickstart.md)

<a id="快速开始"></a>

## 快速开始

不需要账号、密钥或环境变量。

1. 在[在线页面](https://chumaniac.github.io/skilltape/#inventory)填好数量，点击「计算差异」，再展开「更多下载选项」，选择「导出输入 JSON」，下载 `request.json`。
2. 在 macOS 或 Linux 上按[安装指南](docs/guides/installation.md)安装 [v0.6.4 命令行工具](https://github.com/Chumaniac/skilltape/releases/tag/v0.6.4)。Windows 支持[创建和导出技能](docs/guides/quickstart.md#windows-create-and-export-a-skill)，暂不支持下面的重放步骤。
3. 确认文件在「下载」文件夹里。如果浏览器改了文件名或保存位置，请修改 `--request` 后面的路径。

```sh
work="$(mktemp -d "$HOME/skilltape.XXXXXXXX")" &&
  skilltape starter new reconcile --request "$HOME/Downloads/request.json" --output "$work/inputs" &&
  skilltape starter run "$work/inputs" --output "$work/run" --yes &&
  printf '%s\n' "$work/run/delivery/artifacts/report.json"
```

每次运行都会在主目录新建一个文件夹。核对成功后，最后一行会显示报告的完整路径。

<details>
<summary>想从源码构建？</summary>

安装 [rust-toolchain.toml](rust-toolchain.toml) 指定的 Rust 版本，运行下列命令，再在同一终端执行上面的核对步骤。

```sh
git clone https://github.com/Chumaniac/skilltape.git
cd skilltape
cargo build --locked -p skilltape-cli
export PATH="$PWD/target/debug:$PATH"
```

</details>

批量重试可逐个指定失败或取消的任务。先用 `skilltape batch inspect ./work --json` 查看尝试次数。若两项都只试过一次，执行 `skilltape batch retry ./work --case a --case b --if-attempt 1 --yes`。如果其中一项已被处理，整组选项会在启动前被拒绝。中途打断后请重新检查各项状态。替换输入时一次仅选一项。

## 系统要求

| 系统 | 记录、编译、检查、导出 | 重放与验证 |
| --- | --- | --- |
| macOS | 支持 | 支持，需要 Xcode Command Line Tools |
| Linux | 支持 | 支持，需要 bubblewrap |
| Windows | 支持 | 不支持 |

Windows 请完整解压后双击 `SkillTape.exe`，Linux 在 Ubuntu 24.04 x64 上安装 `.deb` 后从应用菜单打开。Mac 桌面版适用于 Apple 芯片。三端都能直接对比日志、核对清单和打开已有工作目录。

## 文档

- [安装与更新](docs/guides/installation.md)
- [使用说明](docs/user-guide.md)
- [配置](docs/guides/configuration.md)
- [批次验证](docs/verification-batches.md)
- [备份与恢复工作区](docs/workspace-backup.md)
- [构建控制台和桌面应用](docs/build.md)
- [排错](docs/troubleshooting.md)

## 给开发者

[命令行入口](crates/skilltape-cli/)负责解析参数，[执行器](crates/skilltape-runner/)负责重放，[验证模块](crates/skilltape-verify/)生成核验结果。要改日志对比，先看[输出页面](apps/skilltape-console/src/pages/OutputDesk.tsx)和[本机接口](apps/skilltape-console-api/)。

按[构建说明](docs/build.md)装好依赖后，运行 `cargo test --workspace --locked` 检查 Rust 工作区，运行 `npm --prefix apps/skilltape-console run test:unit` 检查网页示例与主题。只改文档时可先运行 `python3 scripts/test_user_documentation.py`。

[贡献指南](CONTRIBUTING.md) · [报告安全问题](SECURITY.md) · 许可证：[MIT](LICENSE-MIT) 或 [Apache-2.0](LICENSE-APACHE)，任选其一

[参与贡献](CONTRIBUTING.md) · [社区准则](CODE_OF_CONDUCT.md) · [安全说明](SECURITY.md) · [私下报告安全问题](https://github.com/Chumaniac/skilltape/security/advisories/new)
