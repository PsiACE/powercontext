# PowerContext Dashboard 2.0 交互原型

下载分支后，用浏览器打开 [dashboard-actions.html](dashboard-actions.html#homeTop-F)。单个文件内嵌样式、脚本和示例数据，可以离线操作。保留完整目录可在原型、评审和规范之间跳转。GitHub 文件页只显示源码。

[业务清单](dashboard-coverage.md) · [设计评审](actions-review.md) · [可筛选的评审表](dashboard-coverage.html#baseline) · [字体与操作规范](ui-standards.html)

![交接目录](actions-preview/handList-1280.png)

## 建议走查

顶部选择场景和交付组合。A 表示账号入口，S 表示账号加经验共享，W 表示账号加组织与工作区，F 表示组合体验。B01–B50 用于检查现有业务，X 系列演示独立提案。组合选择只改变原型状态。

| 任务 | 打开场景 | 检查结果 |
| --- | --- | --- |
| 登录与继续工作 | [部署登录](dashboard-actions.html#deployDeep-A) · [成员登录](dashboard-actions.html#login-A) | 从登录回到指定交接，或在个人空间继续工作 |
| 阅读与下载 | [交接目录](dashboard-actions.html#handList-F) · [下载失败](dashboard-actions.html#handError-F) | 翻页后阅读并返回。失败重试仍下载指定修订 |
| 调整生成指导 | [保存冲突](dashboard-actions.html#promptConflict-F) · [生成画像](dashboard-actions.html#profileRun-F) | 保留草稿，对照当前版本。生成后审核并打开保存结果 |
| 审核与处理 | [标签](dashboard-actions.html#tagReview-F) · [处理受阻](dashboard-actions.html#sourceBlocked-F) | 标签不改变正文。重试受理后可查看处理状态 |
| 团队协作 | [权限](dashboard-actions.html#roleLab-W) · [经验授权](dashboard-actions.html#scopePick-S) | 分别检查管理、阅读、贡献、审核和授权目标 |
| 多空间使用原文 | [共享单条](dashboard-actions.html#inputDetail-F) · [订阅新资料](dashboard-actions.html#inputFeed-F) | 区分原文引用和独立留存的经验副本 |

切换场景重置业务数据。「标注」记录当前页面、组合和选择的元素，批注只在本机浏览器存储，可导出 Markdown。请勿输入真实凭据或私有资料。

## 维护

在仓库根目录重建交互稿、样式规范和评审页。业务清单是按提交固定的评审快照。

```bash
uv run --locked python design/dashboard/actions-source/build.py
uv run --locked python design/dashboard/actions-source/docs.py
```

浏览器检查使用 Chromium。第一条检查用户操作，第二条检查 B 系列在 1280、390、320 像素下的页面宽度和脚本异常。

```bash
uv run --with playwright python -m playwright install chromium
uv run --with playwright python design/dashboard/actions-source/check_continuity.py
uv run --with playwright python design/dashboard/actions-source/check_continuity.py scan
```

- `studio.html` 管理评审工具和场景。`product.html` 组合导航、内容和事件处理。
- `continuity.js`、`operations.js`、`surfaces.js`、`commands.js` 分别组织阅读与版本、加工审核、服务与宿主界面、操作反馈。
- `return.js` 负责返回位置。`standards.css` 和 `continuity.css` 定义控件与阅读布局。
- 构建从 [Dashboard 静态资源](../../src/powercontext/server/dashboard/static/) 读取品牌和已有依赖。Tabler、Tom Select、ApexCharts、Tabler Icons 的许可位于 [vendor](../../src/powercontext/server/dashboard/static/vendor/)。空间树的许可见 [Web Awesome](actions-source/scope/LICENSE.wa-tree)。

## 验收边界

存量基线为 `556da1623`。原型仅使用本地样例。权限、版本、检索、深链接、后台任务、插件和 DSH 宿主均为模拟。显示偏好只演示部分英文界面。真实服务的持久化、权限收回、并发、分页性能和宿主集成需在各自功能分支验收。
