---
name: SkillTape
colors:
  canvas: "#f3f2ee"
  surface: "#fffefa"
  ink: "#292c2c"
  accent: "#34483c"
spacing:
  control: 8px
  group: 16px
  section: 24px
---

# SkillTape

先核对整张清单，再找到具体少收或多收的物品。网页直接演示库存核对，命令录制和重放说明收在页首。

## 色彩与层次

浅色依次为底色、内容面、正文和主操作。深色对应 `#161a19`、`#1e2322`、`#e6e4dc`、`#9cc0a7`。原生焦点、错误和警告保留独立语义。

## 布局与组件

- 桌面并排展示清单和结果，窄屏按编辑、复核、历史切换。数量列用等宽数字，差异同时用文字和底色标出。
- 总览按物品种类统计少收、多收和一致。同名项合并计算，搜索或筛选只改变下方表格和表格下载范围。
- 点有下划线的差异物品可跳到对应的第一条实收输入框。保留分页、键盘焦点和未保存提醒。JSON 模式下保留文本编辑。

## 回归检查

检查 1,000 行导入、重名合计、跨页返回编辑、筛选后下载和全部一致。320 像素下逐项核对长名称、数量、焦点和深浅两色的对比度。

## 设计参考

[Stringers · github](https://github.com/komako-workshop/stringers/tree/main/design-md/github) · [Stringers · linear](https://github.com/komako-workshop/stringers/tree/main/design-md/linear) · [DESIGN.md](https://github.com/google-labs-code/design.md)
