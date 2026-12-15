<img src="apps/skilltape-console/src/assets/skilltape.svg" width="56" height="56" alt="" />

# SkillTape

[English](README.en.md)

[![Build](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-555)](LICENSE)

把本机的一次命令流程录下来，编成可以重放的 Skill，分享之前先在沙箱里验证一遍。目前是测试版。

**[在线试用数量核对 →](https://chumaniac.github.io/skilltape/)** · [下载 v0.5.2](https://github.com/Chumaniac/skilltape/releases/tag/v0.5.2)

[![SkillTape 数量核对页面：左边填写应有与实收数量，右边显示差异](docs/preview/online.png)](https://chumaniac.github.io/skilltape/)

在线页面跟随系统的浅色或深色外观，右上角的按钮可以切换。连续录入时，按 Enter 沿同一列移到下一行，按 Shift + Enter 返回上一行，翻页时也能保持焦点。按 Ctrl/⌘ + Enter 计算差异。

用「导入清单」打开 UTF-8 CSV。表头为「物品,应有数量,实收数量」，最多 1,000 行。结果表和 CSV 导出会标出原始行号。手动编辑后，行号不再适用。清单每页 25 行，结果每页 50 项。按 **Ctrl/⌘ + K** 搜索结果，Esc 清空。CSV 导出所有命中项，JSON 和保存的记录始终包含完整结果。

## 可以做什么

- 记录本机命令和输入，生成可重放的 Skill。
- 在隔离环境里重放，查看结果和需要重试的步骤。
- 一起导出输入、结果和校验记录，供他人复核。

![终端里依次运行 capture、compile、lint、verify 四条命令并得到成功的 Receipt](docs/assets/quickstart-terminal.svg)

[上图的文字版](docs/assets/quickstart-terminal.txt) · [照着做一遍：命令行入门](docs/guides/quickstart.md)

<a id="快速开始"></a>

## 快速开始

不需要账号、密钥或环境变量。

1. 在[在线页面](https://chumaniac.github.io/skilltape/)填好数量，点击「计算差异」，再展开「更多下载选项」，选择「导出输入 JSON」，下载 `request.json`。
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
