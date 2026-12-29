const uxReviewCount = () =>
  pendingCount() + Number(ux().profilePending || false) + Number(uxTag() && !ux().tagState)
const uxState = (s) => ({ pending: '待审核', approved: '已批准', rejected: '已拒绝' })[s]
const uxTag = () => scene === 'tagReview' || scene === 'reviewList' || !!ux().tagEnabled
function uxQueue() {
  const b = book(),
    u = ux()
  const items = [
    [b.proposal.value.title, data.decision, '正文', 'ux:currentReview'],
    ...b.runs.map(([v, s], i) => [v.value.title, s, '正文', 'openProposal:' + i]),
  ]
  if (uxTag())
    items.push(['为「压测流量分批恢复」调整标签', u.tagState || 'pending', '标签', 'ux:change:tag'])
  if (u.profilePending || u.profileState)
    items.push(['更新工作偏好', u.profileState || 'pending', '正文', 'ux:change:profile'])
  items.push(
    ['订单写入核对', 'approved', '正文', 'ux:change:auto'],
    ['灰度样本整理', 'rejected', '正文', 'ux:change:past'],
  )
  const rows = items
    .filter(([, s, k]) => uxState(s) === u.queueStatus && (u.queueKind === '全部类型' || u.queueKind === k))
    .map(([title, s, k, a]) =>
      row(esc(title), k + ' · ' + uxState(s), btn(s === 'pending' ? '核对' : '查看', a)),
    )
  return (
    heading('审核目录', label(scope)) +
    uxTools(
      uxSwitch('queueStatus', '状态', ['待审核', '已批准', '已拒绝'], u.queueStatus),
      uxSwitch('queueKind', '类型', ['全部类型', '正文', '标签'], u.queueKind),
    ) +
    panel(u.queueStatus, uxPager('queue', rows, 3))
  )
}
function uxChange() {
  const u = ux(),
    kind = u.change,
    tag = kind === 'tag',
    profile = kind === 'profile',
    past = kind === 'past'
  const state = u[kind + 'State'] || (past ? 'rejected' : kind === 'auto' ? 'approved' : 'pending')
  const title = tag ? '压测流量分批恢复' : profile ? '更新工作偏好' : past ? '灰度样本整理' : '订单写入核对'
  const approve = tag ? '批准标签' : '批准并发布'
  const result =
    state === 'pending'
      ? actions(btn('拒绝', 'ux:reject'), uxBtn(approve, 'approve', true))
      : badge(uxState(state), state === 'approved' ? 'green' : 'secondary')
  const body = tag
    ? '<h3>本次调整</h3><div class="ux-diff">' +
      badge('− 临时', 'red') +
      badge('＋ 回放', 'green') +
      badge('压测 · 保留', 'secondary') +
      '</div><p>仅更新标签，经验正文和修订号保持不变。</p>'
    : profile
      ? sectionText('建议内容', u.proposed) +
        uxFold('提交时的基线', '修订 ' + u.base, uxText(uxStore('profile')[u.base - 1].body), true)
      : past
        ? sectionText('拒绝原因', '缺少样本来源。')
        : sectionText('已保存的内容', library[1][3]) + hint('自动审批身份 · review-worker')
  return (
    heading('审核详情', label(scope), result) +
    readingPage(
      title,
      tag ? '标签 · 目标为本地经验' : profile ? '画像 · 候选 v1' : '记忆 · 历史决定',
      body +
        (state === 'rejected' && !past ? hint('拒绝原因 · ' + esc(u[kind + 'Reason'])) : '') +
        (state === 'approved'
          ? tag
            ? row('已保存标签', '压测、回放', btn('查看经验', 'readLocal'))
            : profile
              ? uxBtn('打开已保存的修订 ' + u.profileResult, 'version:profile:' + u.profileResult)
              : uxBtn('打开修订 2', 'memory:1')
          : ''),
      '<h2>所用证据</h2>' + row('订单回放记录', 'src_orders', link('阅读', 'peekItem:order')),
      '',
      '',
    )
  )
}
function uxEditCandidate() {
  const x = book().proposal,
    u = ux()
  if (!canReview() || data.decision !== 'pending') return
  u.expected = x.version
  const draft = u.revised || x.value
  const fields = Object.entries({
    when: '适用情境',
    steps: '操作步骤 · 每行一步',
    checks: '校验要求 · 每行一项',
    action: '行动',
    outcome: '结果',
  })
    .filter(([k]) => k in draft)
    .map(([k, l]) =>
      uxArea(l, 'ux-' + k, Array.isArray(draft[k]) ? draft[k].join('\n') : draft[k], k === 'steps' ? 4 : 2),
    )
    .join('')
  popup(
    '修改候选',
    input('标题', 'ux-title', draft.title) + fields + hint('候选 v' + x.version + ' · 保存后仍需审核。'),
    '保存待审版本',
    'ux:saveEdit',
    false,
    true,
  )
}
function uxSaveCandidate() {
  const u = ux(),
    x = book().proposal
  const next = { ...x.value }
  for (const k of ['title', 'when', 'steps', 'checks', 'action', 'outcome']) {
    const field = $('#ux-' + k)
    if (field)
      next[k] = Array.isArray(x.value[k])
        ? field.value.split('\n').filter((line) => line.trim())
        : field.value.trim()
  }
  if (
    !next ||
    Object.keys(x.value).some((k) =>
      Array.isArray(x.value[k])
        ? !Array.isArray(next[k]) ||
          !next[k].length ||
          next[k].some((t) => typeof t !== 'string' || !t.trim())
        : typeof next[k] !== 'string' || !next[k].trim(),
    ) ||
    next.name !== x.value.name
  )
    return fail('请保留原有标识并填全各项正文。')
  if (scene === 'editConflict' && !u.editLost) {
    u.editLost = true
    x.version++
    x.value = { ...x.value, when: '重试策略变更后，先抽样检查订单。' }
  }
  if (x.version !== u.expected) {
    u.revised = next
    popup(
      '候选已被修改',
      uxFold('最新内容', '候选 v' + x.version, uxText(x.value.title + '\n' + x.value.when), true) +
        uxFold('你的草稿', '未保存', uxText(next.title + '\n' + next.when)),
    )
    return pinActions(uxBtn('查看新版', 'newest') + uxBtn('继续修改', 'edit', true))
  }
  const clean = (v) => v.trim()
  x.value = Object.fromEntries(
    Object.keys(x.value).map((k) => [k, Array.isArray(next[k]) ? next[k].map(clean) : clean(next[k])]),
  )
  x.version++
  delete u.revised
  go('review', '已保存候选 v' + x.version + '，等待审核。')
}
function uxGenerate() {
  const u = ux(),
    { head, rows } = uxVersion('profile')
  if (!canWrite() || !canModify() || u.profilePending) return close()
  if (scene === 'profileQuiet') return go('profile', '没有新的画像变化，仍为修订 ' + head + '。', 'info')
  if (scene === 'profileFailed' && !u.tried) {
    u.tried = true
    return popup('画像生成未完成', '读取资料时连接中断，当前画像未变化。', '重试', 'ux:buildProfile')
  }
  u.base = head
  u.proposed = '压测结论附上回放批次和网关追踪号。先列出可能重复的订单，再说明核对依据。'
  u.genPrompt = uxStore('prompt').length
  if (scene === 'profileReady') {
    rows.push({ body: u.proposed, extra: '手动生成', prompt: u.genPrompt })
    return go('profile', '已更新画像，当前修订 ' + rows.length + '。')
  }
  u.profilePending = true
  u.profileState = 'pending'
  u.change = 'profile'
  go('profile', '已生成待审核的画像。现有画像继续生效。')
}
function uxDecideChange(ok) {
  const u = ux(),
    kind = u.change
  if (
    !canReview() ||
    !['tag', 'profile'].includes(kind) ||
    (u[kind + 'State'] && u[kind + 'State'] !== 'pending')
  )
    return go('queue', '审核状态已变化。', 'warning')
  if (!ok) {
    const reason = $('#ux-reason').value.trim()
    if (!reason) return fail('请说明拒绝原因。')
    u[kind + 'Reason'] = reason
  }
  if (kind === 'profile') {
    if (ok) {
      if (uxStore('profile').length !== u.base)
        return go('inspectChange', '画像已更新。不能覆盖新的修订。', 'warning')
      u.profileResult = uxStore('profile').push({ body: u.proposed, extra: '审核通过', prompt: u.genPrompt })
    }
    u.profilePending = false
  }
  u[kind + 'State'] = ok ? 'approved' : 'rejected'
  go(
    'inspectChange',
    ok
      ? kind === 'tag'
        ? '标签已更新，正文未变。'
        : '已发布画像修订 ' + u.profileResult + '。'
      : '已拒绝候选。',
  )
}
const uxJobs = [
  ['技能提炼', '已完成', '今天 14:30', 'run_730', '压测流量分批恢复', '生成 1 个技能候选'],
  [
    '经验精炼',
    '部分失败',
    '今天 12:10',
    'run_729',
    '订单核对使用业务单号',
    '1 组材料已处理，另 1 组证据不可读。',
  ],
  ['技能提炼', '失败', '昨天 17:40', 'run_728', '压测流量分批恢复', '模型服务不可用，未保存结果。'],
  ['经验精炼', '已完成', '周一 08:30', 'run_716', '灰度环境使用独立样本', '没有需要保存的变化。'],
]
function uxRunList() {
  const u = ux(),
    rows = uxJobs
      .map(([n, s, t, id], i) =>
        u.jobFilter && u.jobFilter !== '全部状态' && u.jobFilter !== s
          ? ''
          : row(n + ' · ' + s, t + ' · ' + id, uxBtn('查看运行', 'job:' + i)),
      )
      .filter(Boolean)
  return panel(
    '运行历史',
    uxPager('jobs', rows),
    uxSwitch('jobFilter', '处理结果', ['全部状态', '已完成', '部分失败', '失败'], u.jobFilter),
  )
}
function uxRunDetail() {
  const i = ux().run,
    [n, s, t, id, material, result] = uxJobs[i]
  return readingPage(
    n,
    id + ' · ' + t + ' · ' + s,
    sectionText('处理结果', result) +
      (i === 1 ? uxFold('未处理的材料', '1 条', '缺少对原始证据的访问权限。已完成的结果保留。', true) : '') +
      (i === 0 && canReview() ? uxBtn('核对候选与决定', 'jobReview') : ''),
    '<h2>输入</h2>' +
      row(
        material,
        i === 0 || i === 2 ? '经验 · 修订 1' : '记忆 · 修订 ' + (i === 1 ? 2 : 2),
        i === 0 || i === 2 ? link('阅读', 'peekItem:local') : uxLink('阅读', 'memory:' + (i === 1 ? 1 : 4)),
      ),
    '',
    '',
  )
}
const uxSources = [
  ['订单回放记录', '今天 14:32', 'src_orders', 'content', 'order'],
  ['网关追踪样本', '今天 11:20', 'src_trace', 'content', 'trace'],
  ['回放批次 17', '昨天 15:30', 'src_17', 'content', 'batch'],
  ['灰度抽样', '昨天 12:12', 'src_16', 'content', 'sample'],
  ['订单导出清单', '周一 12:01', 'ref_15', 'reference', 'ref'],
]
function uxRecords() {
  const u = ux(),
    rows = uxSources
      .map(([name, date, id, type], i) =>
        (u.sourceKind && u.sourceKind !== '全部类型' && u.sourceKind !== type) ||
        (u.sourceQuery && !(name + id).includes(u.sourceQuery))
          ? ''
          : row(
              name,
              date + ' · ' + id + ' · ' + type,
              actions(
                uxBtn(type === 'content' ? '查看原文' : '查看引用', 'source:' + i),
                uxBtn('关联制品', 'refs:' + i),
              ),
            ),
      )
      .filter(Boolean)
  const warn = u.blocked
    ? resultLine(
        '主题记忆处理受阻',
        '已达到尝试次数上限 · 阻塞记录 B-17',
        uxBtn('查看原因', 'block'),
        'orange',
      )
    : ''
  return (
    heading('来源记录', label(scope), uxBtn('查看处理进度', 'progress')) +
    warn +
    uxTools(
      uxSearch('sourceQuery', '查找标题或 ID'),
      uxSwitch('sourceKind', '类型', ['全部类型', 'content', 'reference'], u.sourceKind),
      uxFilter('sourceQuery'),
    ) +
    panel('已保存资料', uxPager('sources', rows)) +
    panel(
      '自动处理',
      row('最近输入', '今天 14:32 · 不同任务分别处理', btn('查看进度', 'inspectProcessing')) +
        row('操作结果', '按输入、目标和产物追溯', uxBtn('查看结果', 'outcomes')),
    )
  )
}
function uxSource(i, refs) {
  const [name, date, id, type, key] = uxSources[i],
    u = ux()
  if (refs) {
    popup(
      '关联制品',
      row(name, id) +
        (i === 1
          ? hint('关联信息暂时不可用。')
          : i > 1
            ? hint('尚无关联制品。')
            : row(mem, '记忆 · 修订 3', uxLink('阅读', 'memory:0')) +
              row(knownSkills[0].title, '技能 · 修订 3', btn('阅读', 'viewSkill:0:3'))),
    )
  } else if (i === 1 && scene === 'sourceLost' && !u.recovered) {
    u.recovered = true
    return popup('原文暂时不可用', row(name, '读取超时，关联制品仍可查看。'), '重新读取', 'ux:source:1')
  } else {
    popup(
      name,
      factList([
        ['首次保存', date],
        ['资料 ID', id],
        ['类型', type],
      ]) +
        (type === 'content'
          ? uxText(evidenceNames[key] ? evidenceBody(key) : '回放 17 号样本。确认重试前后写入结果一致。') +
            uxFold('原始字段', 'JSON', uxText(JSON.stringify({ batch: 17, event: 'replay', id }, null, 2)))
          : hint('仅保存外部引用，没有可读取的正文。')),
    )
  }
  pinActions(btn('返回来源记录', 'close'))
}
function uxProgress() {
  const u = ux()
  popup(
    '处理进度',
    [
      ['记忆', '已处理至 36 / 36', '已追平'],
      ['画像', '已处理至 30 / 36', '等待处理'],
      ['经验', '未启用', '—'],
      [
        '主题记忆',
        u.blocked ? '记录 B-17 · 已达到尝试上限' : u.queued ? '重试已受理' : '暂无最新观察',
        u.blocked ? '受阻' : u.queued ? '等待处理' : '未知',
      ],
    ]
      .map(([name, position, state]) =>
        row(
          name,
          position,
          u.blocked && name === '主题记忆'
            ? uxBtn('查看原因', 'block')
            : badge(state, state === '已追平' ? 'green' : 'secondary'),
        ),
      )
      .join('') +
      explain(
        '如何理解处理位置？',
        '只表示任务检查到的输入位置。跳过的输入也会推进位置，保存结果需查看操作记录。',
      ),
  )
  pinActions(btn('关闭', 'close') + uxBtn('查看操作结果', 'outcomes'))
}
function uxOutcomes() {
  popup(
    '操作结果',
    row(
      '生成画像',
      '输入 16 – 36 · 提出候选',
      canReview() && ux().profilePending
        ? uxBtn('查看候选', 'change:profile')
        : uxBtn('查看画像', 'version:profile:0'),
    ) +
      row('技能提炼', '输入为经验修订 1 · 运行 run_730', uxBtn('查看运行', 'job:0')) +
      row('修订技能', '目标修订 2 · 已保存修订 3', btn('查看结果', 'viewSkill:0:3')) +
      hint('仅显示近期可读取的结果。更早的操作可能不在列表中。'),
  )
  pinActions(btn('关闭', 'close'))
}
