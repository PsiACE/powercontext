function uxSurface() {
  if (page === 'bridge') {
    const state = {
      bridgeMissing: '当前会话已结束，请返回工作台重新选择。',
      bridgeDisabled: '此部署未启用 Dashboard。',
      bridge: '尚未选择会话。',
      bridgeSession: '当前会话 · 订单服务',
    }[scene]
    return (
      heading('DSH 工作台', 'PowerContext') +
      panel(
        'Dashboard',
        row(
          '当前会话',
          state,
          scene === 'bridgeSession'
            ? uxBtn('打开订单服务', 'launch', true)
            : scene === 'bridgeDisabled'
              ? ''
              : uxBtn('选择会话', 'pickSession'),
        ),
      )
    )
  }
  if (page === 'choose') {
    const ids = available().filter(
      (i) => full(i).includes(ux().spaceQuery || '') || scopeId(i).includes(ux().spaceQuery || ''),
    )
    return (
      heading('选择工作空间', '打开空间不会修改部署默认值。') +
      (data.entryLost ? alertBox('链接中的空间不可用。请选择有权访问的空间。') : '') +
      uxTools(uxSearch('spaceQuery', '名称或空间 ID'), uxFilter('spaceQuery')) +
      panel(
        '可读空间',
        uxPager(
          'space',
          ids.map((i) => row(full(i), scopeId(i), btn('打开', 'scope:' + i))),
          5,
        ),
      )
    )
  }
  if (page === 'extensions')
    return (
      heading('已安装插件', label(scope)) +
      panel('可用页面', row('回放报告', '订单回放 · 本地插件', uxBtn('打开插件', 'plugin')))
    )
  if (page === 'pluginDoc')
    return (
      heading('回放报告', '插件 · ' + label(scope)) +
      (scene === 'pluginDown' && !ux().pluginRestored
        ? alertBox('插件页面暂时无法加载。') + uxBtn('重新加载', 'reloadPlugin')
        : `<iframe class="ux-embed" sandbox="" title="回放报告" srcdoc="${esc('<style>body{font:15px/1.8 system-ui;padding:22px;color:#233650}h2{font-size:19px}p{border-top:1px solid #e3e9f0;padding-top:14px}</style><small>回放批次 17</small><h2>20 笔订单均通过核对</h2><p>重复写入　0 笔<br>待确认　0 笔</p>')}"></iframe>`)
    )
  if (page === 'runtime')
    return (
      extras() +
      panel(
        '服务配置',
        uxFold(
          '依赖与模型',
          '2 项可用',
          factList([
            ['关系存储', '已连接'],
            ['生成模型', '已配置'],
            ['向量模型', '未配置'],
          ]),
        ) +
          uxFold(
            '处理能力',
            '查看详情',
            factList([
              ['记忆提取', '已启用'],
              ['画像', '已启用'],
              ['经验提炼', '未启用'],
            ]),
          ) +
          uxFold(
            '访问控制',
            role === 'local' ? '本地免认证' : '已启用',
            hint('运行时仅显示服务配置摘要，当前操作权限随身份和空间变化。'),
          ),
      )
    )
  if (page === 'observability')
    return (
      heading(
        data.en ? 'Monitoring and observability' : '监控与观测',
        'PowerContext Server',
        uxBtn(data.en ? '简体中文' : 'English', 'guideLang'),
      ) +
      '<article class="ux-guide document-body">' +
      (data.en ? uxGuides.en : uxGuides.zh) +
      '</article>'
    )
  if (scope < 0 || scope >= 20 || !canRead() || data.fresh) return null
  if (['handoffs', 'handoff'].includes(page) && scene === 'withoutHandoff' && scope === 0)
    return heading('交接', label(scope)) + panel('暂无交接记录', '', btn('打开记忆', 'notes'))
  switch (page) {
    case 'handoffs':
      return uxDirectory('handoff')
    case 'handoff':
      return uxDocument('handoff')
    case 'topics':
      return uxDirectory('topic')
    case 'topicDoc':
      return uxDocument('topic')
    case 'profile':
      return uxProfile()
    case 'prompts':
      return uxPrompts()
    case 'queue':
      return canReview() ? uxQueue() : alertBox('审核权限已变化。')
    case 'inspectChange':
      return canReview() ? uxChange() : alertBox('审核权限已变化。')
    case 'runDoc':
      return uxRunDetail()
    case 'records':
      return sourceScene() ? null : uxRecords()
    case 'diagnostics':
      return uxTraces()
    case 'traceView':
      return uxTrace()
    case 'methods':
      if (scene === 'methodFailure' && !ux().recovered)
        return (
          heading('经验与技能', label(scope)) +
          alertBox('读取经验失败。已保留关键词「回放」。') +
          uxBtn('重新搜索', 'retryMethods')
        )
  }
  return null
}
const uxQueries = [
  ['如何确认重试不会重复写入？', '已准备', '今天 14:36'],
  ['如何恢复已清空的测试数据？', '空结果', '今天 11:00'],
  ['找到回放前的队列水位', '失败', '昨天 14:30'],
  ['订单索引如何校验？', '已取消', '12 月 18 日'],
]
function uxTraces() {
  const u = ux(),
    chosen = book().filter || '所有结果'
  const rows = uxQueries
    .map(([q, status, t], i) =>
      (chosen !== '所有结果' && chosen !== status) || i > ({ 今天: 1, '近 7 天': 2 }[u.period] ?? 3)
        ? ''
        : row(q, status + ' · ' + t, btn('查看详情', 'traceDetail:' + i)),
    )
    .filter(Boolean)
  return (
    heading('上下文诊断', label(scope)) +
    uxTools(
      uxSwitch('period', '时段', ['近 30 天', '近 7 天', '今天'], u.period),
      select('准备结果', 'diagnosis', ['所有结果', '已准备', '空结果', '失败', '已取消'], chosen),
    ) +
    panel('召回记录', uxPager('trace', rows, 3))
  )
}
function uxTrace() {
  const i = book().trace || 0,
    [q, s, t] = uxQueries[i]
  if (i > 1)
    return readingPage(
      q,
      s + ' · ' + t,
      hint(i === 2 ? '检索超时，未准备最终上下文。' : '请求已取消。'),
      '<h2>阶段记录</h2>' + hint('没有可用的后续记录。'),
      '',
      '',
    )
  if (i === 1) return extras()
  return readingPage(
    q,
    s + ' · ' + t + ' · 84 ms',
    uxFold('检索', '2 轮 · 3 条候选', row('第 1 轮', '订单号、幂等键') + row('第 2 轮', '队列水位')) +
      uxFold(
        '重排',
        '3 条输入',
        row('重排前', '业务单号 → 队列水位 → 幂等键') + row('重排后', '幂等键 → 业务单号 → 队列水位'),
      ) +
      uxFold('预算组装', '选择 2 条', row('超出预算', '队列水位 · 还需 148 tokens')) +
      uxFold('最终上下文', '2 条', uxText('同一笔订单重试时沿用首次幂等键。按业务单号确认写入结果。'), true),
    '<h2>准备回执</h2>' +
      hint(scene === 'diagnosticIssue' ? '回执字段不完整，仅保留可读取的最终正文。' : '已准备 · 2 条记忆') +
      explain('如何理解准备结果？', '这里只能确认准备阶段的输出，无法确认宿主或模型是否使用。'),
    '',
    '',
  )
}
function uxUsage() {
  const u = ux(),
    n = u.range
  const days = periodTotals().days.slice().reverse()
  const rows = days.map((d, i) =>
    uxFold(
      d.date,
      scene === 'usagePartial' && !i
        ? '报告不完整'
        : (6050 + 772 + (i === 0 ? 3 : 0)).toLocaleString() + ' tokens',
      row('记忆提取 · text-small', '输入 4,000 · 输出 420') +
        row(
          '经验提炼 · text-medium',
          '输入 2,050 · 输出 ' + (scene === 'usagePartial' && !i ? '未报告' : i === 0 ? '355' : '352'),
        ),
    ),
  )
  return (
    uxTools(
      uxSwitch('range', '统计时段', ['今天', '近 7 天', '近 30 天'], n === 1 ? '今天' : '近 ' + n + ' 天'),
    ) +
    comparison() +
    `<section class="model-usage"><div class="comp-head"><h2>模型用量</h2><span>模型报告值</span></div><dl class="metric-line"><div><dt>输入</dt><dd>${(6050 * n).toLocaleString()} <small>tokens</small></dd></div><div><dt>输出</dt><dd>${scene === 'usagePartial' ? '数据不全' : (772 * n + 3).toLocaleString()} <small>tokens</small></dd></div><div><dt>向量</dt><dd>未报告</dd></div></dl></section>` +
    panel('按日查看用途和模型', uxPager('day', rows, 7))
  )
}
function uxSettings() {
  popup(
    data.en ? 'Display settings' : '显示设置',
    select('界面语言 · Language', 'ux-language', ['简体中文', 'English'], data.en ? 'English' : '简体中文') +
      select('外观', 'ux-theme', ['浅色', '深色'], dark ? '深色' : '浅色'),
    data.en ? 'Save' : '保存',
    'ux:savePrefs',
  )
}
function uxEnglish() {
  const map = {
    概览: 'Overview',
    记忆: 'Memories',
    主题记忆: 'Topics',
    经验与技能: 'Experience & skills',
    画像: 'Profile',
    交接: 'Handoffs',
    更多: 'More',
    审核: 'Review',
    工作区: 'Workspace',
    共享: 'Sharing',
    接入工具: 'Connect',
    显示设置: 'Display settings',
    账号安全: 'Account security',
    最近交接: 'Recent handoff',
    最近保存: 'Recently saved',
    打开交接: 'Open handoff',
    空间概览: 'Overview',
    用量与资源: 'Usage',
    查看用量: 'View usage',
    待审核: 'Pending',
    核对依据: 'Inspect',
    记忆目录: 'Memory library',
    来源记录: 'Sources',
    运行时: 'Runtime',
    观测指南: 'Monitoring',
    退出登录: 'Sign out',
    返回空间概览: 'Back to overview',
    提示词: 'Prompts',
    技能: 'Skills',
    经验: 'Experiences',
    统计口径: 'About these counts',
    上下文诊断: 'Diagnostics',
    审核收件箱: 'Review inbox',
    已安装插件: 'Plugins',
    已保存的交接: 'Saved handoffs',
    下一步: 'Next action',
    关联材料: 'References',
    '下载 Markdown': 'Download Markdown',
    返回交接目录: 'Back to handoffs',
  }
  const walker = document.createTreeWalker($('#app'), NodeFilter.SHOW_TEXT)
  let n
  while ((n = walker.nextNode())) {
    const v = n.nodeValue.trim()
    if (Object.hasOwn(map, v)) n.nodeValue = n.nodeValue.replace(v, map[v])
  }
}
function uxWire() {
  if (data.en) uxEnglish()
  document.querySelectorAll('#main select[id^="ux-"]').forEach(
    (el) =>
      (el.onchange = () => {
        const u = ux(),
          k = el.id.slice(3)
        u[k] = k === 'range' ? [1, 7, 30][el.selectedIndex] : el.value
        if (k === 'life') {
          data.focusNote = [0, 5, 6, 7][el.selectedIndex]
          u.noteRev = 0
          data.noteSearch = null
          data.queryNote = ''
        }
        if (k === 'sourceKind') u.sourceQuery = $('#ux-sourceQuery').value
        if (k === 'promptSource') u.promptQuery = $('#ux-promptQuery').value
        u.page = {}
        go(page)
      }),
  )
  document.querySelectorAll('#main input[id^="ux-"]').forEach(
    (el) =>
      (el.onkeydown = (e) => {
        if (e.key === 'Enter') uxAction('filter', el.id.slice(3))
      }),
  )
  if (page === 'review' && canReview() && data.decision === 'pending') {
    const x = book().proposal
    $('.skill-layout article')?.insertAdjacentHTML(
      'beforeend',
      x.replace
        ? uxFold(
            '变更范围',
            '替换已有技能',
            x.baseline
              ? row('提交时的基线', '验证请求追踪链路 · 修订 3', btn('查看版本', 'viewSkill:0:3')) +
                  row('建议修改', '更新适用情境、操作步骤与校验要求。')
              : hint('缺少提交时的基线，无法提供准确差异。请核对目标身份和候选内容。'),
            true,
          )
        : uxFold(
            '变更范围',
            '新建' + methodName(x.family),
            hint('批准后保存为新的' + methodName(x.family) + '。证据保留原有版本。'),
          ),
    )
  }
  if (page === 'story' && ux().historyDemo) {
    const { v, rev, old } = uxVersion('experience')
    $('.document-body').innerHTML =
      '<h1>压测流量分批恢复</h1>' +
      hint((old ? '历史' : '当前') + '修订 ' + rev) +
      uxText(v.body) +
      uxHistoryTools('experience')
  }
  if (page === 'story') {
    const u = ux()
    $('.document-body')?.insertAdjacentHTML(
      'beforeend',
      (u.tagState === 'approved' ? badge('压测') + ' ' + badge('回放') : '') + uxHistory('experience'),
    )
    $('.reading-grid aside')?.insertAdjacentHTML('beforeend', uxLink('处理结果', 'outcomes'))
  }
  if (page === 'generate' || page === 'dream' || page === 'refine') uxBatch()
  if (['skills', 'methods'].includes(page) && $('#method-rows')) {
    if (page === 'skills' && ['oldInstruction', 'longInstruction'].includes(scene))
      $('#method-rows').insertAdjacentHTML(
        'beforeend',
        row('回放环境检查', '历史技能 · instruction', uxBtn('阅读', 'instruction')),
      )
    if (page === 'methods')
      $('#method-rows').insertAdjacentHTML(
        'afterend',
        explain('检索范围', '仅搜索当前有效、已批准的经验。最多显示 200 条。'),
      )
  }
}
function uxBatch() {
  const list = $('#batch-choices')
  if (!list) return
  const submit = $('[data-do="directSubmit"]') || $('[data-do="run"]')
  if (scene === 'batchOff') {
    submit.disabled = true
    list.innerHTML = alertBox('此空间未启用生成能力。请联系部署管理员。', 'info')
    return
  }
  if (scene !== 'batchMore') return
  const fill = () => {
    if ($('#batch-type')?.selectedIndex !== 0) return
    list.insertAdjacentHTML(
      'beforeend',
      '<div id="ux-batch" hidden>' +
        ['batch', 'sample']
          .map(
            (k) =>
              `<label class="evidence-check"><input class="form-check-input" type="checkbox" value="${k}">${evidenceNames[k]}</label>`,
          )
          .join('') +
        '</div>' +
        uxBtn('加载更多资料', 'moreBatch'),
    )
  }
  $('#batch-type')?.addEventListener('change', fill)
  fill()
}
