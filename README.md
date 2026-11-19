# Spatial Canvas

做给那些喜欢开十万个浏览器页面的人的插件小工具。


- 能够跟踪你的浏览记录，可视化的管理打开的页面，打标签、做笔记，梳理研究。从长长的来时路里清晰梳理出你的研究思路。

![首页只列出还在进行的探索](docs/images/home.png)

![整理草案的交互原型：原内容标黄保留，建议可以直接改](docs/images/ai-draft.png)

## 浏览记录只留在你的电脑上

- 数据存在浏览器的本地存储里。没有服务器，没有账号，不上传。
- 只记录网址、标题、图标和页面之间的跳转关系，不读网页正文。
- 隐私窗口不记录。
- 可以随时暂停记录，也可以把某些网站排除在外。
- 可以导出 JSON 备份，换电脑时带走。

## 试一试

目前是 0.9.1，还没有上架扩展商店，需要自己构建。先装好 Node.js 24 或更新版本：

```bash
git clone https://github.com/PseudoPau/spatial-canvas.git
cd spatial-canvas
npm install
npm run build
```

然后打开 Edge 的 `edge://extensions`，开启“开发人员模式”，点“加载解压缩的扩展”，选 `dist` 文件夹。点工具栏上的扩展图标，就能打开首页。

不想安装的话，运行 `npm run dev`，可以用示例数据先看交互。

## 想了解更多

- [PRD](docs/PRD.md)：需求、背景、功能点、竞品及分模块需求详情。
- [更新日志](CHANGELOG.md)

参与开发时常用的三个命令：`npm test`、`npm run typecheck`、`npm run build`。
