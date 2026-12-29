# Dashboard 业务覆盖核对

共 74 项，主线可走 47 项，部分覆盖 22 项，缺失 5 项。以设计稿中的可见操作和反馈为准。关联提案分组标明，未将原型动作当作服务端验收。

[筛选清单、代码和测试索引](dashboard-coverage.html)


## 存量 · 导航和阅读

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D01 | 部署登录与退出 | P0 · 主线 | [B32](dashboard-actions.html#deployDeep-F) | 部署 Token 登录后回到指定交接。会话轮换见 B33，退出后清除阅读上下文。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/login.html) |
| D02 | 本地免认证 | P0 · 主线 | [A03](dashboard-actions.html#local-F) | 本地免认证直接工作，隐藏账号、组织和成员令牌入口。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/session.py) |
| D03 | 入口与默认空间 | P0 · 主线 | [B34](dashboard-actions.html#entryPaged-F) | 无默认空间时搜索与翻页。无效深链见 B35，单条权限见 A 系列受限阅读场景。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/entry.html) |
| D04 | 空间选择器 | P0 · 主线 | [B44](dashboard-actions.html#scopeExpired-F) | 目录游标失效后保留关键词重新定位。星标、层级与重名路径复用工作区选择器。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/scope-options.html) |
| D05 | 显示偏好 | P1 · 部分 | [B37](dashboard-actions.html#langSettings-F) | 可切换外观、导航语言及双语观测指南。正文保留原文。样稿仅覆盖部分英文界面文案。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/preferences.html) |
| D06 | 首页概览和任务 | P1 · 主线 | [L01](dashboard-actions.html#homeTop-F) | 库存与最近交接优先，最近输入可查看来源和操作结果。阻塞时提供独立入口。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/home.html) |
| D07 | 用量与时间范围 | P1 · 主线 | [B38](dashboard-actions.html#usagePeriod-F) | 今天、7 天和 30 天切换，按日展开用途和模型。部分报告缺失见 B46。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/usage.html) |
| D08 | 记忆检索与阅读 | P1 · 主线 | [B06](dashboard-actions.html#noteState-F) | 按生命周期阅读，支持分页、搜索方式、命中依据和历史阅读。B45 按修订打开，R07 保留查询词恢复。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/notes.html) |
| D09 | 单条制品授权 | P0 · 主线 | [A16](dashboard-actions.html#record-F) | 只有单条制品权限时隐藏目录和其他记录。切换身份后重新校验访问。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/routes.py) |
| D10 | 主题记忆 | P1 · 主线 | [B04](dashboard-actions.html#topicList-F) | 按标题和正文查找，打开详情、证据与历史，可比较和恢复并返回目录。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/topics.html) |
| D11 | 交接目录 | P0 · 主线 | [B01](dashboard-actions.html#handList-F) | 首页最近交接直达正文。导航进入可翻页目录，返回保留当前页，目录次序不代表时间。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/handoff.html) |
| D12 | 交接详情 | P0 · 主线 | [B02](dashboard-actions.html#handVersion-F) | 区分已记录情况、下一步、遗漏和依据。历史版本可比较，恢复时保留已有修订。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/handoff-detail.html) |
| D13 | 导出交接 Markdown | P0 · 主线 | [B03](dashboard-actions.html#handError-F) | 下载所看修订的 Markdown。中断后重试保留目标，成功后可在浏览器下载列表查看。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/routes.py) |
| D14 | 经验目录、检索和详情 | P1 · 主线 | [B43](dashboard-actions.html#methodFailure-F) | 失败保留关键词，重试返回有效经验。按名称或正文搜索，显示上限和证据版本。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/experience.html) |
| D15 | 技能目录与正文 | P1 · 主线 | [B39](dashboard-actions.html#oldInstruction-F) | 历史指令独立阅读。长正文及服务端截断见 B40。标准技能保留结构化操作和证据。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/skill.html) |
| D16 | 历史、比较、恢复 | P0 · 主线 | [B48](dashboard-actions.html#experienceHistory-F) | 本地经验、主题、交接、画像与提示词可比较和恢复。技能冲突见 K04，原子记忆仅阅读历史。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/revision-history.html) |
| D17 | 画像阅读 | P1 · 主线 | [R02](dashboard-actions.html#profile-F) | 核对生成方式、处理窗口、原文和当时所用提示词。修订增多时按页查看。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/profile.html) |
| D18 | 手动生成画像 | P0 · 主线 | [B07](dashboard-actions.html#profileRun-F) | 生成后区分待审核、直接保存、无变化和失败。B08–B11 可分别检查结果。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/routes.py) |
| D19 | 画像提示词编辑 | P0 · 主线 | [B13](dashboard-actions.html#promptConflict-F) | 自定义预填、自动模式、校验和保存。冲突时对照现有版本与草稿，重新决定是否保存。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/prompts_editor.py) |
| D20 | 提示词目录与模板来源 | P1 · 主线 | [R04](dashboard-actions.html#prompts-F) | 按用途和来源查找，查看生效指令、模板、示例和历史。仅可编辑画像生成指导。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/prompts.html) |

## 存量 · 加工和运维

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D21 | 资料目录和关联制品 | P1 · 主线 | [B21](dashboard-actions.html#sourceGroups-F) | 按名称、ID 和资料类型过滤，分页阅读首次入库时间和关联制品。区分没有关联与无法读取。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/processing-sources-table.html) |
| D22 | 就地查看依据 | P1 · 主线 | [B23](dashboard-actions.html#sourceLost-F) | 原文失败可重试。引用仅展示标识，原文可展开结构化字段。关闭回到原处。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/evidence.html) |
| D23 | 直接生成经验和技能 | P0 · 主线 | [B41](dashboard-actions.html#batchMore-F) | 限定单类输入，加载更多材料后保留选择。最多 32 条，直接生成不产生 Dream 运行。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/method-generation.html) |
| D24 | 手动 Dream | P0 · 主线 | [K10](dashboard-actions.html#skillDream-F) | 核对 1–20 条材料，发起后跟踪运行与候选。交付和手动生成分别处理。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/generation.py) |
| D25 | 运行列表和详情 | P1 · 主线 | [B19](dashboard-actions.html#runList-F) | 按状态筛选、翻页、追溯输入和审核。B20 区分部分失败与整次失败。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/processing-runs-table.html) |
| D26 | 审核与证据 | P0 · 主线 | [B14](dashboard-actions.html#reviewList-F) | 按状态和类型进入审核。B18 查历史决定与自动审批身份，B49 和 B50 对比目标或提示缺少基线。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/review.html) |
| D27 | 修订候选及标签审核 | P0 · 主线 | [B15](dashboard-actions.html#tagReview-F) | 标签展示增删与保留。批准后正文版本不变。修改候选与并发冲突见 B16、B17。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/review-actions.html) |
| D28 | 按制品追溯处理结果 | P1 · 主线 | [B24](dashboard-actions.html#sourceOutcome-F) | 从输入、目标、保存结果进入确切版本或运行。仅显示可读取的近期结果。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/operation-outcomes.html) |
| D29 | 被动处理与来源消费 | P0 · 主线 | [B21](dashboard-actions.html#sourceGroups-F) | 进度分任务展示处理到的位置、待处理、未启用和未知。位置与保存结果单独读取。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/source-consumption.html) |
| D30 | 主题处理阻塞与重试 | P0 · 主线 | [B22](dashboard-actions.html#sourceBlocked-F) | 仅明确阻塞且允许重试时确认。受理后不重复显示按钮，可查看等待状态。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/topic-retry-form.html) |
| D31 | 上下文诊断列表 | P1 · 主线 | [R03](dashboard-actions.html#diagnostics-F) | 按时段和结果筛选，翻页查看单次准备，返回保留条件。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/context-diagnostics.html) |
| D32 | 诊断详情 | P1 · 主线 | [B25](dashboard-actions.html#diagnosticIssue-F) | 展开召回轮次、重排、预算排除和最终正文。回执不可用时保留可读内容。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/context-diagnostic-detail.html) |
| D33 | 运行时配置 | P1 · 主线 | [B36](dashboard-actions.html#servicePage-F) | 区分暂时不可检查与未就绪。展开存储、模型、后台处理和访问配置。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/runtime.html) |
| D34 | 观测指南 | P1 · 主线 | [B47](dashboard-actions.html#guideFull-F) | 从全局服务页访问双语监控指南。保留仓库两种语言的完整原文。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/observability.html) |
| D35 | 已装插件的 Dashboard 入口 | P0 · 主线 | [B26](dashboard-actions.html#pluginList-F) | 从更多进入已安装插件，隔离加载、返回和失败重试见 B27。模拟插件数据。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/plugin_pages.py) |
| D36 | 局部错误与恢复 | P0 · 主线 | [W25](dashboard-actions.html#issueHome-F) | 用量错误局部恢复，阅读不受影响。B03、B23、B43 演示下载、原文和检索重试。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/src/powercontext/server/dashboard/templates/components/read-error.html) |

## 账号与组织

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D37 | 识别部署与登录方式 | P0 · 部分 | [A12](dashboard-actions.html#unknown-A) | 已有配置分流概念。当前模板按 member_login 和 deployment_login 展示，组织开立状态不能从组织列表为空推断。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/session.py) |
| D38 | 邮箱、密码与浏览器会话 | P0 · 主线 | [A01](dashboard-actions.html#login-A) | 成员登录，错误、限流与过期后回跳。工具 PAT、旧成员 Bearer 均不作为登录选项。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/templates/login.html) |
| D39 | 邀请注册与已存在账号 | P0 · 部分 | [A05](dashboard-actions.html#join-A) | 须覆盖预览、组织确认、无效邀请及已有账号接受或拒绝。外部身份需独立响应路径。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/static/account.js) |
| D40 | 无成员关系与被移出 | P0 · 主线 | [A07](dashboard-actions.html#none-A) | 入口显示本人邀请、恢复与退出，不读取未加入组织。重新加入不恢复原授权。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/static/account.js) |
| D41 | 禁用完整面板时恢复 | P0 · 主线 | [A21](dashboard-actions.html#offline-A) | 保留独立 reset 与外部身份回应路径。检查恢复后原会话与 PAT 失效。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/__init__.py) |
| D42 | 会话、密码与再验证 | P0 · 主线 | [A19](dashboard-actions.html#security-A) | 当前和其他设备、单独退出、改密和可选撤销 PAT。关键信息提交后回列表确认。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/static/account.js) |
| D43 | PAT 签发与撤销 | P0 · 部分 | [A20](dashboard-actions.html#pat-A) | 有个人权限上限、多选、一次性密钥、回包丢失。补分页保留、权限变更和同请求重试的真实验收。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/static/account.js) |
| D44 | 从部署单用进入组织 | P0 · 部分 | [A10](dashboard-actions.html#operator-F) | 分开部署身份和组织管理员。首位管理员兑换及保留旧工作位置为设计决策，需核对开立服务。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/src/powercontext/server/dashboard/interactive.py) |

## 组织与工作区

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D45 | 成员与团队项目权限 | P0 · 部分 | [W32](dashboard-actions.html#roleLab-W) | 组织管理、空间管理、阅读、贡献和审核分开。补失去最后一项权限后的刷新与深链清理。 | [#2974](https://github.com/oceanbase/powercontext/blob/36a87222279f62bd0d053dadffe0d7d61541b419/tests/e2e/test_organization.py) |
| D46 | 仅管理的可达性 | P0 · 主线 | [W07](dashboard-actions.html#admin-W) | 从空间管理到成员角色或接收订阅，不必先打开内容。不能显示副本正文。 | [#2974](https://github.com/oceanbase/powercontext/blob/36a87222279f62bd0d053dadffe0d7d61541b419/tests/e2e/test_organization.py) |
| D47 | 成员检索、换队、移出 | P0 · 部分 | [W29](dashboard-actions.html#reassign-W) | 换队撤销原队角色，项目权限独立。需要成员搜索契约及部分写入失败回读。 | [#2974](https://github.com/oceanbase/powercontext/blob/36a87222279f62bd0d053dadffe0d7d61541b419/tests/e2e/test_organization.py) |
| D48 | 工作区、星标、层级定位 | P1 · 部分 | [W11](dashboard-actions.html#tree-W) | 有逐级导航和同名路径。补深层访问丢失和跨页星标恢复。仅继承历史交互。 | [#2975 历史](https://github.com/oceanbase/powercontext/blob/35b6b4af4414431969e7907d5e435c5d0b2065bf/src/powercontext/server/dashboard/templates/workspace.html) |
| D49 | 团队、项目目录和成员管理 | P1 · 部分 | [W19](dashboard-actions.html#projects-W) | 创建、添加和调整角色已画。补大目录、部分成功、并发变更和空态。废弃旧注册与成员 Token 流程。 | [#2976 历史](https://github.com/oceanbase/powercontext/blob/136d0944e7529021d4d717d12456443d94a2ecb6/src/powercontext/server/dashboard/organization.py) |

## 经验共享

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D50 | 当前空间授权 | P0 · 主线 | [S37](dashboard-actions.html#scopePick-S) | 固定个人或独立空间，目标仅限符合条件的组织团队或项目。确认所有作者更新、独立留存与加工。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/src/powercontext/server/dashboard/static/sharing.js) |
| D51 | 共享创建和授权分开 | P0 · 部分 | [S38](dashboard-actions.html#shareRetry-S) | 确认后创建成功而授权失败只重试后者。缺同名共享稳定识别、结果未知回读和跨会话恢复。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/src/powercontext/server/dashboard/static/sharing.js) |
| D52 | 多空间共享扩大范围 | P0 · 主线 | [S04](dashboard-actions.html#expand-S) | 新增空间列出全部受影响方，显式确认或拆分。新增项目不能自动获得授权。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/tests/e2e/test_organization_sharing.py) |
| D53 | 三类选择器与分页 | P0 · 部分 | [S21](dashboard-actions.html#grantTeam-S) | 区分可提供、可授权、可管理。缺真实游标、搜索乱序、首个空页继续、提交瞬间失权的组合验收。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/src/powercontext/server/dashboard/sharing.py) |
| D54 | 订阅、按成员自动订阅和停订 | P0 · 主线 | [S07](dashboard-actions.html#stop-S) | 手动停订优先。重授权与移除自动规则后不替用户恢复。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/tests/e2e/test_organization_sharing.py) |
| D55 | 来源停用、恢复和撤销 | P0 · 部分 | [S30](dashboard-actions.html#focusRenew-S) | 提供者恢复需逐项确认，接收方只见可用程度。缺离队重入、服务权限变化与失权重启。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/tests/e2e/test_organization_sharing.py) |
| D56 | 经验交付与回执 | P0 · 部分 | [S20](dashboard-actions.html#received-S) | 副本独立留存、源修订和本地版本分开。缺离线合并、停用副本不复活、多份授权共用一个副本。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/tests/e2e/test_organization_sharing.py) |
| D57 | 副本到技能 | P0 · 主线 | [K10](dashboard-actions.html#skillDream-S) | 交付结束不触发 Dream。另行选材、后台处理、候选审核、打开确切结果。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/tests/e2e/test_organization_sharing.py) |

## 关联提案 · Source

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D58 | 单条文本交付 | P0 · 部分 | [X03](dashboard-actions.html#inputDetail-F) | 显式 source_id，不改变订阅。需有原空间管理和读权及目标贡献权。缺范围发现、用途和视角冲突、不可交付类型。 | [#3322](https://github.com/oceanbase/powercontext/blob/ff6710fbf81af2491182e23fbc3d0f42ab7afda2/docs/zh/docs/workflows/share-sources.md) |
| D59 | 多目标部分成功 | P0 · 主线 | [X04](dashboard-actions.html#inputError-F) | HTTP 200 仍需逐目标检查。模拟首项已交付、第二项无权。格式错误则整批拒绝。 | [#3322](https://github.com/oceanbase/powercontext/blob/ff6710fbf81af2491182e23fbc3d0f42ab7afda2/tests/e2e/test_source_sharing_api.py) |
| D60 | 持续分发与主体过滤 | P0 · 部分 | [X05](dashboard-actions.html#inputFeed-F) | 不传 source_id，起点为当前末尾，只选择明确发布的文本。缺修改、版本冲突、重新订阅和历史分页。 | [#3322](https://github.com/oceanbase/powercontext/blob/ff6710fbf81af2491182e23fbc3d0f42ab7afda2/docs/zh/docs/workflows/share-sources.md) |
| D61 | 本地引用、停订和撤权 | P0 · 部分 | [X06](dashboard-actions.html#inputReceipt-F) | 引用不可再转发。正常停订仍可处理到截止点，交付授权撤销则未交付部分停止。缺授权失效、后台阻塞和恢复场景。 | [#3322](https://github.com/oceanbase/powercontext/blob/ff6710fbf81af2491182e23fbc3d0f42ab7afda2/tests/e2e/test_source_sharing_api.py) |
| D62 | 永久清除与引用失效 | P0 · 缺失 | [X06](dashboard-actions.html#inputReceipt-F) | 原文管理员清除会使全部引用失效。缺影响确认、详情 410 和已提交制品保留。是否提供清除入口需单独决定。 | [#3322](https://github.com/oceanbase/powercontext/blob/ff6710fbf81af2491182e23fbc3d0f42ab7afda2/docs/zh/docs/workflows/share-sources.md) |
| D63 | 按空间暂停资料加工 | P1 · 缺失 | [R01](dashboard-actions.html#records-F) | processing_enabled 不影响保存与分发。缺暂停、游标恢复、仅依赖已有制品的 Dream 可继续。 | [#3322](https://github.com/oceanbase/powercontext/blob/ff6710fbf81af2491182e23fbc3d0f42ab7afda2/docs/zh/docs/workflows/share-sources.md) |

## 其他开放 PR

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D64 | 结构化画像和审核 | P1 · 缺失 | [R02](dashboard-actions.html#profile-F) | 补对话摘要、属性、锁定、来源、证据与条件更新结果。禁止把历史自由文本当作结构化属性。 | [#3580](https://github.com/oceanbase/powercontext/blob/68ff00af321f5bb98ce96b076cebe9f313a3a279/src/powercontext/server/dashboard/templates/profile.html) |
| D65 | 不支持搜索模式时恢复 | P1 · 主线 | [R07](dashboard-actions.html#unsupportedMode-F) | 保留查询词，切换自动或全文检索。仅限记忆搜索的特定错误，其他错误照常处理。 | [#3563](https://github.com/oceanbase/powercontext/blob/1d6916b70f5c9d369784e8228a85884e4756759c/src/powercontext/server/dashboard/templates/components/read-error.html) |
| D66 | 经验索引与检索用量 | P2 · 部分 | [L02](dashboard-actions.html#usage-F) | 分支 Dashboard 差异为用途标签。不能由此推断经验页已有模式切换。 | [#3562](https://github.com/oceanbase/powercontext/blob/e5c7cadd22917f216f528d0429312c046b43fc3d/src/powercontext/server/dashboard/labels.json) |
| D67 | 运行时准入与后台处理 | P1 · 缺失 | [R05](dashboard-actions.html#runtime-F) | 要区分准入拒绝和真实就绪检查，补进程局部处理、阻塞与未知。 | [#3098](https://github.com/oceanbase/powercontext/blob/49008d7d8d7eaa672c527f306554f5e7284c3182/src/powercontext/server/dashboard/templates/runtime.html) |
| D68 | 诊断保留与清理 | P1 · 部分 | [R03](dashboard-actions.html#diagnostics-F) | 运维配置不等于新增清理按钮。补过期记录的列表空态与深链回退。 | [#2940](https://github.com/oceanbase/powercontext/blob/2da3495c32ad0e3ef8aa21ae5c1e90239471ad6b/docs/zh/development/dashboard.md) |
| D69 | 单条输入超出预算 | P1 · 缺失 | [R01](dashboard-actions.html#records-F) | 显示完整输入超预算、阻塞 ID 和受支持的恢复途径。不能提示仅重启或复用主题重试。 | [#2894](https://github.com/oceanbase/powercontext/blob/73ded91e9675e9d34a8972d50a88c15c3c06e60d/src/powercontext/server/dashboard/templates/components/automatic-status.html) |

## 入口和服务边界

| 编号 | 动作 | 评审 | 入口或最近页面 | 验收重点 | 依据 |
|---|---|---|---|---|---|
| D70 | DSH 内嵌面板 | P0 · 主线 | [B31](dashboard-actions.html#bridgeSession-F) | 指定会话只打开解析出的空间。无会话、会话消失和面板关闭见 B28–B30。宿主使用模拟数据。 | [master](https://github.com/oceanbase/powercontext/blob/556da1623ab54e30bb6ebb87276723cd373df0b1/integrations/dsh/plugins/powercontext/tests/dashboard.spec.ts) |
| D71 | 后台主体和个人空间治理 | P0 · 部分 | [S09](dashboard-actions.html#worker-S) | 有拉取服务缺失提示。缺服务授权换代、原请求者失权与自动审批主体失效的可解释结果。后台配置仍属运维。 | [#2974](https://github.com/oceanbase/powercontext/blob/36a87222279f62bd0d053dadffe0d7d61541b419/tests/e2e/test_organization.py) |
| D72 | 首位管理员与邀请换新 | P0 · 部分 | [A04](dashboard-actions.html#first-A) | 区分开立与加入。保留邀请替换、链接失效、剪贴板失败和敏感片段清除。组织未开不可强制注册。 | [#3455](https://github.com/oceanbase/powercontext/blob/02eae4ac0e3fd50cc0830fb6582db78527fa4faf/tests/e2e/test_account_dashboard.py) |
| D73 | 工作区浏览与回退 | P1 · 部分 | [W14](dashboard-actions.html#browse-W) | 须保留明确默认空间、加载失败、翻页和只管理不可阅读的差异。历史 PR 只供交互参考。 | [#2975 历史](https://github.com/oceanbase/powercontext/blob/35b6b4af4414431969e7907d5e435c5d0b2065bf/src/powercontext/server/dashboard/templates/workspace.html) |
| D74 | 共享管理无读权 | P1 · 部分 | [S08](dashboard-actions.html#manage-S) | 管理订阅须独立可达。核对管理员读权消失后收起内容、Dream、回执详情，同时保留可操作授权。 | [#3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3e59966f01d8ad1dc176a2a9ac46088b/src/powercontext/server/dashboard/sharing.py) |
