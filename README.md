<img src="apps/skilltape-console/src/assets/skilltape.svg" width="56" height="56" alt="" />

# SkillTape

[English](README.en.md)

[![Build](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-555)](LICENSE)

把本机的一次命令流程录下来，编成可以重放的 Skill，分享之前先在沙箱里验证一遍。目前是测试版。

**[在线试用数量核对 →](https://chumaniac.github.io/skilltape/)** · [下载 v0.5.2](https://github.com/Chumaniac/skilltape/releases/tag/v0.5.2)

[![SkillTape 数量核对页面：左边填写应有与实收数量，右边显示差异](docs/preview/online.png)](https://chumaniac.github.io/skilltape/)

在线页面跟随系统的浅色或深色外观，右上角的按钮可以切换；按 Ctrl/⌘ + Enter 计算差异。

批量核对时，可以导入 UTF-8 CSV，表头为「物品,应有数量,实收数量」。先检查重复项和无效行，再采用清单。结果表和 CSV 导出会显示原始行号；手动编辑清单后清除旧行号。

## 可以做什么

- **记录与重放**：采集一条本地命令和它的输入，编译成 Skill，再在系统沙箱里重新运行，得到一份验证凭据（Receipt）。
- **复核**：在控制台查看 Receipt、失败的检查和输入快照；成批验证时可以只重试失败的那几项。
- **交付**：把输入、结果和校验记录一起导出，用 SHA-256 核对输出是否逐字节一致。

![终端里依次运行 capture、compile、lint、verify 四条命令并得到成功的 Receipt](docs/assets/quickstart-terminal.svg)

[上图的文字版](docs/assets/quickstart-terminal.txt) · [照着做一遍：命令行入门](docs/guides/quickstart.md)

<a id="快速开始"></a>

## 快速开始

不需要账号、密钥或环境变量。

1. 在[在线页面](https://chumaniac.github.io/skilltape/)填好数量，点「导出任务输入」，把下载的文件存为 `request.json`。
2. 准备命令行工具：从[发行页](https://github.com/Chumaniac/skilltape/releases/tag/v0.5.2)下载（步骤见[安装指南](docs/guides/installation.md)），或按下面的命令从源码构建。源码构建使用 [rust-toolchain.toml](rust-toolchain.toml) 指定的 Rust 版本。
3. 运行任务。`inputs` 和 `run` 必须是还不存在的目录。

```sh
git clone https://github.com/Chumaniac/skilltape.git
cd skilltape
cargo build --locked -p skilltape-cli
./target/debug/skilltape starter new reconcile --request request.json --output inputs
./target/debug/skilltape starter run inputs --output run --yes
```

## 系统要求

| 系统 | 记录、编译、检查、导出 | 重放与验证 |
| --- | --- | --- |
| macOS | 支持 | 支持，需要 Xcode Command Line Tools |
| Linux | 支持 | 支持，需要 bubblewrap |
| Windows | 支持 | 不支持 |

桌面应用目前只有 Apple 芯片 Mac 版。

## 文档

- [安装与更新](docs/guides/installation.md)
- [使用说明](docs/user-guide.md)
- [配置](docs/guides/configuration.md)
- [批次验证](docs/verification-batches.md)
- [备份与恢复工作区](docs/workspace-backup.md)
- [构建控制台和桌面应用](docs/build.md)
- [排错](docs/troubleshooting.md)

## 参与

[贡献指南](CONTRIBUTING.md) · [报告安全问题](SECURITY.md) · 许可证：[MIT](LICENSE-MIT) 或 [Apache-2.0](LICENSE-APACHE)，任选其一
