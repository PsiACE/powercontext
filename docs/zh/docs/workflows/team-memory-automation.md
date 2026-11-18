---
title: 自动维护团队和项目记忆
description: 将 Experience 投递到共享 Scope，并提交 Dream 提案供审核。
---

# 自动维护团队和项目记忆

每个团队或项目使用一个普通 Scope。自动化进程与 Server 独立运行，通过公开的 Client API 操作。为运行身份授予各项操作所需权限。发布需要来源读权来发现制品、相应 Experience 的 `artifact.share` 和目标的 `scope.admin`。Dream 受理沿用常规请求的权限要求，修订已有制品时还需要目标写权。API token 通过运行进程的环境提供。

## 安装工作台

将仓库的 `plugins/team-memory` 目录部署到 Server 的插件目录下。将 `POWERCONTEXT_SERVER_PLUGINS_DIR` 指向其父目录，
设置 `POWERCONTEXT_SERVER_DASHBOARD_ENABLED=true` 显示工作台。将 `POWERCONTEXT_TEAM_MEMORY_CONFIG` 指向执行器使用的
同一份 JSON 文件的绝对路径。默认使用 PowerContext 数据目录中的 `team-memory.json`。

从 **插件 → 团队与项目记忆** 打开 `/dashboard/plugins/team-memory`。制品版本、Dream 提示词和审核操作沿用当前调用者的权限。
插件 API 位于 `/v1/plugins/team-memory/api/`，路由定义可从 `/v1/plugins/team-memory/openapi.json` 查看。

## 配置投递和 Dream

创建一份操作者和自动化进程都能访问的 JSON 文件。用实际 Scope 和 Artifact ID 替换示例值。省略的操作保持关闭。

```json
{
  "publications": [
    {
      "source_scope_id": "personal-scope",
      "target_scope_id": "project-scope",
      "enabled": false,
      "derive_from_experience_ids": ["reviewed-source-experience"]
    }
  ],
  "dreams": [
    {
      "scope_id": "project-scope",
      "derive_skill": true,
      "derive_experience_ids": [],
      "refine_experience": true,
      "refinements": [
        {
          "target": {"family": "experience", "artifact_id": "project-experience", "revision": 2},
          "sources": [{"source_type": "content", "source_id": "follow-up-outcome"}]
        }
      ],
      "revise_skill": true,
      "skill_revisions": [
        {
          "target": {"family": "skill", "artifact_id": "project-skill", "revision": 3},
          "sources": [{"source_type": "skill-usage", "source_id": "observed-skill-usage"}]
        }
      ]
    }
  ]
}
```

- 在团队记忆 Dashboard 开启已配置的投递规则，或在文件中一起设置 `enabled` 和 `enabled_at`。时间值使用包含明确时区的 ISO 8601 格式。每条规则只投递开启后提交且具有本 Scope 出处的确切 Experience 版本。未编辑的发布副本不含本 Scope 出处，因而不会自动转发。投递任务读取来源 Scope 当前可见的 Experience 列表与版本历史。Server 与运行进程需要时钟同步。重新开启时开始新的投递窗口。关闭规则会停止新尝试，已经发给 Server 的请求仍可完成。
- `derive_from_experience_ids` 选择哪些来源 Experience 可以从确切副本发起 Skill 派生。投递成功后，运行进程记录副本的引用。在目标 Scope 开启 `derive_skill` 后才能提交这些任务。可另外用 `derive_experience_ids` 选择该 Scope 中已有的 Experience，运行进程一次提交所选制品的当前确切版本。
- `refinements` 提供同一 Scope 内的确切目标和支持 Source。`skill_revisions` 使用确切 Skill 目标及现有 usage API 返回的 `skill-usage` Source 引用。采集集成获得值得审核的反馈时，可将确切引用加入配置。支持包含 `name` 的 Source 回执引用和包含 `source_type` 的 Dream Source 引用。公开的 Source 列表不提供 Skill usage，运行进程不会自行发现这些记录。
- 普通 Task Outcome Source 继续由 Server 现有的 Experience 孵化流程处理。每个 Dream 使用对应操作的 Scope 提示词，最多生成一个待审候选，进入现有审核流程。

## 启动自动化

使用已安装 `powercontext[builtin,client]` 的环境。为运行身份设置 `POWERCONTEXT_CLIENT_SERVER_URL` 和 `POWERCONTEXT_CLIENT_API_TOKEN`。将进度数据库保存在持久存储中，重启时使用同一路径。

要从 Dashboard 修改配置，请让 Server 进程拥有配置文件及其目录的写权限。在 POSIX 上，执行器可以通过共享群组读取该文件。Dashboard 保存时保留文件所有者、群组和权限模式。

启用 Dashboard 后，集成如需更新同一份 JSON，先解析配置文件的真实路径，再通过 `filelock.FileLock` 持有同目录的
`<filename>.lock`，直到完成读取、修改和原子替换。这样可以保留同时写入的证据回执及配置变更。

```sh
python -m powercontext.team_memory --config /path/to/team-memory.json --state /path/to/progress.sqlite
```

如果由外部调度器触发，使用 `--once`。每次新发布或提交 Dream 前，运行进程都会重新读取设置。响应丢失后，Server 可以按稳定的请求键重放已经受理的操作。进度数据库保存引用和检查点。配置和进度使用不同路径，每个 Server 单独使用一个进度数据库。
