# 项目交接

更新：2026-11-20。以下事实来自当前对话及必要文件核对。

## 目标与完成标准

Spatial Canvas 是本地优先的 Edge / Chrome 扩展，解决查资料不断分叉、怕丢线索而不敢关标签页、中断后需重读的问题。自动保留导航来源与分支，按探索继续。当前目标是让预览版进入小规模试用：安装、同意记录、跳转、关闭、隔天继续、清理与撤销形成闭环，备份能迁移。计划邀请十至二十人；至少十人试用后，六人隔天找回、五人七天内复用才扩大分发。这是内部门槛，尚无用户结果。

## 已完成与未完成

事实：0.11.0 安装包与校验文件已发布；首次同意、暂停、排除、路径、笔记、清理与撤销已实现。最近只精简文档，公开 README 与本地发行文案同步过。当前无正在进行的功能开发。

计划：先试用和 Edge 上架，再评估 Chrome 商店。待确认：开发者账号、招募名单及实际反馈。未验证：macOS 实机、商店安装与更新、长期运行和留存；Safari / Firefox 未适配。macOS 的 Edge / Chrome 安装方式相同，不等于已验收。Pages 已配置，部署页面本轮未核验。

## 关键决定

- 私有源码库 `PseudoPau/spatial-canvas` 与公开发行库 `PseudoPau/spatial-canvas-releases` 分开，兼顾源码保密和公开下载。
- 关闭保留灰色步骤，清理才删除；默认只删记录，安全清理保护研究内容，避免丢线索。
- 核心免费、本地保存；AI 尚未接远程模型，自带 API 属后续计划。先验证复用再投入模型和支付。
- README 采用用户提供的短版，避免再扩成长篇设计论述。

## 必要文件索引

- `AGENTS.md`：长期规则；`README.md`：用户说明。
- `site/release-readme.md`：公开 README 源文件；`site/`：介绍、隐私与支持页。
- `docs/PRD.md`：需求和现状；`docs/launch-plan.md`：推广、商业化与上架计划。
- `docs/browser-validation.md`：浏览器验收范围；`store-assets/pilot-kit.md`：试用任务及反馈表。
- `src/background.ts`、`src/navigation.ts`、`src/recording.ts`：记录与导航入口；`tests/`：回归测试。
- `scripts/package-release.mjs`：打包；`scripts/browser-smoke.mjs`：隔离浏览器验收；`CHANGELOG.md`：版本变化。

## 验证与环境

已执行：Windows 下测试 120/120、类型检查、生产打包通过；Edge / Chrome 157 隔离流程各 15/15。这些是上一轮记录，本次未重跑。新机需 Node.js 24+、Git、私有仓库访问权；运行 `npm ci`。浏览器验收依赖可重装，Mac 需调整脚本浏览器路径并实测。发布需重新登录 GitHub，不复制凭证。

## Git 与实际迁移

分支 `main`；交接基准 `98b3530f36f665f7e0ed27ea2bc7ba81304695ee` 已推送。交接前工作区干净，本次新增 `AGENTS.md`、`HANDOFF.md`。

忽略目录内两份发布脚本需另带：`.tools/publish-releases.mjs`、`.tools/update-product-docs.mjs`。原发行产物为 `release/spatial-canvas-0.11.0-chromium.zip` 与 `release/SHA256SUMS`，可下载或重建。个人探索须从旧扩展导出 JSON、私下迁移；它不在 Git 中，不能用交接文档代替。

## 接下来最多三步

1. 新机拉取仓库、补齐发布脚本；如需个人数据，导入旧机 JSON 并核对笔记和路径。
2. 在 macOS Edge / Chrome 实测安装、关闭重开和导入导出，更新验收记录。
3. 核实 Edge 开发者账号，按试用包招募并收集隔天与七日反馈，再决定提交时机。
