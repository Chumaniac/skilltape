<img src="apps/skilltape-console/src/assets/skilltape.svg" width="56" height="56" alt="" />

# SkillTape

[English](README.en.md)

[![Build](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Chumaniac/skilltape/actions/workflows/ci.yml) [![License](https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-555)](LICENSE)

每周都要运行同一组命令、核对结果，再把文件交给同事？SkillTape 把命令和输入保存成可重复执行的任务，让你在隔离环境里重放，查看哪里失败、结果有没有变化。目前为测试版。

**[用库存清单体验一次核对](https://chumaniac.github.io/skilltape/)** · [安装本机工具](docs/guides/installation.md) · [下载 v0.5.2](https://github.com/Chumaniac/skilltape/releases/tag/v0.5.2)

| 你想做什么 | 从哪里开始 |
| --- | --- |
| 先看一个任务如何得到结果 | 网页示例中，改一项实收数量，点「计算差异」，筛出多收和少收的物品，下载表格。 |
| 用同一份清单在电脑上重做 | 展开「更多下载选项」，选择「导出输入 JSON」，按[快速开始](#快速开始)在本机运行示例任务。 |
| 录下自己的工作流程 | 使用[本机命令行工具](docs/guides/quickstart.md)。网页不会录制或执行你电脑上的命令。当前可在 macOS 和 Linux 上重放。 |

[![SkillTape 库存示例，填写清单后查看多收和少收的物品](docs/preview/online.png)](https://chumaniac.github.io/skilltape/)

<details><summary>如何导入自己的清单、筛选和下载</summary>

展开「导入清单」，下载示例表格后替换数据，保留第一行「物品,应有数量,实收数量」。请用 UTF-8 编码的 CSV 文件，最多 1,000 行。清单每页 25 行，结果每页 50 项。手动改过清单后，结果不再显示原始行号。

按 Enter 到下一行，Shift + Enter 回上一行，Ctrl/⌘ + Enter 计算，Ctrl/⌘ + K 搜索，Esc 清空。下载的表格包含所有页内符合筛选条件的物品。JSON 和已保存记录保留完整结果，关闭网页前请下载要保留的文件。

</details>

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
