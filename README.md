# Spatial Canvas

把一次网页探索的来源、跳转和分支保留下来。关掉网页之后，仍能知道查到哪一步，并沿原路继续。

## Reflection · 研究与认知过程

Spatial Canvas 最初是一款浏览历史管理工具，后来逐渐转向对研究行为与认知过程之间关系的探索。我将离散的网页访问记录转化为包含跳转、分支与个人判断的可编辑研究路径，完成了可安装的浏览器扩展，使研究过程能够被回顾、反思和延续。

这是一种将行为记录转化为认知材料的尝试；真实用户的研究习惯变化仍需验证。

[项目介绍](https://pseudopau.github.io/spatial-canvas/) · [Atlas](https://pseudopau.github.io/Atlas/) · [下载安装包](https://github.com/PseudoPau/spatial-canvas-releases/releases) · [安装与反馈](https://pseudopau.github.io/spatial-canvas-releases/support.html)

## 最终交付与当前状态

交付是可安装的 Edge / Chrome 扩展：以问题组织探索，自动记录路径，给关键页面留下判断，中断后恢复上下文。适合反复比较来源的技术调研、选购与写作查资料。

当前为 **0.11.0 Chromium 预览版**，尚不能把预览包描述为已通过商店审核。Edge 是主要开发环境；Chrome 共用 Chromium 包，Safari / Firefox 尚无安装包。版本行为与迁移记录见 [CHANGELOG.md](CHANGELOG.md)。

- **路径与恢复**：同标签连续跳转和新标签分支自动记录；关闭的页面成为灰色历史步骤，可重新打开。
- **问题与判断**：探索问题、阶段结论、笔记、标签、分组和手动关联；首页先展示可继续的探索。
- **整理与清理**：范围预览、研究内容保护、版本检查与撤销；移除记录与关闭实际标签页分别控制。
- **本地建议**：命名、主题和路径摘要由规则生成，用户选择采用；尚未接入远程 AI。

核心功能免费。自带 AI API 是后续规划，独立模拟原型不作为扩展能力或当前排期。

## 安装与更新

1. 从 Releases 下载 `spatial-canvas-*-chromium.zip`，不要下载 GitHub 自动生成的 Source code。
2. 解压到固定目录。
3. 打开 `edge://extensions` 或 `chrome://extensions`，开启开发人员模式。
4. 选择“加载解压缩的扩展”，选中含 `manifest.json` 的目录。
5. 点击工具栏图标，首次选择“开始记录”，再正常浏览。

更新前先在扩展内导出 JSON，再替换目录文件并重新加载。不要先卸载旧扩展，避免丢失本地数据。

## 数据与隐私

数据只保存在浏览器本地，无账号和服务器。不读取网页正文、Cookie 或表单内容，不上传浏览记录。首次记录需主动确认，支持暂停和排除网站。权限仅用于标签页元数据、导航事件和本机存储，见 [manifest](public/manifest.json) 与[隐私说明](public/privacy.html)。

浏览器预览使用本机示例数据，无法代替已安装扩展的导航、权限或重启验收。

## 下一步

先完成真实新装、浏览器重启、覆盖更新和备份导入走查，再用[种子用户任务](store-assets/pilot-kit.md)验证隔天找回路径、识别来源和继续分支。结果确定后推进商店提交；AI 接入与更多浏览器适配另行验证，不在 README 中提前宣布完成。

## 本地开发与验证

需要兼容 Vite 7 的 Node.js（20.19+ 或 22.12+）。

```bash
npm ci
npm run dev
npm test
npm run typecheck
npm run package
```

`npm run dev` 是网页交互预览；实际扩展需加载生产构建。`npm run package` 生成 `dist/`、`release/spatial-canvas-0.11.0-chromium.zip` 及 `SHA256SUMS`，版本从 `package.json` 与 manifest 校验。`scripts/browser-smoke.mjs` 用于真实扩展隔离环境走查，运行要求见脚本。

## 仓库边界

| 位置 | 职责 |
| --- | --- |
| `src/background.ts` | 导航捕获、本地工作区与扩展协议 |
| `src/` | 画布、探索、整理、清理与外观；`preview.ts` 服务网页预览 |
| `public/` | manifest、图标与扩展内隐私说明 |
| `tests/` / `scripts/` | 行为、布局与迁移验证，打包与浏览器走查 |
| `site/` | 对外安装、隐私、反馈页面及发行说明 |
| `store-assets/` | 商店文案、截图与真实试用计划 |

发布包按白名单收集运行文件，不包含测试夹具、源码或本地数据。孤立的模拟 AI 视觉原型已退出主线，可从 Git 历史找回；实际网页预览和回归夹具继续维护。
