# 团队与项目记忆的原生设计

本文供评估和讨论。建议由组织服务管理身份、成员和空间，由 Core 处理经验贡献、Dream 和审核。团队与项目共用现有 Scope 和 Artifact 模型，无需增加记忆类型、插件宿主、插件调度接口或独立执行器。

## 1. 实现范围与参考流程

本分支保存了[团队记忆插件](../../../plugins/team-memory/plugin.py)及其配套 Core 改动，便于对照[操作指南](../docs/workflows/team-memory-automation.md)。下文所说的现有能力以 [#3455](https://github.com/oceanbase/powercontext/pull/3455) 的 `f1ee819f5` 为准。该提交基于[组织服务 #2974](https://github.com/oceanbase/powercontext/pull/2974)，采用[账号认证 RFC #3437](https://github.com/oceanbase/powercontext/pull/3437)。[组织管理 Dashboard #2976](https://github.com/oceanbase/powercontext/pull/2976) 是独立的界面工作。下文的原生贡献流程仍待实现。

插件支持个人选择来源和目标，为每个目标单独开启投递。执行器发现新经验版本，复制到目标空间，按目标设置发起技能派生。成员可以查看投递结果和 Dream 进度，选择证据整理经验或修订技能。审核者可以批准或拒绝提案。

建议以一个跨身份场景检验原生设计。成员从个人空间分享一条已提交的经验。只有项目权限的另一位贡献者能检索副本，用它派生技能。审核者批准后，其他项目成员可以使用技能。全过程无需向项目成员开放个人空间或原始会话。

## 2. 空间与授权

| 空间 | 归属与授权 | 典型内容 |
| --- | --- | --- |
| 个人 | 组织成员激活时自动分配，按成员身份访问 | 个人经验、偏好和工作习惯 |
| 团队 | 成员当前至多归属一个团队，内容访问还需相应授权 | 通用方法、协作规范和实践经验 |
| 项目 | 成员可获多个项目的独立授权 | 项目决策、问题处理和交付经验 |

沿用[组织服务的空间分配](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/organization/application.py#L230)和[受管空间的授权资格](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/authz/scope_eligibility.py#L273)。插件允许加入多个团队，组织模型使用单一 `team_id`。切换团队会撤销旧团队授权，项目授权独立保留。团队和项目各有自己的根 Scope，无需建立父子关系。

删除重复的空间登记、个人空间分配和成员目录职责。组织管理员管理授权，内容读取、贡献、审核和制品写入分别判权。后台服务也要取得相应授权。

## 3. 能力复用与缺口

| 领域 | #3455 可复用 | 需要补充 |
| --- | --- | --- |
| 身份与目录 | 密码、Session、限定权限和范围的 PAT、邀请、成员与空间 API | 与 #2976 整合可读空间选择及管理入口 |
| 记忆生产 | Task Outcome 孵化、Experience 与 Skill 的编辑和版本历史 | 单次贡献、持续贡献、目标接收策略 |
| 跨空间复制 | Publication 的精确版本复制、摘要、幂等、来源记录和目标检索索引 | 普通贡献者的授权路径、目标维护权、送达回执 |
| 后台处理 | Processing Intent、数据库队列、任务认领与恢复 | 逐版本发现、投递状态、权限暂停和恢复 |
| Dream 与审核 | 操作定义、证据解析框架、持久化 Run、容量限制、候选复用、审核 | 发布副本作为证据、自动触发、操作级提示词、按制品版本查询进度 |
| 检索与使用 | 当前 Scope 检索、技能库、Context Prepare、部分上下文引用 | 显式多空间检索和成员级读取范围 |

## 4. 经验贡献

首期建议只允许本人向同一组织的团队或项目贡献已提交的 Experience 确切版本。个人的原始 Source、会话、Profile、Prompt、Atomic Memory、Topic Memory 和 Skill 不随之投递。团队和项目仍可直接采集本空间的 Task Outcome，独立生成经验。

[通用发布接口](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/app.py#L7346)要求来源 `artifact.share` 和目标 `scope.admin`。插件只要求授权人可读目标，再由后台身份代发。受管团队或项目禁止向后台服务授予 `scope.admin`，现有 [PAT 档位](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/authz/_pat.py#L25)也不含这两项权限。

| 方案 | 收益 | 代价 |
| --- | --- | --- |
| 放宽通用 Publication | 改动少 | 扩大其他发布场景的权限 |
| 增加限定范围的 Experience 贡献操作 | 保留通用发布契约，手动和自动路径共用复制逻辑 | 需要明确贡献授权、目标策略和所有权 |
| 目标逐条审核接收申请 | 目标可逐条控制内容 | 增加申请、待处理和审核状态 |

建议采用第二种。检查成员仍有效、来源属于本人、该版本允许分享、目标允许接收，并要求当前拥有目标 `scope.contribute`。只读成员不能写入。浏览器通过 Session 明确授权持续贡献，后台按成员与规则复核当前权限，无需保存密码、Session 或 PAT。若向工具开放贡献，还需明确 PAT 的操作和范围限制。

每个目标获得独立副本。新版本单独贡献，不能覆盖目标已做的修改。已送达的副本在来源删除或贡献者退出后保留。通用发布会[为目标制品登记所有者](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/app.py#L3042)，修订又要求目标写权。需决定如何通过 Access 授权或移交让目标空间长期维护副本，并单独保留贡献者身份。

## 5. 持续贡献与恢复

个人可以在经验详情单次分享，也可以按目标分别开启持续贡献。默认关闭。开启后只处理新提交且具有本地出处的版本，历史经验手动选择。未编辑的副本不自动转发。

[插件执行器](../../../plugins/team-memory/pc_team_memory/automation.py)逐条扫描经验和版本历史，成本随路线和历史增长。同步复制又会让目标故障影响个人提交。建议在经验提交事务中记录可恢复的待处理版本，由原生后台异步投递。[Processing Intent](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/persistence/processing_intents.py#L208)可以唤醒处理任务，仍需单独识别每个目标和确切版本，避免多次更新合并为一次唤醒后丢失中间版本。

| 逻辑状态 | 职责 |
| --- | --- |
| `ContributionRule` | 绑定授权成员、原个人 Scope、目标、开启位置、开关与暂停原因 |
| `ContributionDelivery` | 跟踪确切版本、幂等身份、送达结果和关联的 Dream 请求 |
| `ScopeContributionPolicy` | 记录目标是否接收经验、是否自动派生技能 |

这些是逻辑职责，物理表结构待评估。内容、发布记录、Run 和审核历史仍由现有服务保存。

- **重试与并发**。同一来源版本发往同一目标应复用送达结果。响应丢失、重复认领、手动与自动操作重叠都不能重复创建副本。投递失败不回滚个人经验。
- **权限变化**。发送前复核来源分享权、目标贡献权和接收策略。权限失效时暂停并显示原因。需明确恢复后是否补投暂停期间的版本。手动关闭后重开只处理新窗口。切换团队不自动订阅新团队。
- **退出与重新加入**。终止原成员的持续授权。重新加入产生的新个人 Scope 不继承旧规则。
- **派生失败**。送达与派生分别记录进度。派生重试复用确切目标副本及稳定请求键，避免再次复制。

## 6. 在目标空间沉淀记忆

[证据解析器](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/evidence/resolver.py#L390)将带有 `publication_source` 的经验标为 `unresolved`。目标能搜到副本，Dream 却无法用它正常派生技能。建议在允许的操作中将副本作为目标 Scope 内的证据叶节点，只读取确切副本，不展开个人证据链。技能引用该副本。参考[副本派生测试](../../../tests/e2e/test_dream_published_experience.py)。

| 操作 | 输入与输出 | 触发 |
| --- | --- | --- |
| `derive_skill` | 一条或多条经验生成技能候选 | 手动，或目标选择在新贡献送达后自动尝试 |
| `refine_experience` | 目标经验与独立支持证据生成修订候选 | 首期手动 |
| `revise_skill` | 目标技能与支持经验或合格反馈生成修订候选 | 首期手动，需界定可用反馈证据 |

复用 [Dream 执行与候选提交](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/dream/service.py#L185)。修订时校验写权和目标版本，自动派生只提交待审提案。补充三个操作的空间级 Prompt 选择及版本固定。将来再评估自动选材、相似度、冲突和模型预算。

## 7. Dashboard 与检索

- 空间选择器按个人、团队、项目分组。组织设置沿用成员、团队、项目与授权管理。
- 个人经验详情提供单次分享和送达记录。账号下的“我的贡献”按目标显示开关、最近送达和暂停原因。
- 共享空间概览显示最近贡献、经验与技能数量和待审提案。空间设置管理接收、自动派生和提示词。
- 经验详情展示可见来源、派生技能、整理经验和 Dream 进度。技能详情展示关联经验和修订入口。复用原生审核页。
- [Run 列表](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/server/app.py#L5556)目前按状态和操作过滤。需要按确切制品版本查询关联 Run，区分排队、处理中、失败、无变化、证据不足、待审和审核结果，避免遍历整个空间历史。

当前空间直接复用制品检索和技能库。Agent 可使用限定 Scope 的 PAT，实际操作同时受到令牌权限和当前 Access 限制。[Context Prepare](https://github.com/oceanbase/powercontext/blob/f1ee819f538a7e5f1b105431b54431e7195ad556/src/powercontext/builtin/runtime/application.py#L1262)会校验配置的上下文引用。成员个人的读取偏好不能变成全项目共享的固定引用。

后续可对齐 [RFC 2611](https://github.com/oceanbase/powercontext/pull/2611)，允许成员显式选择多个可读空间，并指定一个写入目标。跨空间检索逐空间鉴权，结果标明所属空间，打开时重新鉴权。需另外定义副本去重、排序、分页和查询预算。

## 8. 交付顺序与评估重点

1. **单次贡献与审核**。验证普通贡献者可分享、只读成员被拒绝、项目成员无需个人空间访问权即可从副本派生技能。确认贡献者离开后的维护权。
2. **持续贡献**。验证开启边界、授权撤销、切换团队、重新加入、连续修订、多副本竞争、重启与重试。观察积压、送达延迟和重复副本数。
3. **共享内容维护**。验证修订冲突、反馈证据、Prompt 版本、审核历史和维护权移交。
4. **多空间使用**。验证逐空间授权、令牌限制、读写范围分离、重复结果和查询预算。

优先讨论三项决定。目标贡献权加接收策略能否替代逐条接收审核？贡献者离开后谁能维护副本？哪些 Dream 操作可以将副本作为独立证据？这些决定会直接影响授权契约和首期验收范围。
