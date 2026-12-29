# PowerContext Dashboard 2.0 设计评审

**先进入能工作的空间。** 已开组织用邮箱和密码，首次加入直达个人空间。尚未开组织的静态 Token 部署直接显示一个输入框，登录回原工作区。本地免认证继续直达。三条路径共用内容、导航与空间切换方式。成员、部署运维、工具只在各自能执行动作的位置出现。

[业务覆盖清单](dashboard-coverage.html) · [交互设计稿](dashboard-actions.html) · [字体与操作规范](ui-standards.html)

设计稿顶部是评审工具。先选场景，再用组合选择器比较各次合入。选择「＋ 标注」后点产品中的元素，批注会记录场景、组合、弹窗和屏宽，可导出 Markdown。切换场景会重置业务样例。密码、邀请码和部署 Token 为只读示意，请勿输入真实凭据。产品界面不包含评审工具。

## 成员与权限

### 在同一份名单里检查角色变化

[项目成员视角 W32](dashboard-actions.html#roleLab-F)　[团队成员视角 W33](dashboard-actions.html#teamLab-F)　[组织与工作区单独合入](dashboard-actions.html#roleLab-W)

选择评审栏里的「成员视角」，可以按当前保存的角色打开该成员看到的页面。点「返回管理视角」回到同一份名单，保留搜索、筛选和页码。预览内的操作只影响这次预览。批注附带成员姓名。这个选择器仅供本地设计评审，产品没有切换到他人账号的入口。

| 在名单上操作 | 成员看到的结果 | 判断依据 |
| --- | --- | --- |
| 项目中先看方旻，保留「管理员」 | 进入「空间管理」，可分配角色、管理订阅。没有项目正文、交付回执、Dream 或审核入口 | 允许管理项目，未授予阅读权限。工作区的可读项目里也不能出现它 |
| 返回后给方旻勾选「读者」，先取消，再保存一次 | 取消仍只看到管理页。保存后能打开订单服务、阅读经验和查看交付回执。不能发起 Dream | 弹窗里显示保存后的权限。提交后以重新读取的角色为准 |
| 切换到周溪，再切换到陈言 | 周溪可写入和发起 Dream，在当前项目不能管理订阅。陈言能审核，不能发起 Dream | 周溪在平台团队的管理资格只对该团队生效。审核仍需核对证据 |
| 移除方旻的最后一个角色 | 项目中确认「移出项目」后从名单移除。团队中确认「移除角色」后保留原行，显示「未分配」。两种情况下旧链接都不展示正文 | 项目按有效角色参与。团队成员关系独立存在，可再次分配角色 |
| [仅部分变更成功](dashboard-actions.html#limited-F) | 先保存，再从评审栏查看周溪。审核已经生效，管理未生效。返回名单后可只重试剩余变更 | 已成功的变更保留，失败的角色不能提前开放入口 |
| 将组合切到「#3455 + 组织与工作区」 | 管理员只显示「分配角色」，名单、弹窗、首页和空间管理均无订阅操作 | 交付组合和成员权限共同决定入口。切换组合会重置样例 |

**实现边界。** [角色定义](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/builtin/authz/models.py#L378-L382)决定角色所含动作。[创建空间](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/application.py#L249-L263)时，项目创建者获得管理员与贡献者，新团队初始没有成员。[共享规则](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/rfcs/3569-team-and-project-memory.md#L80-L89)还要求校验成员关系和具体目标。组织管理员可以治理成员，读写、审核和订阅分别判断。列表「权限」说明该空间角色赋予的能力，具体内容能否打开、证据是否可读、请求是否仍可提交，以服务端当前结果为准。不能把名单、星标、曾经访问过的页面或按钮是否可见当作授权依据。


### 名单与编辑弹窗

**角色回答「他在这里是什么身份」，权限回答「他能做什么」。** [团队](dashboard-actions.html#teamEdit-F)和[项目](dashboard-actions.html#grants-F)使用相同的四列。成员显示可见的姓名与账号，角色使用短标签，权限列把多个角色允许的操作合并去重。编辑动作放行尾。手机上先显示成员与操作，再列出角色和权限。

| 角色 | 权限 | 需要额外说明的时机 |
| --- | --- | --- |
| 读者 | 阅读 | 不单独解释 |
| 贡献者 | 阅读、写入 | 需要另一个角色才能审核时，在对应动作附近说明 |
| 审核者 | 阅读、审核 | 证据不可读时，在审核处说明原因与恢复方式 |
| 管理员 | 分配角色、管理订阅 | [仅选管理员](dashboard-actions.html#focusRoles-F)才提醒「仅选『管理员』无法阅读内容。可同时勾选『读者』。」没有共享功能时省略「管理订阅」 |
| 读者和管理员 | 阅读、分配角色、管理订阅 | 权限中「阅读」出现一次，不再显示提醒 |

- **操作从对象出发。** 没有角色时用「分配角色」，已有角色时用「编辑角色」。[只管理空间](dashboard-actions.html#teamAdmin-F)时也进入「成员与权限」。团队成员移除全部角色后仍在团队中。项目成员失去最后一个角色时，确认按钮写「移出项目」。
- **上下文已经给出的词可以省掉。** 团队和项目页共用「添加成员」。组织与空间的管理范围不同，组织名册保留「组织管理员」。账号 ID 用于分配角色，成员 ID 用于自动订阅。两者不能互填。
- **没有结果与没有权限要分开。** 「未分配」表示团队成员尚无角色。查询失败时应提示重试。不能看到姓名时只用可见的账号 ID。不能从管理权推断能看项目正文。
- **实现依据。** [角色定义](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/builtin/authz/models.py#L378-L382)与[共享 RFC](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/rfcs/3569-team-and-project-memory.md)决定操作边界。表格概括角色授予的常用操作，具体内容和共享目标仍须逐项验证。若将来存在不同授权来源，只在需要区分来源和撤销影响时展开说明。


## 返回与操作位置

**在内容左上角找返回，在标题右侧找创建，在对象所在行找编辑，在表单底部找提交。** 返回入口只保留一个，箭头后直接说出目的地。进入详情时保留进入它的列表状态。对话框只关掉当前层，页面跳转才改变当前位置。

### 四条可直接标注的路径

| 入口 | 试用动作 | 返回时应看到 |
| --- | --- | --- |
| [N01 搜索技能](dashboard-actions.html#pathSkill-F) | 打开「验证请求追踪链路」→ 展开修订历史 → 打开修订 1 → 头像 → 账号安全 → 个人访问令牌 | 第一次回到具体技能的修订 1，保留展开的历史。再点「返回技能目录」仍有「追踪」和命中项。浏览器前进可以回到同一修订 |
| [N02 查找同名团队](dashboard-actions.html#pathSearch-F) | 选择第二个「基础架构」的成员与权限，返回后清空关键词，翻到第二页，再进团队并返回 | 左上只出现「返回团队列表」。按团队 ID 找回原行，保留查询词或页码。若从[空间管理](dashboard-actions.html#teamAdmin-F)进入，同一处显示「返回空间管理」，不依赖组织管理权 |
| [N03 接收订阅](dashboard-actions.html#pathReceipt-F) | 打开项目副本 → 选择经验发起 Dream → 返回项目副本 → 返回接收订阅 | 保留订单服务和订阅状态。离开发起页不会启动任务。对照从经验目录直接打开副本，此时应返回经验目录 |
| [N04 日常概览](dashboard-actions.html#pathHome-F) | 从最近保存打开记忆，返回后改从记忆目录搜索「响应」并打开一条记忆 | 第一次返回空间概览，第二次返回带搜索词的记忆目录。直接打开[记忆深链接](dashboard-actions.html#readNote-F)有目录读权时回目录 |

### 各类动作放在哪里

| 作用范围 | 桌面与窄屏共同约定 | 例外与限制 |
| --- | --- | --- |
| 查看上一级 | 顶部导航下方、内容标题上方靠左。滚动长文时保留。用同一左箭头、字号与触控区。长标题仅视觉截断，辅助技术可读全文 | 概览没有上一级。短横屏优先让出阅读空间。仅有单条制品权限时，不推断父列表权限 |
| 进入另一处 | 顶栏切空间和全局区域，页签切同组视图。列表中打开详情用标题、整行或明确的右向入口 | [已发布技能](dashboard-actions.html#skillPublished-F)从审核结果进入后，左侧返回审核收件箱，右侧「技能目录」是另一个目的地 |
| 查找和翻页 | 搜索始终先于筛选或处理记录。上一页、下一页固定在列表底部右侧。窄屏空间不足时筛选换行 | 不把成员目录、可授权团队和仅可管理的接收方混成同一个查询。目录分页只记查询条件、游标和稳定对象标识，无需全量展开 |
| 创建和提交 | 创建团队、添加成员、新建共享、创建令牌放在标题区右边。窄屏长按钮折到标题下。单个对象的权限、编辑、撤销紧随该行 | 表单提交与创建入口分开。对话框取消在左、提交在右。材料预览的关闭回到原触发点。弹窗关闭不产生新的页面历史 |
| 返回后的定位 | 恢复搜索、筛选、页码、滚动和焦点。可见行短暂淡色定位，减少动态效果时关闭。长文保留阅读修订与展开状态 | 原对象移出结果集时留在有效列表，权限不足时重新获取可用入口。不要根据旧的行号直接打开另一个对象 |

### 实施边界与验收

- **#3455** 提供同一套返回位置和会话内来源记录。账号安全的三个页签共享进入账号前的工作位置。登录完成后的安全 GET 恢复沿用服务端白名单。邀请码、密码、一次性密钥、写请求和未提交的表单值不得写入浏览器历史。
- **#3569** 在共享与接收端记录明确的接收目标和来源页面。查看副本后回到实际入口。管理权不授予正文读权，停订与撤销的返回不会重复执行写入。
- **Organization & Workspace** 为团队、项目及名册保留查询、筛选、游标和来源行。管理页不重复叠加「返回个人空间」与「返回团队列表」。显式切换空间时清理旧的详情和选择。
- **验收**优先核对桌面与 390 px 下的四条路径，再检查 320 px、浏览器前进后退、键盘焦点、同名团队、失权和空页。浏览器后退按访问顺序，页面返回指向任务来源。同组页签替换当前位置，避免在两个页签间反复后退。

**原型边界。** 评审链接定位场景与交付组合。页面历史仅在本次打开的样例内工作，重置场景、刷新或切换身份不恢复旧任务。原型通过内存对象模拟权限检查，真实实现仍需服务端在返回时重新验证目录、记录、具体修订与角色。跨登录恢复、游标失效后的定位和并发失权需要单独的端到端验收。


## 提示与打断

**先呈现对象、当前状态和可执行操作。** 只在缺少某条信息会影响当下选择时主动提示。功能介绍不设必读状态，不连播，不盖住用户的工作。反复访问不弹欢迎层、不追加教学步骤。

[普通工作首页](dashboard-actions.html#homeTop-F)　[授权共享](dashboard-actions.html#focusGrant-F)　[接收订阅](dashboard-actions.html#focusPartial-F)　[团队角色](dashboard-actions.html#focusRoles-F)　[技能目录](dashboard-actions.html#skills-F)

| 用户此刻的需要 | 展示位置和时机 | 设计样例 |
| --- | --- | --- |
| 知道当前情况 | 在对象旁直接显示名称、状态或可执行动作，正常时避免重复解释 | [技能目录](dashboard-actions.html#skills-F) 正常时提供「处理记录」。有任务时显示「Dream 处理中」。[局部读取失败](dashboard-actions.html#statusError-F) 只在该处提供重试 |
| 弄清规则 | 短问题作为可选展开入口。可点击、触摸或用键盘打开。展开不重置输入、不发起提交 | [用量](dashboard-actions.html#usage-F) 估算口径、[技能生成](dashboard-actions.html#focusHelp-F) 结果去处、[共享](dashboard-actions.html#focusShare-F) 同步与留存。K15 是供评审查看的展开状态，普通进入默认收起 |
| 决定是否继续 | 在选中对象后直接展示影响，靠近提交动作，无需展开或悬停。改变对象立即重算 | [W31](dashboard-actions.html#focusRoles-F) 只选管理员时说明如何获得阅读权限。[A30](dashboard-actions.html#focusPat-F) 选全部资源才提醒未来授权也生效。密码重置会退出全部设备并撤销令牌，提交前必须看得到 |
| 确认不可追回的后果 | 复用当次提交的表单，在原处核对对象与用途。避免连续确认弹窗 | [S29](dashboard-actions.html#focusGrant-F) 明示所有作者、独立留存、Dream 提炼和已交付副本不追回。[扩大范围](dashboard-actions.html#expand-F) 列出全部受影响接收方，允许另建共享。切换接收方后旧确认失效 |
| 确认保存成功 | 更新原对象。普通成功反馈短暂出现，鼠标悬停或键盘焦点停留时保留，允许关闭 | [S33](dashboard-actions.html#focusSaved-F) 成功提示消失后仍能从来源清单判断结果。新建共享可以停在未授权状态，不自动进入第二个弹窗 |
| 恢复失败或不确定的操作 | 保留错误与补救入口，避免用短暂消息承载关键结果。部分成功明确哪些仍需处理 | [权限部分更新](dashboard-actions.html#limited-W)、[生成超时](dashboard-actions.html#generationTimeout-F)、[材料不可读](dashboard-actions.html#materialError-F)。超时先核对结果，不自动重试。首次密钥必须允许保存后再关 |

### 按需展示的业务边界

[共享 RFC](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/rfcs/3569-team-and-project-memory.md) 要求把来源可用性和订阅意愿分开。后台对每条变更经验拉取最新有效版本，跳过失效版本，不补历史。源修订号与副本的本地修订号独立。

- **提供者**在 [S28](dashboard-actions.html#focusShare-F) 看到具体暂停项，普通保存不会恢复。具备权限后，点 [恢复空间共享](dashboard-actions.html#focusRenew-F) 核对受影响的所有接收方。移除全部来源可以暂停同步。
- **接收方**仅看到 [部分暂停](dashboard-actions.html#focusPartial-F) 或 [全部暂停](dashboard-actions.html#focusPause-F)，不披露对方的来源名称。仍显示订阅选择与有权读取的已有副本。恢复来源不会替手动停订者重订。
- **审核点**为无需阅读说明即可完成正常操作，后果在提交前可见，异常在手动处理前不消失。390 px 下检查选择器、弹窗和键盘操作，320 px 下检查长名称与按钮换行。

交互稿使用本地样例。暂停、恢复、成员权限及提交结果用于评审信息呈现，实际服务端仍须验证授权、版本和操作结果。


## 团队检索与授权

### 共享经验更新与共用原始资料

**空间页说清共享什么，全局页管理共享关系。** 「来源记录」指输入资料 Source。「包含的空间」指一份共享明确选中的 Scope。「共享内容」指经验更新等制品。空间树只负责定位，父子关系本身不扩大授权。

| 用户意图 | 入口和动作 | 边界 |
| --- | --- | --- |
| 让订单项目持续收到本空间的新经验 | [S37 共享经验更新](dashboard-actions.html#scopePick-F) → 订单服务 → 确认用途 → 授权 | 每次选一个接收方。订阅生效后拉取变更经验，原始资料、其他制品和子空间均不在范围内。对方可保留副本、提炼技能，无法据此访问提供者的技能 |
| 让两个项目订阅同一组空间的经验 | [S02 新建共享](dashboard-actions.html#new-S) → 选择多个空间 → [S01 逐一授权](dashboard-actions.html#out-S) | 接收方适用同一范围。新增空间时[列出受影响的接收方](dashboard-actions.html#expand-S)。若仅一个项目需要，另建共享 |
| 给其他空间共享一条原文 | [X01 来源记录](dashboard-actions.html#commonInput-F) → 订单回放记录 → [X03 共享单条](dashboard-actions.html#inputDetail-F) | #3322 提案。目标获得本地引用，可以独立加工。已有订阅不变 |
| 持续分发后续文本 | 来源记录页工具栏 → [X05 分发后续资料](dashboard-actions.html#inputFeed-F) → 选择接收空间与范围 | 仅接收订阅后明确发布的合格文本。可按发布时的相关主体过滤，不补发历史记录 |
| 同一项目只接收经验，不接收技能 | [X02 分类型授权](dashboard-actions.html#otherFamily-F) → 选平台团队并勾选用途 → 切到技能更新 → 切回经验更新 | 远期概念。切换类型清空目标和同意状态，按类型显示授权。已有经验授权、自动订阅和停订记录不迁移。技能的许可和交付规则未定义，无法提交 |

**制品扩展。** [RFC 3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/rfcs/3569-team-and-project-memory.md#L28-L50) 规定经验和将来的技能分别授权。首期只读展示类型。支持多种制品后，按类型独立确认授权、订阅和使用条件，明确每种的版本、留存、撤销和证据规则。快捷入口查重也需纳入类型，避免一个项目已订阅经验就无法再选技能。X02 只演示交互。

**Source 的权限和生命周期。** [#3194](https://github.com/oceanbase/powercontext/pull/3194) 和 [#3322 工作流](https://github.com/oceanbase/powercontext/blob/ff6710fbf/docs/zh/docs/workflows/share-sources.md) 仍在提案阶段。X01、X03–X06 是为这些提案设计的界面，独立于 #3569。原空间需要管理与阅读权限，接收空间需要贡献权限。提交前明确接收空间的读者能看到完整原文和元数据。接收方获得自己的记录 ID 和处理位置，不能再次转发引用。

- 行内「查看原文」核对材料与确切制品版本。「共享单条」带上当前 Source ID。「分发后续资料」位于目录工具栏，省略 Source ID。两条路径都需选择接收空间。服务端需提供符合条件的目标发现与分页、可见订阅列表以及管理能力。不能用同名资料推测跨空间关系。
- [X04 部分交付](dashboard-actions.html#inputError-F) 先确认用途再提交。按目标列出已交付和失权，保留成功结果。格式错误整批拒绝。响应状态成功也要检查每一项。
- [X06 接收与停订](dashboard-actions.html#inputReceipt-F) 区分交付进度与本地加工进度。普通停订仍可处理截止点之前的资料，交付授权失效会阻止未完成的交付。已交付引用保留，永久清除原文会让引用失效，已生成的制品保留。#3569 已交付的经验副本可以独立留存。

### 接收方的选择和授权


**经验只共享到团队或项目。** 个人空间和独立空间提供经验。成员明确授权给自己在本组织内所属且可读的团队，或参与且可读的项目。团队和项目各自决定是否订阅。成员、独立空间、整个组织和外部地址均不可选，目标专属空间由服务端解析。参见 [#3569 来源校验](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/sharing.py#L176-L182) 和 [目标校验](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/sharing.py#L205-L216)。

| 在模拟稿中操作 | 页面应该如何回应 |
| --- | --- |
| [S34 从个人空间共享](dashboard-actions.html#scopeShare-F) → [S37 直接选目标](dashboard-actions.html#scopePick-F) | 点击「共享经验更新」，弹窗中当前空间只读。直接搜索并选择一个目标，确认留存与加工用途，再按「授权给订单服务」。不要求命名、选来源或预先保存。取消不创建共享，成功后留在原空间，提示实际订阅状态 |
| [S35 已授权与可选目标](dashboard-actions.html#scopeExisting-F) | 「压测工具」和「压测报告」原本一起共享给两个项目，项目行显示订阅状态和「管理」。点击平台团队并确认，只授权「压测工具」。已有两项目和「压测报告」的设置不变 |
| [S36 暂无可选团队或项目](dashboard-actions.html#noDestination-F) | 当前成员仅有项目管理权、无阅读权限，也未加入团队。解释加入资格及阅读要求，提供「我的组织」。不出现来源表单，不写入空配置 |
| [S38 只重试授权](dashboard-actions.html#shareRetry-F) | 选中团队或项目后确认。模拟首次创建成功、授权失败。留在弹窗提示未授权。重试复用已保存的共享，不重复创建。若改变目标，清空同意选项并重新核对 |
| [S02 全局新建共享](dashboard-actions.html#new-S) | 只有从「共享」新建时才需要指定来源，可命名并组合多个个人或独立空间。先保存共享，再分别为所需的团队或项目授权 |
| [S06 按成员自动订阅](dashboard-actions.html#rule-S) | 先确定接收团队或项目，再用提供者的成员 ID 匹配后续明确授权。成员 ID 不能用来指定投递对象，手动停订优先 |


**一次确认，两次服务操作。** [创建共享](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/sharing.py#L332-L349)和[授权目标](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/sharing.py#L399-L421)是独立操作。快捷入口只在用户确认后写入。模拟稿使用自动名称和单一来源，按当前空间和目标查重。实现时以稳定标识和版本复核授权，避免名称相同导致误选。若需要跨会话识别快捷创建的配置，服务端需提供关联信息，不能靠名称推断。授权结果未知时先回读，订阅生效不表示副本已经交付。

**查找框先回答要把什么授予谁。** 同一名管理员可能要调整组织成员、给同队成员加角色，也可能只想把经验共享给所在团队。入口保留在发起动作的对象旁边，不用先去星标空间里找团队。团队名称用于识别，授权对象须有稳定的身份。

| 用户正在做什么 | 可以找到谁 | 从哪进入，选中后发生什么 |
| --- | --- | --- |
| [W28 查团队](dashboard-actions.html#teamSearch-F) | 组织管理员在本组织按团队名或团队 ID 查找。同名返回两行。项目另设目录 | 组织设置 → 团队 → 输入「基础架构」→ 选 team_005 → 成员与权限。返回保留关键词和页码。输入「team_infra」定位另一个同名团队 |
| [W29 分配或换队](dashboard-actions.html#reassign-F) | 可分配团队，另有「未分配」。不以操作者能读哪些空间为限 | 成员行 → 当前团队 → 搜索 → 明确选中新队。检索不会自动选第一项。确认前说明旧团队角色撤销、项目角色保留、新队权限另授。成功后定位该成员 |
| [W23 仅管理团队](dashboard-actions.html#teamAdmin-F) | 仅显示已分配角色的成员。新授权使用确切账号 ID | 空间管理 → 平台团队 → 成员与权限 → 分配角色。账号不在本队时拒绝，不能在这里越权换队。组织管理员可由成员行编辑角色 |
| [W30 查找同队主体 · 提案](dashboard-actions.html#roleFinder-F) | 只查此团队内可授权的活跃成员，展示姓名与主体 ID。隐藏邮箱和其他团队 | 输入「方」选未授权成员，或「周」编辑已有角色。未命中不泄露其他组织或团队的身份。提交前重新判断成员是否仍在队以及操作者能授予哪些角色 |
| [S21 授权共享](dashboard-actions.html#grantTeam-F) | 所属且可读的团队，或参与且可读的项目。成员最多在一个团队。组织管理权不会打开全部团队 | 我的共享 → 选择团队或项目 → 团队 → 输入「平台」。点击候选后复核类型、名称、ID、留存与加工用途。切到项目后旧选择和确认全部清空。已授权时返回共享详情管理 |
| [S24 管理订阅](dashboard-actions.html#teamTargets-F) | 同组织且有直接管理权的目标，团队还须为本人所在团队。内容读权单独判断 | 接收订阅 → 更换项目或团队 → 输入「平台」→ 选择。只有管理权仍可订阅、停订和配置按成员规则。无查看内容或发起 Dream 按钮 |

**建议在 #3569 落地的查询行为。** [共享选择接口](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/sharing.py#L34-L109) 当前按 Scope 标题包含查询词来检索，每轮取 25 个候选。接口先选候选再做批量授权判断，返回空列表仍可能有后续游标。授权弹窗里写「团队」不会自然地按类型查询。组织名册搜索也不能直接复用这个接口。

1. 共享来源用 source，只取个人或独立空间，要求管理和读取。授权目标用 recipient。接收方管理用 target，并遵守 readable。空查询展示第一批符合条件的结果，输入变更丢弃原游标，过期请求不得覆盖新结果。列表留在输入框下方，确认键固定在弹窗底部。
2. 建议在服务端分页前加接收方类型筛选，或用已授权的成员归属按 owner ID 定位本队，再由 recipient 复核。仅过滤 TomSelect 已加载的一页会漏掉后面的团队。未扩展前保留标题查询和继续加载。[S26 空页继续](dashboard-actions.html#moreTeams-S) 与 [S27 失败重试](dashboard-actions.html#teamError-S) 是两种状态，后者不前进游标。
3. [选项控件](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/static/scope-picker.js#L24-L61) 以 scope_id 识别选项。[提交和回填](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/static/sharing.js#L158-L221) 对 source 用 scope_id，对 recipient、target 回填用 owner_id，授权提交 owner_kind、owner_id 和共享预期版本。显示名称不参与去重。前端隔离组织、模式、关键词、类型和权限上下文，提交结果以服务端复核为准。
4. [S25 未分配](dashboard-actions.html#unassignedTeam-S) 引导联系组织管理员。[S22 在队无读权](dashboard-actions.html#teamUnread-S) 引导申请空间读权。[S23 确认时换队](dashboard-actions.html#grantChanged-S) 选团队、勾选、确认后提示未授权，保留来源并重新选择。此前保存的接收方副本继续留在原空间。无法确认归属时只显示不可用，不从匹配数推断成员身份。
5. [组织服务](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/application.py#L666-L684) 的同队姓名列表不足以授权。W28/W29 需要组织管理员可用的分页、名称和 ID 检索，W30 单独需要受限主体查询。建议默认只按输入词查本队，限制返回字段和页长，授权提交再次验证。没有 W30 时保留 W23 的确切主体 ID 路径。

**决策点**　是否允许只有团队空间管理权的成员通过姓名匹配到本队主体 ID？建议允许有查询词的受限查找。若不开放，W23 仍可独立交付。无论选哪条，组织完整通讯录均不下发。

## 技能阅读、处理与审核

**「技能」应直接打开可读的技能库。** [空间概览](dashboard-actions.html#homeTop-F) 的技能数字进 [K01 技能目录](dashboard-actions.html#skills-F)，经验数字进经验目录。两者共用「经验与技能」一级入口。已保存技能、待审核候选和 Dream 记录都有独立去处。阅读是主任务，处理状态在需要核对时再展开。

| 验收动作 | 期望结果 |
| --- | --- |
| [K01](dashboard-actions.html#skills-F) 搜索「追踪」→ [K02](dashboard-actions.html#skillDetail-F) 阅读 → 返回 | 保留搜索与结果页。正文按用途、步骤、校验要求排列，显示稳定名称与修订。来源和版本关联放在右侧，窄屏移到正文之后。第 3 个技能获批后可验证翻页返回。真实检索上限 200，达到上限提示缩小范围 |
| [K05](dashboard-actions.html#materialError-F) 切换两份材料 | 仅失败的材料出现提示。关闭回到阅读位置。[K14](dashboard-actions.html#onlySkill-F) 只允许精确版本及获准引用，隐藏范围、相邻条目、版本列表和用量 |
| [K03](dashboard-actions.html#skillHistory-F) 比较修订 → 填原因恢复 | 必须有该制品的替换能力，历史内容与当前不同，写入时校验当前头版本。新建修订并保留全部历史。[K04](dashboard-actions.html#skillConflict-F) 提交时版本变化则拒绝并展示新差异。[K08](dashboard-actions.html#skillReader-F) 只读不出现写入动作 |
| K01 查看处理状态 → [K06](dashboard-actions.html#skillProcess-F) 核对版本关联 | 目录默认看推导技能，详情默认看修订技能。可切换标签操作，当前空间的处理状态不随搜索改变。区分作为输入、作为目标、成为结果、仅标签内容基准。示例展示目标与结果。一次最多 6 条运行，没有匹配不能推断从未发生。[K07](dashboard-actions.html#statusError-F) 局部失败不阻断阅读 |
| [K09](dashboard-actions.html#skillDirect-F) 直接生成 | 技能从资料或正式经验中择一种。经验还可选有效记忆。只包含本页勾选的 1–32 条，切换类型清空选择。生成原因仅为元数据。无 Dream 记录。分别演示候选、[K12 没有新增](dashboard-actions.html#noChange-F) 和 [K13 超时待确认](dashboard-actions.html#generationTimeout-F)，120 秒超时后不自动重试 |
| [K10](dashboard-actions.html#skillDream-F) 项目提炼 → 刷新 | 技能只能勾选本空间经验，可同时选择项目副本和本地经验。精炼经验则选有效记忆或经验中的一种。本页 1–20 条。交付、发起、完成和审核独立。无审核权只看到运行与待审状态 |
| [审核者](dashboard-actions.html#review-F) 查证据 → 拒绝或批准 → [K11](dashboard-actions.html#skillPublished-F) 打开结果 | 拒绝必须给原因。批准打开当次保存的确切修订，即使后续有更高版本。保存到空间不等于安装到工具。候选修订、批准、拒绝分别由服务端决定可用性 |

核对依据为 [方法目录](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/templates/methods.html)、[技能正文](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/templates/skill.html)、[生成请求](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/generation.py)、[修订](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/revisions.py) 和 [审核读回](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/review_reading.py)。

## 存量业务核对与未展开项

[存量 37 项逐项评审](dashboard-coverage.html#baseline) · [全部 74 项](dashboard-coverage.html) · [独立提案的缺失项](dashboard-coverage.html#missing)

**先看正在处理的内容，再决定下一步。** 从首页打开最近交接，直接阅读。这次要找另一条记录时，从「交接」进入目录。类似的列表、详情和证据弹窗使用相同的返回位置。关闭弹窗继续阅读，返回目录保留筛选、页码和定位。切换身份或失去权限后不恢复受限内容。

| 意图 | 推荐走查路径 | 结果与例外 |
| --- | --- | --- |
| 阅读与导出交接 | [B01 目录](dashboard-actions.html#handList-F) → 第二页 → 阅读 → 返回 · [B02 历史修订](dashboard-actions.html#handVersion-F) → 下载 Markdown | 文件名与内容对应所选修订。[下载失败](dashboard-actions.html#handError-F)保留版本。恢复产生新修订，重新确认下一步是否适用 |
| 查找记忆 | [B06 合并记录](dashboard-actions.html#noteState-F) → 查看合并结果 · [B45 精确修订](dashboard-actions.html#noteVersion-F) · [B04 主题目录](dashboard-actions.html#topicList-F) | 记忆按状态查找，保留搜索方式与命中依据。[不支持搜索模式](dashboard-actions.html#unsupportedMode-F)可改用全文检索。原子记忆只读历史，主题可恢复 |
| 核对经验与技能 | [B48 经验修订](dashboard-actions.html#experienceHistory-F) · [B39 历史指令](dashboard-actions.html#oldInstruction-F) · [B41 直接生成](dashboard-actions.html#batchMore-F) | 未启用时禁用提交。加载材料可保留勾选，切换输入类型清空旧选择。直接生成不创建 Dream 记录 |
| 调整提示词与生成画像 | [B13 并发编辑](dashboard-actions.html#promptConflict-F) → 保存 → 核对最新版本与草稿 · [B07 生成画像](dashboard-actions.html#profileRun-F) → 审核 → 打开已保存修订 | 自动模式使用默认指导。保存指令不触发生成。另见[直接更新](dashboard-actions.html#profileReady-F)、[无变化](dashboard-actions.html#profileQuiet-F)与[失败重试](dashboard-actions.html#profileFailed-F) |
| 审核与修订 | [B14 审核目录](dashboard-actions.html#reviewList-F) → 正文或标签 → 批准或拒绝 → 重新查看决定 | [修改候选](dashboard-actions.html#draftChange-F)只增加候选版本。[冲突](dashboard-actions.html#editConflict-F)保留草稿。[替换已有目标](dashboard-actions.html#replaceReview-F)与[缺少基线](dashboard-actions.html#unknownReview-F)分开呈现。[标签批准](dashboard-actions.html#tagReview-F)保留正文版本 |
| 排查加工 | [B21 来源](dashboard-actions.html#sourceGroups-F) → 关联制品或原文 · [B22 阻塞](dashboard-actions.html#sourceBlocked-F) → 查看原因 → 重试 → 进度 · [B19 运行历史](dashboard-actions.html#runList-F) | 只有明确的阻塞项提供重试，受理后等待后台执行。区分无关联、读取失败、尚未观察、部分失败和已发布 |
| 核对用量与诊断 | [B38 逐日用量](dashboard-actions.html#usagePeriod-F) · [B25 回执不完整](dashboard-actions.html#diagnosticIssue-F) · [B36 运行时](dashboard-actions.html#servicePage-F) | 统计比较随时段变化，缺失值不填零。召回、重排、预算与最终正文可分别打开。准备成功不代表模型采用。观测指南保留双语原文 |
| 兼容接入 | [部署登录回跳](dashboard-actions.html#deployDeep-A) · [无默认空间](dashboard-actions.html#entryPaged-A) · [已装插件](dashboard-actions.html#pluginList-F) · [DSH 会话](dashboard-actions.html#bridgeSession-F) | DSH 宿主与插件均为模拟，固定会话只能进入解析出的空间。插件随安装状态显示，故障时返回 Dashboard。没有启用旧的共享插件 |
| 显示设置 | [B37 显示设置](dashboard-actions.html#langSettings-F) → 语言与外观 | 仅模拟部分界面英文切换，业务正文保留原文。完整本地化需要对应语言包 |

场景内使用独立样例，权限、版本、游标、冲突以及后台处理均由浏览器模拟。目录规模、持久化、服务校验、真实插件与宿主联调仍需实施验收。

**建议回归。** [技能搜索返回](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/test_dashboard.py)、[历史指令恢复](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/test_dashboard_profile_handoff.py)、[生成](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/test_dashboard_generation.py)、[Dream](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/test_dashboard_dream_actions.py)、[审核](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/test_dashboard_review_reading.py)、[处理证据浏览器场景](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/e2e/test_dashboard_operation_outcomes_browser.py)、[组织共享](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/e2e/test_organization_sharing.py)。另补同名跨页、页内过滤为空但游标仍在、旧查询晚到、提交前换队、仅管理无读取、手动停订后重新授权。分别在 A、S、W、F 四个组合验收，移动端检查弹窗底部确认、键盘焦点和回退位置。


## 空间概览与用量

[首页](dashboard-actions.html#homeTop-F)　[用量](dashboard-actions.html#usage-F)　[内容增加](dashboard-actions.html#longer-F)　[缺少可比记录](dashboard-actions.html#missingUsage-F)　[局部读取失败](dashboard-actions.html#issueHome-F)

**先确认空间里有什么，再决定继续哪项工作。** 例外是无内容的首次接入、没有内容读权的管理入口和读取异常。首次接入直接给出下一步，管理入口不显示库存，读取异常在受影响内容之前说明。库存只覆盖当前 Scope，不合计子空间。

在 1120 × 808 的产品视口中，六类库存从距顶部约 202 px 处开始。第一行每个数字都是目录入口，记忆和主题记忆分开，经验与技能共享目录。累计来源与近七天准备次数在第二行，避免混合时间口径。最近交接从约 310 px 处开始。没有交接时，最近保存直接接在统计下方。桌面可从统计行进入用量，手机可从「更多」或页面下方的「Token 用量」进入。首页完整图表默认收起，查看趋势多一次操作。

**比较两个对象，只表达一次结果。** 原始材料和参考内容左右对应，颜色与下方每日柱状图一致。以可比较的原始材料为分母，差值 9,380 除以 28,000 得 33.5%。百分比和绝对值共用一个「估算变化」标签，避免箭头暗示环比。增加时显示「增加」，不可比时不显示空图或零值。模型实际报告的输入、输出、向量单列，未报告保留缺失状态。

## 阅读与弹窗

| 用户动作 | 展示位置 | 返回和状态 |
|---|---|---|
| [连续阅读记忆](dashboard-actions.html#versions-F) | 桌面目录与正文并排。手机「浏览其他记忆」按需展开，修订历史放在正文后 | 切换条目保留本页搜索，切换空间清掉选择。[仅单条读权](dashboard-actions.html#record-A) 隐去目录与历史 |
| [阅读经验](dashboard-actions.html#localRead-F)、[项目副本](dashboard-actions.html#copy-F)、[交接](dashboard-actions.html#handoff-F) | 正文使用独立页面。适用条件、交付回执或交接范围放在右侧，手机排在正文后 | 从接收订阅进入副本，返回接收订阅。从经验目录进入则回目录。回执不打开原件 |
| [临时核对](dashboard-actions.html#related-F) | 保留页面，仅展示当前材料和版本 | Esc 或返回交接，焦点回到触发按钮 |
| [就地审核](dashboard-actions.html#quickReview-F) | 单层弹窗，底部放完整审核、拒绝、批准并发布 | 选择批准或拒绝后，操作区显示后果和确认。返回核对保留证据展开状态，Esc 第一次退出确认，第二次关闭弹窗 |
| [设置 PAT](dashboard-actions.html#sampleToken-A)、[扩大共享范围](dashboard-actions.html#expand-S) | 桌面居中，手机底部弹出。只滚动表单，标题与主操作始终可见。多选列表放进表单正文 | 再次验证选「返回修改」保留名称、权限、范围和天数。一次性结果需显式保存或复制。共享扩大时展示受影响的接收方 |

### 间距和验收

- **首页**　桌面页首 24 px，标题区与概览间隔 20 px，六类库存行高 56 px。手机页首和标题间隔 16 px，库存分两行，每行 44 px。
- **阅读**　正文最大宽度 660 px，字号 16 px，行高 1.85。标题和版本间距 8 px，段落间隔 12 px，小节前留 24 px。长文本保留自然滚动，次级信息不抢占正文列。
- **弹窗**　普通表单宽度上限 520 px，简短确认 440 px。桌面左右内边距 24 px，手机 16 px。手机底部主操作最小高度 44 px。用短视口和长名称验证下拉选项、错误消息及操作区是否可达。
- **边界**　均为模拟页面。修订历史为阅读样例，不包含全部版本比较与恢复流程。真实软键盘、读屏、浏览器后退、权限变化后的数据重查和服务端写入仍需在产品中验收。

## 2.0　导航与操作

**取消常驻侧栏。** 用户进入某个空间后，第一行回答「我在哪里、用谁的身份」，第二行回答「我在这里可以做什么」。打开账号、共享或组织时，空间内的横向导航随之退出。首页把最常用的工作放回首屏，保留星标直达。记忆目录仅在阅读时与正文并列。

[空间首页](dashboard-actions.html#home-F)　[部署 Token](dashboard-actions.html#solo-F)　[项目首页](dashboard-actions.html#projectHome-F)　[深层路径](dashboard-actions.html#starlight-F)　[账号菜单](dashboard-actions.html#menu-F)　[组织成员](dashboard-actions.html#org-F)　[深色外观](dashboard-actions.html#evening-F)

### 对照 Eleken 的六个问题

[Eleken 的 Admin Dashboard UI 案例](https://www.eleken.co/blog-posts/admin-dashboard-ui)提出六类高频问题。下表把它们转成可在原型中复核的操作。案例是设计参考，不能替代 PowerContext 用户研究。

| 常见问题 | 本稿处理 | 建议现场验证 |
|---|---|---|
| 进入后找不到起点 | [W01](dashboard-actions.html#home-F) 首要按钮打开最近交接。当前任务旁边只放有权处理的事项。[D08](dashboard-actions.html#withoutHandoff-F) 缺少交接时优先最近保存。[A29](dashboard-actions.html#onboard-A) 首次接入另有空态 | 看三秒后能说出当前空间和下一步。切换到部署身份，检查是否误导其创建个人账号 |
| 留白多，工作密度低 | 交接有底色，审核、近期记录与星标用对齐和分隔线。名册每位成员一行，身份与团队归属同行，更多动作在行尾 | [W15](dashboard-actions.html#orgMember-F) 找人 → 换队 → 为同一人分配角色。记录重新搜索次数和是否需要翻页 |
| 数字缺上下文 | 空间库存和近七天的准备次数分开展示。「统计口径」解释计算和筛选差异。用量复用原材料与参考内容的同窗对照 | 点击库存进入目录，检查状态筛选差异。后台没有可比时间窗时不展示涨跌和节省金额 |
| 页面之间像几套产品 | Tabler 的字体、图标、表单、多选、菜单、弹窗和表格保持一致。跨页主操作在标题右侧，作用于单条记录的动作跟随该记录 | [D04](dashboard-actions.html#readNote-F) 打开第二条记忆 → 头像 → 账号安全 → 返回。检查是否仍为刚才的条目 |
| 深色模式辨识困难 | [D06](dashboard-actions.html#evening-F) 单独调整次级文字、星形、头像、链接和状态色，状态附文字 | 深浅主题分别检查焦点、表单禁用态、弹层、图标及操作后状态。常规文字对比度目标 4.5∶1，关键控件 3∶1。仍需完整无障碍验收 |
| 发现问题后还要重新找对象 | [D07](dashboard-actions.html#quickReview-F) 打开当前候选的依据，可查看完整审核页，也能确认后直接处置。[W27](dashboard-actions.html#limited-W) 只核对未完成的角色变更 | 取消不改变业务结果。发布成功后同一空间的待审核标记消失。无证据读权、版本冲突或结果不明时应停止提交并回查 |

### 保留的操作习惯与新增成本

- **空间。** 品牌回到当前身份的合法起点。空间名、Ctrl/Cmd + K 和当前星形保持在顶栏。首页前三个星标一步直达，完整列表由「查看全部」进入。其他桌面页的星标快捷项收在「星标空间」里，比常驻侧栏多一次展开。移动端从空间选择器访问全部星标。无星标时显示收藏入口。
- **日常工作。** 记忆、主题记忆、经验与技能、画像、交接、审核均属于当前 Scope。[D05 更多](dashboard-actions.html#toolMenu-F) 仅收来源、Dream、用量、诊断和有权配置的提示词。观测用户多一次展开，保留专业页面深链接。若工作中持续依赖这些页面，应优先验证打开频率和找回成本。
- **身份。** 账号安全、会话、密码和 PAT 从头像直达。右侧全局操作只出现有权访问的入口。单一管理资格直接显示「组织设置」或「空间管理」，[D01 多种资格](dashboard-actions.html#owner-F) 合为「管理」菜单，内部仍分开。只有管理权也可以进入[接收订阅](dashboard-actions.html#manage-S)。
- **共享。** 从空间点击「共享经验更新」直接选择目标，已授权的行提供「管理」，目标方管理员看到「管理订阅」。[S20](dashboard-actions.html#received-F) 将目标项目、提供者、订阅和已核实的副本放在一起。按成员预订阅独立放在旁边，避免误认为某一份共享的开关。没有副本时不宣称交付结果。
- **恢复。** 从全局页返回时保留来源空间、目录定位、所选条目和滚动位置。切空间、退出、失权或身份变更要使旧返回目标失效。生产需基于稳定 ID、版本与当前授权重新读取。离线样例只模拟页面内返回及部分错误状态。

### 统一界面与交付约束

桌面内容最大宽 1152 px，主体和导航共用左右边界。14 px 常规控件，16–17 px 分区标题，26 px 页标题。控件圆角 8 px，分组 12 px。主色用于当前路径和下一步，警告色留给异常与需要确认的后果。头像、部署终端、本地设备各有身份标记。手机保留空间、头像、概览、记忆、经验与技能，其他空间动作进入「更多」，全局操作进入菜单。阅读目录可收起。

这是交付后的统一设计目标。#3455 在现有导航容器中交付身份、登录与返回能力。#3569 的共享和订阅继续有完整的直达页。Organization & Workspace 在同一个业务 PR 内接手统一导航布局、首页和星标，不为外观另开 PR。组合切换展示各阶段可用能力，外观统一使用 2.0，不能据此推定各分支当前已经有此布局。

**评审边界。** 场景使用本地数据和模拟身份。手动切换场景等于重新装载示例，不跨场景保存业务修改。


**入口评审**　[A28 账号菜单](dashboard-actions.html#menu-F)　[W11 深层空间](dashboard-actions.html#tree-F)　[W15 组织成员](dashboard-actions.html#orgMember-F)　[W17 团队管理](dashboard-actions.html#teamEdit-F)　[W05 项目管理](dashboard-actions.html#grants-F)　[W23 仅管理团队空间](dashboard-actions.html#teamAdmin-F)。第 04 节列出每个入口的可操作路径和权限依据。

**动线评审**　[W01 继续交接](dashboard-actions.html#home-F)　[W24 对照首页](dashboard-actions.html#baseline-F)　[A29 工具接入](dashboard-actions.html#onboard-A)　[W26 换队后授权](dashboard-actions.html#teamFollow-W)　[W27 部分生效](dashboard-actions.html#limited-W)　[S18 授权给一个项目](dashboard-actions.html#oneGroup-S)　[S19 订阅](dashboard-actions.html#afterSub-S)　[S20 副本回执](dashboard-actions.html#received-S)

## 01　先走两遍

| 路径 | 操作 | 结束条件 |
|---|---|---|
| [A01 成员登录](dashboard-actions.html#login-F) | 登录 → 个人空间 → 顶栏切换「订单服务」→ 经验与技能 → 阅读 → 账号菜单 | 记忆属于当前项目。切到账号安全后能返回刚才的空间。无须先经过组织门户 |
| [A02 单独使用](dashboard-actions.html#solo-F) | 使用部署 Token 登录 → 本地工作区 → 记忆 → 阅读 → 切换独立空间 | 无成员、邀请、PAT、团队或共享导航。右上角明确共享身份。无需开组织 |
| [A03 本地](dashboard-actions.html#local-A) | 从已启用的本地 Dashboard 直达内容 | 没有登录、退出、成员或 PAT。显示设置可用 |
| [A04 从单独使用到组织](dashboard-actions.html#first-A) | A02 身份菜单「开始团队协作」查看说明 → 运维在受支持接口签发首次邀请 → 受邀人注册 → 个人空间 → 邀请成员 | 原有独立空间、授权和部署默认值不动。旧会话不升级。参考 [A10 运维视角](dashboard-actions.html#operator-F) |
| [W07 只管理项目](dashboard-actions.html#admin-F) | 空间管理 → 订单服务 → 成员与权限或管理订阅 | 无须从可读目录找到项目。只授管理权不能浏览项目内容 |
| [S04 扩大共享范围](dashboard-actions.html#expand-S) | 查看新增来源与订单、搜索两个接收方 → 改为单独共享新增来源 → 仅授权给订单 | 只有相同接收范围才复用共享。新建来源、加入其他项目均不自动扩大 |
| [S05 拉取](dashboard-actions.html#in-S) | 订阅 → 停订 → 开启成员规则 → 检查停订状态 | 授权、订阅与实际交付分别可辨。手动停订一直有效，除非明确重新订阅 |
| [S10 交付后](dashboard-actions.html#copy-F) | 查看副本回执 → 合选副本与本地经验 → 发起 Dream → 刷新状态 → [S13 审核者](dashboard-actions.html#review-F) 核对证据并决定 | 切到 S13 代表换人。交付独立成功，未批准的候选不能成为正式技能 |

## 02　登录页由部署决定，首屏由身份与权限决定

**代码观察。** [settings.py](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/settings.py#L416-L431) 对启用 Dashboard 的 enforced 部署要求静态 Token。[factory.py](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/factory.py#L632-L670) 会在存储及认证条件满足时构造账号服务，即使尚无组织。[session.py](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/session.py#L42-L135) 根据账号服务和静态 Provider 分别决定两个入口。[登录模板](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/templates/login.html#L33-L60) 在两者都有时折叠 Token。结果是未开组织的人也可能先看到无法使用的密码框。登录失败、空成员列表和缺少个人空间都不能证明部署未开组织。

**建议 #3455 在服务端渲染入口时做一次判断。** 可沿用现有登录页上下文，避免新增公开组织查询。只向未登录浏览器输出可用方式、优先方式和适用的帮助链接，不给组织名、邮箱、成员数或待兑换情况。若部署要求隐藏是否开立，改为显式配置首选方式。先判 Dashboard 是否启用，再判访问模式和真实可用方式。

| 可靠状态 | 首屏和动作 | 恢复或变化 |
|---|---|---|
| Dashboard 关闭 | 无常规工作区。保留符合条件的 [A21 独立恢复页](dashboard-actions.html#offline-A) 和 [A11 外部邀请](dashboard-actions.html#external-A) | 恢复完成回客户端。外部路径由宿主逐请求提供已验证 user 身份，不在页面粘贴 Bearer |
| 已启用且本地 disabled | A03，直接工作，沿用原本地边界 | 不新增远程匿名入口。组织存储与访问配置不兼容时遵从服务启动约束 |
| 静态 Token 可用，账号服务不可用或尚未开立 | A02，直接显示部署 Token。签发首邀仍属此态 | 可信加入链接可单独进入 A04。无公开注册或强制开立 |
| 已开立且账号服务可用 | A01，邮箱、密码、我有邀请码、忘记密码。部署运维折叠，限支持静态认证时 | 登录失败保留所选方式和合法返回目标。凭据不在两种表单之间转填 |
| [A12 状态未知](dashboard-actions.html#unknown-A) | 明示状态不可用，保留已知可用的方式和重试 | 不猜测未开立，不引导初始化。无可用方式时说明联系部署运维 |
| 已登录但未加入 | [A07](dashboard-actions.html#none-A) 我的组织。已有独立读权时提供「继续使用独立空间」 | 不取部署默认空间。不展示组织名册或 PAT 签发。账号安全可用 |
| 已有账号待接受 | [A06](dashboard-actions.html#pending-A) 组织名、当前邮箱、接受与拒绝。拒绝需确认 | 接受后重读组织会话再进入个人空间。无邀请码时不要求填写 |
| 活跃成员 | 首次个人空间，有效深链接优先。新空间给接入工具和首次记录指引 | 缺权限保留退出、切换、邀请或管理路径。不用读目录为空推断无管理权 |
| 被移出或降级 | [A19](dashboard-actions.html#security-A) 保留有效会话，[W09](dashboard-actions.html#removed-W) 仅在有可靠移出信号时说明原因 | 移出撤销受管授权与全部本地 PAT。再次加入分配新个人空间，不恢复旧授权。降级只收起组织治理，复核剩余直接角色 |
| 部署运维 | A10，直接进入原有可用空间，身份菜单提供退出。运维说明只对具备对应部署能力者出现 | 不能凭部署身份进入账号、组织名册、共享或项目内容。切换成员身份须显式退出或使用独立浏览器环境 |

**开立不是登录步骤。** 单库首版至多一个组织。部署管理员凭 `server.admin` 调用 [POST /v1/org-bootstrap](https://github.com/oceanbase/powercontext/blob/02eae4ac0/openapi/powercontext.yaml#L56-L82)，只签发未关联组织的邀请。兑换成功才开立并授予首位管理员身份。当前部署兼容 Cookie 仅限 Dashboard，不能拿去调用该 Bearer 接口。A02 的折叠说明不发开立请求。A04 区分首邀需要预览增加安全的用途标记，目前预览只给邮箱、名称和 slug。未补齐前统一写「确认邀请并设置密码」。

## 03　凭据、深链接与错误恢复

| 凭据 | 实际用途 | 页面边界 |
|---|---|---|
| 部署 Token | 静态共享服务身份。POST /dashboard/session 换取进程内兼容会话 | 仅供原有部署工作。Cookie 不存 Token 明文。进程重启、轮换、过期或副本切换可能需重新登录。退出只销毁该兼容会话 |
| 历史成员长期 Bearer | #2974 和历史稿采用的账号方案。#3437 讨论过渡，#3455 替换了未发布草案 | 不提供旧注册、令牌换密码、轮换旧 Token 或粘贴成员 Bearer 的入口。不承诺旧草案数据库可升级 |
| 成员浏览器会话 | 密码登录或兑换邀请后获得 HttpOnly Cookie。账号读写与授权请求遵守对应会话、同源和 CSRF 契约 | 当前会话、其他会话、退出、改密、再次验证、PAT。共享管理员身份不能伪装为此会话 |
| 个人 PAT | 每个 Agent、CLI、MCP 单独命名。成员当前授权、权限档和资源范围取交集 | 仅工具接入。Scope ID 用于定位，无授权效果。工具无权管理组织、会话、授权或再次签发。无「项目 Token」 |
| 外部 user | 已认证宿主携带 Authorization，按外部身份确认邀请 | 保留 /dashboard/organizations 特例，不冒充本地密码会话，不提供本地重置 |
| 后台服务主体 | 服务端指定，接收端拉取须有目标贡献等资格 | 仅展示可核验状态。不得让用户填执行身份或把服务权借给 Dream 请求者 |

- **邀请。** [A22](dashboard-actions.html#invite-A) 输入新邮箱，返回邀请码时私下交付 `/dashboard/join#code=…`，预览核对绑定邮箱，设置 15–256 字符密码，保留空格。片段取出后从地址栏清除。注册成功直接进入返回的个人空间。回包丢失先同邮箱登录，重复兑换 409 不再注册。[A23](dashboard-actions.html#existing-A) 已有账号返回待处理邀请，不造链接。[A13](dashboard-actions.html#invalid-A) 提供重新获取或登录。无 SMTP 发送承诺。
- **恢复。** [A08](dashboard-actions.html#reset-A) 明示由部署运维核验身份后通过 CLI 或获授权的运维接口签发 30 分钟单次链接。重发使旧链接失效。重置后全部会话和 PAT 失效，重新登录并逐工具签发。常规改密保留替换后的当前会话，其他设备退出，可选同时撤销 PAT。组织管理员无默认重置入口。
- **工具。** [A20](dashboard-actions.html#pat-A) 默认选择指定空间、read、受配置约束的有效期。另有 contribute、review、workspace。all_authorized 需明确提示未来授权也可能生效。新签发要求活跃成员，所选空间需可读。超过十分钟的敏感动作按服务端要求就地再次验证并保留非敏感草稿。展示一次密钥，关闭清空。[A27](dashboard-actions.html#restore-A) 同内容同幂等键重放只取元数据，无法再次显示密钥，撤销后另签。
- **首屏顺序。** [routes.default_scope](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/routes.py#L432-L473) 已优先保留显式 Scope。无显式目标时成员会话只读 `/v1/my/org-session`，403/404 后不尝试部署默认。结合 `/v1/my/orgs` 与 `/v1/my/org-membership-requests` 分流，查不到权限时不臆测原因。非成员凭据的原有默认路径 `/v1/scopes/default` 仍受发现及内容权限约束，[A17](dashboard-actions.html#empty-A) 缺省为空只列可读空间。最近与固定只改变建议顺序，不改默认绑定。
- **深链接。** [navigation.reading_return](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/navigation.py#L141-L201) 当前允许 home、profile、handoff-detail、notes 及各自限定参数，证据和下载回原记录。[A09](dashboard-actions.html#stale-A) 保留确切修订。新增共享、账号页、管理目标和候选详情须各自登记安全 GET 返回规则，跳转前重验，禁止任意 URL、邀请码、恢复码、写动作或自动重放。切空间只保留兼容的列表与类型，丢弃上个空间的对象、游标、选中证据与未提交动作。
- **失权。** 401 重新认证。仅再次验证要求就地验证。403/404 对不可见目标统一给 [A15](dashboard-actions.html#denied-A)，清除旧标题、内容、抽屉、快捷项与旧请求，不能偷偷切到另一空间执行。[A16](dashboard-actions.html#record-A) 仅有制品读权时允许精确记录，不披露父空间、邻居、统计或目录。409 刷新差异再确认。429 遵守 Retry-After。503/超时保留独立可读分区和重试，不渲染成空数据。[A26](dashboard-actions.html#retry-A) 查询失败不得提示重新加入。
- **退出。** 由当前凭据走各自注销，完成后清空敏感显示、页面缓存、选择与身份相关快捷项，返回当下配置对应的登录页。失败时提示尚未确认退出并允许重试。返回历史页、跨标签页恢复与 BFCache 恢复均应重验，退出浏览器不等于撤销工具令牌。

依据来自 [会话与兼容登录](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/interactive.py#L190-L236)、[账号脚本](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/static/account.js#L170-L313)、[签发约束](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/account_auth.py#L520-L577)、[组织事务](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/organization/application.py#L305-L394) 与 [凭据传输测试](https://github.com/oceanbase/powercontext/blob/02eae4ac0/tests/e2e/test_account_transport.py)。

## 04　一套工作界面

**工作区是浏览入口，空间是当前 Scope。** 组织直接拥有团队和项目。成员最多在一个团队，可同时参与多个项目。团队和项目各有专用 Scope。个人和独立空间不因参与项目被迁移。保留既有独立空间的层次浏览能力，不增加受管子 Scope、任意绑定、旧共享插件或调度配置。

| 位置 | 负责的动作 | 边界 |
|---|---|---|
| 品牌与首页 | 回到当前可用工作空间。先展示当前库存，再提供交接和可执行任务，完整用量图可展开 | 把账号安全页从日常工作路径移开。仅有管理能力可回管理页 |
| 顶栏 | 空间类型图标、名称、Ctrl/Cmd + K、星标。账号菜单含组织关系、密码与会话、PAT、显示设置、退出 | 只有一个默认选择时无需强制选择。账号、组织、共享页标明全局位置和返回入口，不显示会误导写入目标的当前空间选择器 |
| 空间内横向导航 | 记忆、主题记忆、经验与技能、画像、审核、交接。运行时、观测和配置进入「更多」 | 继续沿用原有内容阅读和独立错误处理。仅按真实能力显示操作。全局页若保留空间链接，明确所指空间 |
| 工作区 | 星标与最近项目、我的团队和项目、个人与独立空间。点击可访问的项目直接进记忆，详情里看权限、复制 Scope ID、接入工具 | 不把项目详情变成每次中转页。只管理的项目走空间管理，不能为方便发现放开内容目录 |
| 协作 | 我的共享按提供者组织。接收订阅按团队或项目管理 | 来源、授权接收方、管理目标与日常切换是四种发现语义。来源空间入口固定当前来源，由成员选择目标。接收方从团队或项目进入时固定接收目标 |
| 管理 | 组织设置含成员、邀请、团队、项目。空间管理含指定空间授权和订阅 | 普通成员看自己与允许的团队信息。全组织名册限组织管理员。无权枚举成员时用已知主体或受限查询 |
| 移动端 | 全局菜单与当前空间的「更多」分离，空间与身份留在顶栏。操作换行，确认对象在按钮之前 | 390 px 下全程可达。长 ID 可换行和复制，正文、错误和撤销后果不靠悬停显示。维持中英文与明暗主题能力 |

**角色按操作合成。** [角色定义](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/builtin/authz/models.py#L378-L412) 中贡献者和审核者都含读权，相互不蕴含。管理角色本身没有读权。单件制品权限仍单独验证。下表按目标空间判断，不推广到本人所有空间。

| 主体 | 入口与动作 | 不能顺带获得 |
|---|---|---|
| 组织管理员 | [W04](dashboard-actions.html#org-W) 邀请、换队、创建团队与项目、治理角色。可恢复无人管理项目的直接授权 | 成员记忆、订阅、发布、运维恢复。不能降级或移出自己 |
| 团队成员、项目参与者 | 可读空间从工作区打开。项目创建者初始获得管理与贡献，团队新建时为空 | 换队撤销旧团队授权，项目不受影响。加入新团队后仍须按需分配角色 |
| 直接 scope.admin | [W07](dashboard-actions.html#admin-W) 角色治理，[S08](dashboard-actions.html#manage-S) 管理接收。团队还要在队，项目需有效直接资格 | 不显示项目内容、来源、交付正文或 Dream。组织角色不能代替直接管理授权 |
| 管理加读取 | [S17](dashboard-actions.html#reader-F) 查看获准副本，可订阅 | 缺贡献时不给发起 Dream，缺审核时不给批准 |
| 仅读取 | [W08](dashboard-actions.html#viewer-F) 阅读项目。本人符合资格的来源可授权给这个项目 | 无权让该项目自动订阅或写目标。个人 PAT 仍受限 |
| 贡献者 | [W03](dashboard-actions.html#project-W) 阅读与贡献，具备输入制品读权及本地加工许可后可请求 Dream | 不能代替审核者或订阅管理员 |
| 审核者 | [S13](dashboard-actions.html#review-F) 核对候选、版本、目标归属和可读证据，批准或拒绝 | 未授贡献权不能发起 Dream。证据失权则暂停决策 |

团队和项目的成员表使用「成员、角色、权限、操作」。角色调整展示将新增和移除的角色，涉及多项写入时逐项核对结果，不能把多次绑定写入描述成原子批量更新。移出、更换团队和授权须按确切成员或绑定标识提交。提供者规则用组织成员 ID，Access 角色使用账号 ID，空间使用 Scope ID，三者不可互填。样例用短标识展示，生产界面应显示授权允许的名称和可复制标识。成员重入时不得用相同邮箱找回旧授权。

### 从操作意图寻找入口

| 想做的事 | 从哪里开始 | 结果与防误操作 |
|---|---|---|
| [A28 改密码、查设备、撤销 PAT](dashboard-actions.html#menu-F) | 任一页右上角「林青」及头像 → 盾牌「账号安全」或钥匙「个人访问令牌」 | 菜单首行用邮箱确认登录身份。组织关系另起一组，退出独立放底部。密码、设备和令牌属于登录者，切换组织页面不改变凭据归属 |
| [W11 找到深层 Scope](dashboard-actions.html#tree-F) | Ctrl/Cmd + K → 独立空间 → 定位当前。展开「开发环境」下的分支并点「加载更多」 | 点击箭头只展开，点击行才切换，星形只收藏。每个分支独立翻页。左、右折叠与展开，P 切换星标，Enter 进入，Esc 离开 |
| [W12 区分同名空间](dashboard-actions.html#lookup-F) | 搜索「回归验证」→ 对照两条上级路径 → 点第二条的「定位」 | 定位仅展开可见路径，仍停留在之前的空间。点击目标后才能改变页面。不可见祖先不拼接名称或补出空节点。PAT 与共享的选择值必须是稳定 ID |
| [W13 使用星标](dashboard-actions.html#favorites-F) | 顶栏星形收藏，首页显示前三项，「查看全部」打开完整星标。也可以从 [W14 工作区](dashboard-actions.html#browse-F) 进入 | 星标跟随登录身份。独立部署用户也能收藏和浏览自己的层级，不显示组织条目。星标不改变部署默认值、工具写入位置或权限 |
| [W15 调整组织角色](dashboard-actions.html#orgMember-F) | 组织设置 → 成员 → 搜索或按角色筛选 → 行尾更多 | 「所属团队」直接可点。更多菜单放更换团队、修改组织角色和移出组织。危险动作使用独立确认，展示姓名、邮箱与影响。本人没有移出自己或修改自身组织身份的菜单 |
| [W16 团队](dashboard-actions.html#teams-W) → [W17 成员与权限](dashboard-actions.html#teamEdit-W) | [W18 添加团队成员](dashboard-actions.html#teamAdd-W) → 搜索已有组织成员 → 核对原团队、新团队 → 确认 → 另行分配角色 | 归属与授权是两次独立操作。将周溪从平台团队转到基础架构，旧团队的阅读与管理同时撤销，订单服务的贡献角色保留。归属更新成功后即使授权失败，名册仍应显示此人及「未授权」 |
| [W19 项目](dashboard-actions.html#projects-W) → [W05 成员与权限](dashboard-actions.html#grants-W) | 添加项目成员 → 选择组织成员 → 选择角色 → 保存。已有成员点 [W20 编辑角色](dashboard-actions.html#addAccess-F) | 不单独写入空项目成员记录。尝试只保留苏遥的管理角色，确认界面需显示「撤销阅读」与读权影响。撤销最后一个角色要二次确认。多个项目的授权不互相影响 |
| [W21 尚未加入](dashboard-actions.html#invites-W) | 组织设置 → 邀请。邀请邮箱与在册成员分开 | 邀请成功不计入团队名册。新账号只展示一次兑换信息，已有账号在自己的「组织邀请」中确认。不得为未加入者预写角色 |
| [W22 在队成员](dashboard-actions.html#teamRoster-F) 与 [W23 团队空间管理员](dashboard-actions.html#teamAdmin-F) | 成员在团队空间或「我的组织」查看同队姓名。只有管理权时从顶栏「空间管理」直达角色和订阅 | 只有在队姓名不能反推出账号 ID、邮箱或组织通讯录。直接管理者可管理目标的角色，换队由组织管理员完成。没有内容读权时不显示团队记忆、交付正文或 Dream |

### 设计与接口的交界

- **导航。** 内容页显示当前空间与星标。全局页只显示「切换空间」和可返回的工作位置，选中另一个空间即结束当前浏览并进入其首页。管理员在顶栏工作区附近可直接进入组织设置或空间管理。头像菜单的组织链接是辅助路径。邀请待处理才出现数量提示。部署运维和本地模式分别使用终端、设备图标，不伪装成员头像。
- **深层目录。** [#2975 切换逻辑](https://github.com/oceanbase/powercontext/blob/35b6b4af4/src/powercontext/server/dashboard/static/scope-navigation.js) 保存最多 40 个星标、6 个最近项目，2.0 在首页显示 3 个。按身份只存 ID，恢复时重新解析名称。[原树组件](https://github.com/oceanbase/powercontext/blob/35b6b4af4/src/powercontext/server/dashboard/static/scope-tree.js) 将定位路径插入已展开的树，保留兄弟节点分页游标。设计稿使用这个组件，样例最深五级，未设置五级产品上限。缩进宽度受容器限制，窄屏显示上级名称。团队和项目专用空间仍是独立入口。
- **谁可以找谁。** [组织服务](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/organization/application.py#L666-L684) 的同队名单只返回姓名。组织管理员需要有分页、检索、团队及组织身份筛选的受限名册。目标管理员仅看授权允许的主体摘要。若没有受限主体查找接口，退化为精确账号 ID，并由服务端核对在队或在组织资格。未授权的输入统一提示无法选择。不能在浏览器下载全员列表再隐藏邮箱。
- **角色编辑。** 一个成员的一行可包含多个直接绑定。服务端需按主体聚合后分页，或提供完整的按主体查阅能力，避免跨页漏掉角色。实际更新仍使用每条绑定的 ID、版本和请求标识。保存前重新读取差异，部分成功时保留已完成结果并列出失败项。手动撤销阅读而保留贡献或审核时，仍有读权，应展示最终效果。组织级调整、空间角色与成员预订阅使用各自的标识。
- **验证边界。** 桌面、390 px 与 320 px 分别核对键盘、下拉菜单遮挡、重名长路径、切换前后的焦点与行内动作。样例名册以每页五行演示分页，树响应和星标存储使用场景内存。真实延迟、跨标签同步、跨登录持久性、批量写入部分失败与实时收权留给产品集成验收。

### 完成一件事后，人应该留在哪里

**建议采用 [W01 工作优先](dashboard-actions.html#home-F)。** 旧用户先认出当前空间和上次停下的位置，新成员先接入工具。首页最显眼的按钮只做一件事。交接中的「下一步」直接引用交接内容，不能根据用量、最新时间或条数推断任务是否完成。没有交接就把最近保存提到前面。没有数据且没有写入权限时引导换空间或联系管理人，不让用户创建无效的写入凭据。

[W24 指南顺序](dashboard-actions.html#baseline-F) 和 W01 使用相同的示例空间、用量数据和内容。W24 是顺序对照示意。按[当前首页约定](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/development/dashboard.md#首页提供概览和入口)，四个概览框和完整用量图先于交接。W01 把异常保留在最前，六类库存与来源、准备次数紧随其后。交接和有权处理的事项位于最近保存之前，完整比较图默认收起。代价是看用量多点一次。若保留现有约定，可在空间标题旁放「打开交接」，不改下方顺序。两种方案均保留用量页和完整比较口径。制品库存、待审和准备次数取独立统计。[W25](dashboard-actions.html#issueHome-F) 用量读取失败时只重试相应区域，保留内容和其他成功的统计。

| 入口和意图 | 用户看到的动作 | 如何确认结果，失败如何继续 |
|---|---|---|
| [A29 首次保存](dashboard-actions.html#onboard-A) | 个人空间 → 创建个人访问令牌 → 核对工具、权限与范围 → 签发 → 复制并关闭 | 仅此写入入口预选个人空间和 contribute，可改成只读。账号内创建默认 read。令牌只展示一次，回到个人空间复制 ID。签发成功不等于工具已配置，刷新仍无记录就保留检查提示 |
| [W01 继续工作](dashboard-actions.html#home-F) | 打开交接 → 核对关联材料 → 关闭 → 回到交接 | 保持当前 Scope。有交接时右侧优先待审核，其次有确切回执的项目副本，最后才是可读主题。手机按概览、交接、可处理事项、最近保存、星标顺序阅读 |
| [W26 给新队员授权](dashboard-actions.html#teamFollow-W) | 换队结果定位到周溪 → 为周溪分配角色 → 预览读权 → 保存 | 归属首先落地。关闭授权面板不会回滚归属。团队页仍显示未分配，可从该行继续。项目以直接角色判定参与，不出现换队步骤 |
| [W27 一项授权失败](dashboard-actions.html#limited-W) | 保存审核和管理两个变更 → 查看部分生效 → 核对剩余变更 → 保存 | 以重新读取的角色为准。已成功的审核不重发，管理留待明确确认。此处模拟多次角色写入的部分失败，若接口提供原子替换则直接展示整笔结果 |
| [S04 只分享新增来源](dashboard-actions.html#expand-S) | 看到现有两方都将获权 → 改为单独共享新增来源 → 命名、保存 → [S18 选择团队或项目](dashboard-actions.html#oneGroup-S) | 只带入手选的新增空间，目标留空。换目标清空用途同意。按钮写明目标，原共享保持独立。从空间页开始可直接返回原空间 |
| [S19 已订阅](dashboard-actions.html#afterSub-S) → [S20 有回执](dashboard-actions.html#received-S) | 查看项目经验 → 打开具体副本 → 核对版本、用途 → 选择证据发起 Dream | 两个场景独立模拟。没有副本记录时不承诺排队中、已交付或零交付。只有管理权限时不提供副本、回执与 Dream 入口。保留成功记录的查看路径，停订不追回副本 |

**实现归属。** A29 和普通登录后的合法返回随 #3455。全局首页顺序调整建议随 Organization & Workspace 交付，W24 可用作此前的保守方案。#3569 自带独立的来源、授权和接收管理页面，业务状态不依赖首页改版。两侧合入后再根据同一能力判断显示空间内的快捷动作。给多次写请求的结果提示保留明确的主体、目标和可继续操作，避免一个「保存成功」让用户误解权限或进度。

**可用性对照。** 让首次用户完成接入并指出尚未确认的状态，让返回用户找到交接依据，让管理员给周溪换队并授予贡献，让提供者只向订单项目开放新增来源。分别记录首击位置、完成用时、误授权和需要提示的次数。W01 与 W24 交换试用顺序，再补一个查看七日用量的反向任务。优先排除越权和错误理解，再比较效率。这里列的是评审方法，尚无真人研究数据。


## 05　共享用四个独立结果表达

| 阶段 | 页面及状态 | 失败、撤回与恢复 |
|---|---|---|
| 提供者授权 | [S02](dashboard-actions.html#new-S) 来源限本人个人或独立空间，管理加读。选中整个 Scope 意味着包含所有作者变更经验的最新有效版本，修订可能含旧文字。全局新建先保存共享，空间内直接选择有资格且可读的目标 | [S03](dashboard-actions.html#consent-S) 独立留存及本地 Dream 用途默认不勾。每份共享对所有目标同范围。扩大前列出全部受影响授权并提交匹配的 grant IDs 与版本。变化后 [S15](dashboard-actions.html#version-S) 重读，不自动扩大 |
| 目标订阅 | 已授权待订阅、手动订阅、规则订阅、手动停订分开。指定成员规则默认关闭，可先于授权设立，需提供者有该目标读权 | 仅对明确授权的目标和经验生效。规则停用仅停止依赖它的订阅。手动停订优先。成员离开后重入不复活旧同意。不同目标独立 |
| 拉取与交付 | 每次核验来源、确切版本的 artifact.share、目标资格、订阅和指定服务的贡献权。从双方生效或新增来源时的进度开始，不补历史。以目标副本和确切回执判断已交付 | [S09](dashboard-actions.html#worker-S) 未配置服务可明确说明。已配置不能证明健康或有权。无回执不能推断失败、零交付或积压。重放不重复交付。停订、撤销或删除原件不追回副本。撤销一个目标不影响其他目标 |
| 加工与审核 | 副本可读即完成交付。人工选副本和本地经验启动独立 Run。queued/running → succeeded 可能得到 proposed、no_change、needs_evidence。候选按当前审核状态显示，批准后才有正式技能 | failed 保留副本和运行，明确重试产生新运行。不确定受理用同请求键和输入找回原 Run。不自动加工、不重做发布。原请求者失权不能借后台主体提交。证据止于本地副本，不回源 |

**当前可用数据。** [sharing.py](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/sharing.py) 给管理目标提供 readable。[sharing.js](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/dashboard/static/sharing.js#L263-L285) 同时按 readable 显示查看经验与 Dream 跳转，需要独立判断贡献及操作可用性。这是入口误导风险，未据此判定后端越权。[回执](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/src/powercontext/server/organization/sharing.py#L431-L454) 按目标副本与修订读取，来源字段按当前原件读权投影。概念稿把回执放入副本详情。现有 API 不能从一条订阅直接得出完整交付历史、最后成功时间或可公开的作者目录。

## 06　接口缺口与规模

| 交付者 | 现有依据 | 需补齐的最小信息或行为 |
|---|---|---|
| #3455 | 登录上下文、账号会话、我的组织、待确认邀请、组织会话 | 服务端生成登录优先级和不可用态。首邀用途标记。首页区分无资格、待加入、未知和失权。成员记录移除后若无事件证据只说「当前未加入」 |
| #3455 | /v1/access/me 返回主体和 Provider 能力，另有 /v1/access/check、/v1/access/resources/list | 复用已授权检查生成导航所需动作，按页批量求值。账号、部署、当前 Scope 能力分别传递。入口可见不替代写入时重验。先稳定返回目标、退出、账号入口和多选依赖 |
| #3569 | /dashboard/sharing/options 分 source、recipient、target，按 25 个候选分页与复核。已有独立 /dashboard/sharing | 附加目标贡献及可发起动作投影。直接管理目标的有无须可低成本查询。无读权也能进入订阅。已有授权、收件箱和规则列表需要独立分页。大范围扩大前须能完整确认接收方集合，超出安全上限时拒绝部分确认 |
| 组织与工作区 | 普通项目发现走可读授权。组织管理员目录与普通成员路径不同。[entities](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/organization/application.py#L842-L917) 返回列表 | 补可管理目录及有限元数据，独立于普通可读目录和 #3569。成员、团队、项目、角色列表逐步分页。按可见范围提供主体核对，禁止把全组织邮箱通讯录交给项目管理员 |
| 各自页面 | 登录返回白名单、会话过期与局部错误处理 | 增加各自只读返回目标、账号切换后重新验权。区分待处理、不可用、未知结果。需要跨会话说明被移出、订阅阻塞原因或最近交付时，再增加有权限约束的状态投影 |

**目录行为。** 当前空间单独解析。先取本人及少量星标与最近项目标识，按身份与部署隔离并重新验权。打开选择器才请求首批，输入后取消旧请求并丢弃乱序响应。搜索切换重置游标，翻页保留已选，按稳定 ID 去重。空页有 next_cursor 时保留继续加载。已选失效时阻止保存，重新核对，不静默替换。长期授权列表中的不可读项保留必要的撤销动作。弱网不自动遍历至尾页。演示使用缩小样例页，不模拟真实数据库耗时。

**边界。** 当前 [普通选择器](https://github.com/oceanbase/powercontext/blob/02eae4ac0/src/powercontext/server/dashboard/scopes.py#L83-L147) 与共享候选均有 25 项窗口。共享来源多选当前至多 100，PAT 至多 500，回显按 selected 参数上限分批。工作区树仅按需展开既有可见层级，不枚举百万个 Scope。标题 contains、稀疏资格筛选与后台增量发现是不同查询，要分别验证计划和尾部成本。

**已有测量，非线上承诺。** [SQLite 基准说明](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/evaluation/performance/sharing/README.md) 与给定 JSONL 在百万空闲订阅下，后台扫描和按变更来源发现的中位数为 1290.081 与 1.257 ms。来源选择器和管理目标首屏的进程内中位数为 31.648 与 44.979 ms，分别只返回 1 和 25 项。36 个项目共 108 份副本单次交付约 7.721 秒。没有覆盖单账号可见百万空间、浏览器网络、超大名册、百万活跃交付或其他数据库。验收补首屏、尾页、空页续查、无匹配、权限骤减、并发变更、移动端首个可操作时间和 DOM 节点上限。

## 07　按业务 PR 交付

| 可合入组合 | 独立可用路径与改动归属 | 不得依赖 |
|---|---|---|
| [A · #3455](dashboard-actions.html#login-A) | 登录、受邀注册和恢复、默认空间、基础切换、常规阅读、账号菜单、会话、PAT。账号内「我的组织」可接受或拒绝，管理员可发最小邀请。A04、A22、A23 | 不预埋空的组织管理或共享页。不导入旧凭据。开立仍通过运维接口 |
| [S · #3455 + #3569](dashboard-actions.html#out-S) | 自带记忆共享入口、独立页面、接收目标选择、规则、回执和现有经验、Dream、审核的衔接。若团队项目未建，管理员通过已有组织 API 创建并配置，给出明确空态 | 不等待工作区重构，不要求先选可读目标或跳不存在的项目详情 |
| [W · #3455 + 组织与工作区](dashboard-actions.html#org-W) | 接手工作区发现、星标、最近项目、组织成员与邀请、分配团队、项目授权和工具接入。复用账号邀请事务，账号页只保留关系、状态与管理链接 | 不读取共享脚本或其 options，不挂无效订阅按钮。历史 PR 仅取交互 |
| [F · 全部合入](dashboard-actions.html#home-F) | 个人与独立空间可从当前页进入我的共享，合格项目可进入对应订阅。共享仍有全局直达入口。返回时还原合法阅读目标 | 不出现两个邀请表单、两套成员管理、两个工作区切换器或双份共享状态 |

**公共文件分工。** #3455 持有 `dashboard/session.py`、`routes.py` 中身份与默认 Scope、`navigation.py` 的安全返回、`templates/components/navigation.html` 中的账号区、`templates/account.html` 和 `static/account.js`，先留条件渲染位置和共用布局。#3569 只追加共享导航片段、自有路由、模板与资源，不重写账号结构。W 调整区域排列，负责工作区单选和组织片段。后合入方接合项目快捷入口与各自返回规则，并验证另一方可缺席。中英文标签、主题、HTMX 工作区交换和模态框清理跟随各 PR 一起交付。

**多选不能回退。** #2975 删除 TomSelect JS、CSS 和许可证。保留 #3455 的 `components/scope-assets.html`、`static/scope-picker.js`、TomSelect 与许可证。W 的快捷单选无需替代 PAT 多选。#3569 复用分页与取消请求机制，保留专用筛选端点。#2976 仅提取成员表、换队确认、项目权限和复制 Scope ID，弃用旧注册、链接格式与把 Token 写入 Cookie 再拼 Bearer 的路径。

## 08　一手资料如何改变设计

| 资料与具体动作 | 本稿采用 | 不照搬的边界 |
|---|---|---|
| [Tabler 用户列表](https://preview.tabler.io/users.html)、[账号设置](https://preview.tabler.io/settings.html) 与 [下拉菜单](https://docs.tabler.io/ui/components/dropdown) | A28 顶栏头像与个人菜单。成员表沿用 Tabler 的头像、紧凑行、徽标、筛选与行尾菜单，窄屏改成带列名的单列列表 | 不展示没有数据来源的在线状态、设备地点、通知或头像上传。表头只放本页高频主动作 |
| [GitHub 身份设置](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/reviewing-your-ssh-keys) 与 [添加团队成员](https://docs.github.com/en/organizations/organizing-members-into-teams/adding-organization-members-to-a-team) | 任意页头像可找个人安全。组织 → 团队 → 成员 → 添加成员，保持熟悉的对象顺序 | 每人最多在一个团队。加入已有团队前先核对原团队，外部邮箱需单独走邀请。组织和团队均不能代管他人密码或 PAT |
| [Basecamp 顶部导航](https://basecamp.com/updates/a-clearer-top-navigation) 将跳转与搜索移出隐藏菜单，支持 Shift + J，左侧标志返回首页 | W02 顶栏直达，沿用原有 Ctrl/Cmd + K 习惯，品牌可返回 | 不混搜无权看到的人员、空间和制品。管理目录单列 |
| [Basecamp 项目页](https://basecamp.com/features) 与 [37signals 创建项目](https://updates.37signals.com/post/new-in-basecamp-everything-you-need-to-create-a-project-in-one-place) 让项目有自己的工作页，可先创建后添人 | 项目直接打开专用空间，先建项目、后分配角色，最近内容优先于配置 | 不引入任意工具组合和项目子层级。加人不能自动获得共享内容 |
| [37signals Adminland 示例](https://updates.37signals.com/post/new-in-basecamp-public-folders-custom-images-for-doors-and-more) 把跨项目默认设置放在管理区 | 把组织级动作收拢，普通人只看个人关系与当下工作 | 名册、部署运维和项目直接管理分属不同权限边界 |
| [Bitbucket Workspace](https://support.atlassian.com/bitbucket-cloud/docs/what-is-a-workspace/) 和 [最近与全部工作区](https://support.atlassian.com/bitbucket-cloud/docs/create-your-workspace/) | 常用空间优先，另有完整的授权目录，当前范围可见 | 单库单组织，工作区只是发现与进入空间的界面，不引入第二个租户层 |
| [Bitbucket 项目权限](https://support.atlassian.com/bitbucket-cloud/docs/configure-project-permissions-for-users-and-groups/) 在项目设置内按主体、权限和授权层次筛选，显示只读继承来源 | W05 展示角色、权限与修改影响，确认后更新 | 不沿用项目到仓库的权限继承，也不将管理员视为一切内容的读者 |
| [Bitbucket Access tokens](https://support.atlassian.com/bitbucket-cloud/docs/access-tokens/) 以单应用、有限权限、到期、替换为接入方式 | A20 每工具一枚，项目内预填范围，账号中管理 | Bitbucket 令牌归仓库、项目或工作区。PowerContext PAT 归成员，不创建可共享的项目身份 |
| [Grafana 自托管登录配置](https://grafana.com/docs/grafana/latest/setup-grafana/configure-access/configure-authentication/grafana/) 允许按配置隐藏登录表单 | 启用什么方式由部署决定，支持的兼容入口不能消失 | 不引入额外认证提供商，也不把隐藏表单视为访问控制 |

### 对照 SaaS 任务设计

[Ramotion 的 SaaS 界面案例](https://www.ramotion.com/blog/saas-ui-design-examples/) 是设计团队的案例分析。借鉴 Slack 的首次任务引导，A29 让新成员立即接入工具，已有内容的用户直接回到工作。参考 Linear，W02 的可见空间入口与快捷键并存。借鉴 Sentry 对待处理事项的排序，W01 把具体交接与当前可审核候选放在库存之后、完整用量图之前。参考 Stripe，从数字进入对应明细。选择目标、预览授权影响、回读结果沿用产品自己的权限模型。站点案例不能证明这些调整在 PowerContext 中的完成率，需以上述任务对照检验。

## 09　验收与待定

**验收按行为记录。** A、S、W、F 表示上面的四种组合。验收清单是产品分支应满足的结果。交互稿只含前端示例状态，无真实服务、认证、数据库、邮件、Agent 或模型调用。

| 编号 | 操作 | 必须观察到的结果 |
|---|---|---|
| A01–04、A10、A14 | 第一次开立前后、兼容会话轮换、免认证 | 未开立首屏单输入。首邀签发不变，兑换后密码优先，旧会话仍为部署身份，轮换后旧会话不可用 |
| A05–08、A11、A13、A21–23 | 新用户、已有账号、错误邀请、重复注册、外部身份、无 Dashboard 恢复 | 分别只走适用路径。恢复使旧会话和工具失效，切换身份不泄露上一人的快捷项 |
| A09、A15–18、A24–26 | 带修订深链接、仅制品权限、重试、失权与无默认 | 准确返回合法页面，无自动重放。失败不伪装成空，未知不导向开立，精确阅读无目录泄露 |
| A19、A20、A27 | 撤销其他会话、改密、PAT 跨页与丢包重试、HTTP 和 MCP | 选择不丢失，密钥仅首次返回，范围与最新授权取交集，重复请求不生成第二枚 |
| W01–10 | 可读与可管理目录、重名空间、换队、降级、移出和同邮箱重入 | 直接管理无读权仍可达。旧成员 ID 不操作新成员。个人空间、原团队、项目和 PAT 各按契约变化 |
| S01–09、S14–17 | 来源混写、双目标、规则先于授权、手动停订、断权与冲突 | 无暗选来源或跨项目扩展。单目标撤销只影响本目标。无读权不能看副本，无贡献不发起 Dream |
| S10–13 | 重复交付、撤权后的旧副本、Dream 故障或证据不足、审核前后 | 同版可复用回执，交付无 Run，失败不回退交付，审核前无正式技能，失去证据权限不能批准 |
| F | 两个合入顺序、移动端 390 px、键盘、缩放、深浅色、长中英文、后退与多标签 | 没有重复入口、焦点丢失、横向溢出、旧请求覆盖、过期模态框或失效多选 |

优先对照 [账号浏览器测试](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/e2e/test_account_dashboard.py)、[组织验收](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/e2e/test_organization.py)、[交付与撤权](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/tests/e2e/test_organization_sharing.py)。建议在对应分支分别验证，A 与 W 不要求共享测试文件存在。

```bash
uv run pytest -q tests/e2e/test_account_dashboard.py tests/e2e/test_account_credentials.py tests/e2e/test_account_transport.py tests/e2e/test_account_recovery_cli.py tests/e2e/test_account_replicas.py tests/e2e/test_organization.py
uv run pytest -q tests/e2e/test_organization_sharing.py
```

**建议确认三项取舍。**

1. **未登录是否允许从首选方式推知已开立？** 建议允许最小差异，仅改变入口顺序。若要求完全隐藏，必须由部署显式配置首选方式，牺牲兑换后自动切换。
2. **首期整空间共享是否继续覆盖其他作者的新经验版本？** 建议遵循 #3569，选择与扩大时明确警示、逐目标同意，混合来源另拆。若限定本人，必须先定义多人修订的作者归属、重放与授权检查，不能由界面过滤代替。

3. **首页采用 W01 还是 W24 的信息顺序？** 建议采用 W01，保留异常优先和全部用量口径。要调整现行指南，在工作区 PR 内随代码、文档和验收一起交付。若优先维持现行顺序，保留 W24 并加交接快捷入口。

## 基线和可验证范围

核对日期为 2026-12-29。存量基线为 master 的 556da1623。[Dashboard 设计原则](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/development/dashboard.md) 的阅读、独立错误和权限边界继续保留，其中仅静态 Token 的描述需要随 #3455 对齐。

| PR | GitHub 状态与 head | 本稿如何使用 |
|---|---|---|
| [#2611](https://github.com/oceanbase/powercontext/pull/2611) | 开放草案 · a8ff8f529 | 独立留存与证据边界 |
| [#2857](https://github.com/oceanbase/powercontext/pull/2857) | 已合并 · 6350d82a6 | 单组织、团队与项目关系 |
| [#3437](https://github.com/oceanbase/powercontext/pull/3437) | 开放 · 8a8d3198b | 账号与分层凭据设计，迁移部分不视为已实现 |
| [#2974](https://github.com/oceanbase/powercontext/pull/2974) | 开放 · 36a872222 | 组织与授权服务 |
| [#3455](https://github.com/oceanbase/powercontext/pull/3455) | 开放草案 · 02eae4ac0 | 目标为 #2974 分支，二者当前共同祖先 e0e953ab8。集成前需对齐，不能假设已包含最新 #2974 |
| [#3569](https://github.com/oceanbase/powercontext/pull/3569) | 开放草案 · e1f38dcc3 | 已包含上述 #3455 head。[RFC 3569](https://github.com/oceanbase/powercontext/blob/e1f38dcc3/docs/zh/rfcs/3569-team-and-project-memory.md) 与共享实现 |
| [#2975](https://github.com/oceanbase/powercontext/pull/2975) · [#2976](https://github.com/oceanbase/powercontext/pull/2976) | 均已关闭未合并 · 35b6b4af4、136d0944e | 只取空间导航、成员和项目协作交互 |
| Organization & Workspace | 尚未开 PR | 从 #3455 并行开发。与 #3569 各自承担业务和前端 |

**视觉实现。** 交互稿沿用 #3569 的原始 Tabler 1.4.0、layout.css、品牌、图标、TomSelect、ApexCharts，调整了日期轴和图例。复用 #2975 的空间导航样式、切换模板、原导航脚本与 Web Awesome 树，适配了离线查询、场景重置和页面跳转。新增图标来自同版本 Tabler Icons 3.35.0。按 1 CSS 像素对应 1 浏览器 CSS 像素呈现，外部评审栏不属于产品。导航编排、入口状态、首屏内容顺序、角色动作和回执展示属于设计建议。中文样例使用有限数据，生成、运行、角色更新、回执与错误分支为可切换场景。既有观测、配置和阅读子页仅展示集成入口与代表性内容，未复制所有存量业务。


## 字体与操作规范

[查看实际字体、按钮、深色模式和尺寸](ui-standards.html) · [交互稿中的来源记录](dashboard-actions.html#commonInput-F) · [样例测量数据](actions-preview/control-measurements.json)

沿用 Tabler 字体栈和浏览器的中文字体回退。字号与行高使用 rem，以下为根字号 16 px 时的值。界面正文通常用 400，表单标签和按钮用 500，分区标题用 600。业务操作的主次由填充、边框和文字颜色区分。只有确认删除、撤销等操作才使用危险色强调。

| 层级 | 桌面字号 / 行高 | 窄屏字号 / 行高 |
| --- | --- | --- |
| 页面标题 | 24 / 32 | 22 / 30 |
| 弹窗标题 | 18 / 26 | 18 / 26 |
| 分区标题 | 16 / 24 | 16 / 24 |
| 表单与列表 | 14 / 20 | 14 / 20 |
| 标识与辅助信息 | 13 / 20 | 13 / 20 |
| 原文、阅读正文 | 16 / 1.85 倍 | 16 / 1.85 倍 |

| 操作位置 | 桌面字号 / 最小高度 | 窄屏或触控字号 / 最小高度 |
| --- | --- | --- |
| 页首、列表行、卡片业务按钮 | 14 / 36 | 14 / 40 |
| 弹窗底部与登录表单 | 14 / 36 | 14 / 44 |
| 筛选、分页 | 13 / 32 | 14 / 40 |

**同行验收。** 文字、带图标、主按钮和次按钮共用 20 px 行高、8 px 圆角，同行间隔 8 px，图标 16 px，图文间隔 6 px。宽度随内容变化。窄屏或触控条件为视口不超过 760 px 或主指针精度较低。来源列表在 510 px 及以下把整组动作移到文字下方，所有行保留相同的阅读入口位置。关闭图标、页面返回、行内文字链接和导航各有独立用途，不充当缩小版业务按钮。

**评审覆盖。** 以 [X01](dashboard-actions.html#commonInput-F) 的一项工具栏操作和五项行内操作、[S01](dashboard-actions.html#out-F) 的授权管理、[W05](dashboard-actions.html#grants-F) 的成员角色、[S03](dashboard-actions.html#consent-F) 的确认弹窗和 [A01](dashboard-actions.html#login-A) 为代表。样例尺寸来自本地 Chromium 中的 29 个界面状态，分别取 1280、390、320 px 宽。原型的控制台测量无法替代真实触屏、系统字体缩放和生产权限验收。
