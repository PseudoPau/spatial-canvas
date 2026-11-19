# Spatial Canvas

![Spatial Canvas](docs/images/quiet-interface.jpg)

研究一个问题时，网页会越开越多。浏览器历史记得网址，却不记得这些页面为什么连在一起；关闭标签页后，也很难回到原来的思路。

Spatial Canvas 是一个 Edge 扩展。它把一次浏览记录成一条探索路径：从哪里开始、经过哪些页面、在哪些地方分叉。关闭页面后，节点先进入“已收起”，需要清理时再明确删除。

设计背景、场景和生命周期见[设计说明](docs/design-note.md)。

## 怎么用

1. 从地址栏输入一个网址或问题，开始探索。
2. 点击链接、打开新标签，路径会自动记录。
3. 地址栏再次输入内容，会开启新的探索。
4. 在关键页面添加笔记、标签、分组或手动关系。
5. 关闭页面后，从历史探索中重新打开并继续。
6. 清理时选择范围；有整理内容的节点默认保留，操作可以撤销。

首页只显示正在进行的探索摘要。打开某个问题后，才显示完整路径。主题和关键词聚落帮助整理布局，不会改写浏览事实。

## 当前功能

- 页面跳转、前进后退、新标签来源和分支记录
- 正在浏览 / 已收起状态
- 探索摘要、历史探索和完整路径
- 笔记、标签、分组、手动关系和阶段结论
- 关键词聚落、主题解散 / 删除、拖拽布局
- 选中项、已关闭记录、重复网址和全局清理
- 清理预览、保护提示、revision 校验和撤销
- 暂停记录、排除域名、JSON 备份和恢复
- 浅色、深色、跟随系统和字号调整

AI 是可选整理层，可以建议命名、主题、摘要和待核对问题；没有 AI 也能完整使用记录、路径和清理功能。

## 安装

需要 Node.js 24 或更新版本：

```bash
git clone https://github.com/PseudoPau/spatial-canvas.git
cd spatial-canvas
npm install
npm run build
```

然后打开 Edge 的 `edge://extensions`，开启开发人员模式，选择“加载解压缩的扩展”，载入 `dist` 文件夹。

开发预览：

```bash
npm run dev
```

## 开发

```bash
npm test
npm run typecheck
npm run build
```

完整的产品规格见：

- [设计说明](docs/design-note.md)
- [产品总览](docs/product-overview.md)
- [产品定义](docs/product-definition.md)
- [AI 整理层](docs/ai-integration.md)
- [变更记录](CHANGELOG.md)
