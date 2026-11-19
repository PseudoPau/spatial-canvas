# Spatial Canvas

做给那些喜欢开十万个浏览器页面的人的插件小工具。


查资料时，页面越开越多，查到哪一步、哪些页面看过、下一步从哪里继续，很容易记混。

Spatial Canvas 把网页跳转画成路径。首页先找问题，点进去看来源和分支；关掉的页面留在历史里，需要时重新打开。你可以给关键页面写笔记、打标签，也可以清理不需要的记录。

![首页只列出还在进行的探索](docs/images/home.png)

![探索路径界面预览](docs/images/path.png)

如果只是保存几个网址，书签就够了。这个工具适合需要在多个页面之间来回查、隔一段时间还要接着查的问题。

AI 整理目前只有本地规则建议，尚未调用模型。[整理草案交互原型](docs/images/ai-draft.png)展示了后续的编辑和批量应用方式。

## 浏览记录只留在你的电脑上

- 数据存在浏览器的本地存储里。没有服务器，没有账号，不上传。
- 只记录网址、标题、图标和页面之间的跳转关系，不读网页正文。
- 隐私窗口不记录。
- 可以随时暂停记录，也可以把某些网站排除在外。
- 可以导出 JSON 备份，换电脑时带走。

## 试一试

**0.11.0 预览版，尚未上架扩展商店。** 下载编译好的包即可安装，不需要 Node.js。

1. 在 [Releases](https://github.com/PseudoPau/spatial-canvas-releases/releases/tag/v0.11.0) 下载 `spatial-canvas-0.11.0-chromium.zip`，解压到固定目录。不要选 GitHub 自动生成的 Source code。
2. Edge 打开 `edge://extensions`，Chrome 打开 `chrome://extensions`，开启“开发人员模式”。
3. 点“加载解压缩的扩展”，选择含 `manifest.json` 的目录，点击工具栏扩展图标打开首页。

首次打开扩展会先确认是否开始记录；允许后才记录普通网页，可在顶部暂停或在“外观与记录”中排除网站。源码仓库私有，安装包仓库公开。

更新前先导出 JSON 备份，再把新文件解压到原目录、点击扩展页的“重新加载”。不要先卸载旧扩展，以免丢失本地数据。

| 浏览器 | 当前情况 |
| --- | --- |
| Edge 桌面版 | 当前主要开发与验证环境 |
| Chrome 桌面版 | 提供同一 Chromium 预览包；隔离运行验收已通过，商店安装与更新待验收 |
| Brave / Vivaldi / Opera | 暂未逐一验证，不承诺兼容 |
| Safari | 尚无安装包，需要单独适配和 Apple 平台验证 |
| Firefox | 尚无安装包，需要适配后台入口与扩展 API |

### 从源码运行

需要 Node.js 24 或更新版本：

```bash
git clone https://github.com/PseudoPau/spatial-canvas.git
cd spatial-canvas
npm install
npm run build
```

按上面的步骤加载 `dist` 文件夹。运行 `npm run package` 可生成 ZIP 和 SHA-256 校验文件。

不想安装的话，运行 `npm run dev`，可以用示例数据先看交互。

## 想了解更多

- [PRD](docs/PRD.md)：需求、背景、功能点、竞品及分模块需求详情。
- [更新日志](CHANGELOG.md)

参与开发时常用的三个命令：`npm test`、`npm run typecheck`、`npm run build`。
