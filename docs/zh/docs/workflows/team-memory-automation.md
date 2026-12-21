---
title: 自动维护团队和项目记忆
description: 将 Experience 投递到共享 Scope，并提交 Dream 提案供审核。
---

# 自动维护团队和项目记忆

每个团队或项目使用一个普通 Scope。安装团队记忆插件后，Server 的全局 Supervisor 会调度自动化任务。
在强制授权模式下，任务沿用 `POWERCONTEXT_SERVER_ACCESS_BACKGROUND_PRINCIPAL_ID` 指定的现有后台身份。
为该身份授予来源 Scope 的读权、对应 Experience 的 `artifact.share` 和目标 Scope 的 `scope.admin`。
Dream 沿用常规权限检查，修订已有制品时还需要目标写权。

## 安装工作台

将仓库的 `plugins/team-memory` 目录部署到 Server 的插件目录下。将 `POWERCONTEXT_SERVER_PLUGINS_DIR` 指向其父目录，
设置 `POWERCONTEXT_SERVER_DASHBOARD_ENABLED=true` 显示工作台。

从 **插件 → 团队与项目记忆** 打开 `/dashboard/plugins/team-memory`。制品版本、Dream 提示词和审核操作沿用当前调用者的权限。
插件 API 位于 `/v1/plugins/team-memory/api/`，路由定义可从 `/v1/plugins/team-memory/openapi.json` 查看。

## 创建空间和管理成员

通过 **新建团队或项目** 创建共享 Scope。团队与项目各自独立。创建需要 `server.admin`。启用强制授权时，创建者凭读授权在
选择器中看到新空间。若要登记已有 Scope，在看板顶部选中该空间，进入 **我的投递**，选择 **将此空间登记为团队或项目**。
登记需要 `server.admin` 以及所选空间的管理权限。

在可读且可管理的团队或项目中，可以通过 **设置 → 空间资料** 修改名称和简介。

在共享空间打开 **成员**，搜索并选择现有用户，再选择角色授予权限。成员名单和角色保存在 Core Access。
当前 Dashboard 的内置身份映射支持搜索用户。组需要登录系统提供可搜索的组目录，并由 Access Provider 支持组授权。
成员页要求启用强制授权，并且调用者拥有所选空间的管理权限。

服务端管理员可以在插件中选择 **新建个人空间**，从身份目录搜索并选择用户，填写空间名称和简介，创建普通 Scope 并授予访问权限。
若要为已有 Scope 授权，在看板顶部选中该 Scope，再打开 **我的投递 → 授权当前看板空间** 并搜索用户。团队、项目和普通 Scope
各自判权。成员加入共享空间后可以直接使用它。

## 配置投递和 Dream

1. 在插件中打开 **我的投递**，或在共享空间选择 **向此空间投递**。选定已获管理权的来源和可读的目标后，提交一次即可开启。
   每条路线记录授权人、来源和目标，可以分别停用或移除。点击 **查看我的经验与技能** 打开主看板中的个人来源。
   同一项目有多个个人来源、或尚未配置路线且有多个可管理的个人来源时，先选空间再打开。
   插件只复制开启后保存且具有来源空间出处的新 Experience 版本。后台通过 Core Access 复核授权人对来源制品的分享权和
   对目标 Scope 的读权。只有登录请求才提供的组声明无法用于后台检查。权限不足时路线暂停，已送达的副本留在目标；
   首次送达前，**最近一次** 会提示保存符合条件的新版本，并说明后台按调度检查和复制。送达后显示最近送达时间。
   仍开启的路线在权限恢复后从检查点继续，手动停用再启用则开启新的投递窗口。
   未编辑的副本不会继续转发。
2. 如果你管理目标空间，切换到该空间，在 **自动 Dream 提案** 下启用 **派生技能**。空间管理员也可以配置 Dream 提示词。
   开关启用期间投递到该空间的新 Experience 副本可以
   生成待审技能。此前已投递的 Experience 可以手动发起 Dream。
3. 打开 **经验** 或 **技能** 查看已有记录。可以用一条经验派生技能。要整理已有经验或修订已有技能，打开记录，
   从同一空间选择一条支持经验。工作台将所选版本提交给 Core Dream。在 **审核** 中按经验或技能筛选，查看生成的提案。
   经验详情的 **Dream 进度** 展示当前版本最近一次派生和整理任务。排队与处理中的状态会自动更新，也可以手动刷新。
   有提案时可从对应任务打开提案，具有审核权限的用户可以直接前往审核。

插件的空间选择器展示当前身份可读的团队和项目。投递设置由开启路线的用户管理。
Task Outcome 继续进入 Server 的 Experience 孵化流程。Dream 使用操作对应的目标空间提示词。

## 数据存储

Dashboard 和 Worker 共用插件宿主提供的 Plugin Storage。SQLite 使用插件专属数据库文件，OceanBase 和 seekdb 使用插件数据库。
插件通过明确的表列保存设置和进度。

| 表 | 主键或标识 | 内容 |
| --- | --- | --- |
| `shared_spaces` | `scope_id` | 团队或项目的登记类型 |
| `space_registrations` | `request_key` | 空间创建的幂等请求和结果 |
| `delivery_routes` | `principal, route_id` | 来源、目标、开关、启用时间、最近送达和来源权限暂停标记 |
| `dream_settings` | `scope_id` | 是否自动派生技能 |
| `checkpoints` | `stream, subject` | 路线处理到的经验版本和已完成的 Dream 请求 |
| `pending_derivations` | `sequence` | 待提交 Dream 的目标 Scope、经验 ID 和版本 |

用户或组由部署的登录系统提供。成员授权记录留在 Core Access 的 `pc_access_relationships`。

## 启动自动化

插件加载后每分钟请求一次处理。分离部署时，在 `background` 角色安装插件来运行自动化，在 `api` 角色安装插件来提供工作台。
两个角色共用同一套 Plugin Storage。全局 Supervisor 调度 Worker。
Server 检测到插件移除后停止发起新一轮处理，Core 已受理的发布或 Dream 仍可完成。
