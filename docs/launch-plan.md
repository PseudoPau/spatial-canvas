# 0.11.0 上线准备

第一轮只验证一件事：中文研究型用户，能不能在隔天找回一条探索并继续。源码仓库保持私有，安装包和说明放在 [spatial-canvas-releases](https://github.com/PseudoPau/spatial-canvas-releases)，说明页预定为 [GitHub Pages](https://pseudopau.github.io/spatial-canvas-releases/)。预算控制在 1000 元以内，每周投入 5–10 小时，不投广告。

## 已完成

- Chromium 0.11.0 预览包、校验文件、图标、截图、隐私政策、安装说明和反馈入口。
- 首次记录确认、暂停、网站排除、导入导出和删除规则。
- `npm test` 120/120、类型检查和生产构建通过。
- Edge 157 与 Chrome 157 隔离运行各 15/15 通过，覆盖同意、拒绝、导航分支、重启、关闭、清理和撤销。
- 公开安装包仓库与 GitHub Pages 已配置。

## 接下来按这个顺序做

1. 邀请 10–20 位中文研究型用户，用真实任务完成“打开 8–12 页 → 产生分支 → 关闭几页 → 隔天继续”。只收匿名事件表，不上传浏览内容。
2. 记录三件事：是否理解首次记录、是否找回原路径、是否愿意再次使用。达到“10 人中 6 人隔天找回、5 人 7 天内复用”才扩大分发。
3. 先提交 Edge Add-ons；商店新装、更新和商店扩展 ID 下的 JSON 导入由人工验收。再决定是否提交 Chrome Web Store。
4. 留存成立后，再接入 BYOK AI（用户自带 API Key、默认关闭、只发送用户主动选择的结构化摘要），并单独验证成本与隐私提示。

## 推广方式

- 用一张真实路径图和 60 秒 GIF 解释“关闭页面后仍能继续”，链接到公开安装包仓库。
- 在少量中文研究、效率工具和独立开发者社区发布体验邀请，优先找有明确研究任务的人，不做泛流量投放。
- 每周只看安装、首次同意完成、隔天回访、7 天复用四个指标；反馈集中在 GitHub Issues，问题描述不附完整导出 JSON。
- 公开更新日志和已知限制，版本更新先让试用用户导出 JSON，再让其重新加载扩展。

## 商业化顺序

当前核心功能免费：记录、路径、笔记、标签、清理、撤销和 JSON 迁移不设付费墙。留存未验证前不接支付。

留存成立后，优先测试 BYOK AI 作为可选增值能力，不代收模型费用；若仍有稳定使用，再考虑一次性支持款。订阅、团队协作、云同步和远程分析都不在这一轮。

## 上架难度与边界

- **Edge**：开发者注册免费，需 Partner Center 账号；提交后认证最长约 7 个工作日。当前包可作为首个商店候选。[官方说明](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
- **Chrome**：需开发者注册并支付一次性注册费，还要准备隐私政策、权限说明、图标、宣传图和截图；多数审核几天，最长可能数周。[注册](https://developer.chrome.com/docs/webstore/register/)、[审核](https://developer.chrome.com/docs/webstore/review-process/)
- **Safari**：需要把 Web Extension 包进带签名的 Apple App，再走 Apple Developer / App Store Connect；不是当前 Chromium ZIP 的直接上传。[官方说明](https://developer.apple.com/documentation/safariservices/distributing-your-safari-web-extension)
- **Firefox**：当前 Manifest V3 使用 `background.service_worker`，Firefox 不支持该入口，需要单独的 `background.scripts` 适配和验证。[MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)

## 暂不做

- 不投广告，不做复杂 SEO，不接远程行为分析。
- 不把基础记录、清理、撤销、导出和数据安全设为付费功能。
- 不在真实留存验证前接入模型或支付。
