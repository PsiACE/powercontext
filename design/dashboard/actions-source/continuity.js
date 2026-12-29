const uxScenes = {
  experienceHistory: 'story',
  replaceReview: 'review',
  unknownReview: 'review',
  handList: 'handoffs',
  handVersion: 'handoff',
  handError: 'handoff',
  topicList: 'topics',
  topicRead: 'topicDoc',
  noteState: 'notes',
  profileRun: 'profile',
  profileReady: 'profile',
  profileQuiet: 'profile',
  profileFailed: 'profile',
  profileReview: 'inspectChange',
  promptEdit: 'prompts',
  promptConflict: 'prompts',
  reviewList: 'queue',
  tagReview: 'inspectChange',
  draftChange: 'review',
  editConflict: 'review',
  pastReview: 'queue',
  runList: 'runs',
  runPart: 'runDoc',
  sourceGroups: 'records',
  sourceBlocked: 'records',
  sourceLost: 'records',
  sourceOutcome: 'records',
  diagnosticIssue: 'traceView',
  pluginList: 'extensions',
  pluginDown: 'extensions',
  bridge: 'bridge',
  bridgeMissing: 'bridge',
  bridgeDisabled: 'bridge',
  bridgeSession: 'bridge',
  deployDeep: 'login',
  deployChanged: 'login',
  entryPaged: 'choose',
  entryLost: 'choose',
  servicePage: 'runtime',
  langSettings: 'home',
  usagePeriod: 'usage',
  oldInstruction: 'skills',
  longInstruction: 'skills',
  batchMore: 'generate',
  batchOff: 'generate',
  methodFailure: 'methods',
  scopeExpired: 'home',
  noteVersion: 'detail',
  usagePartial: 'usage',
  guideFull: 'observability',
}
const uxNames = {
  handoffs: '交接目录',
  topicDoc: '主题详情',
  queue: '审核目录',
  inspectChange: '审核详情',
  runDoc: '运行详情',
  extensions: '已安装插件',
  pluginDoc: '插件',
  bridge: '工作台',
}
function uxSetup(id) {
  if (['deployDeep', 'deployChanged', 'entryPaged', 'entryLost'].includes(id)) {
    role = 'deploy'
    mode = 'solo'
    scope = id.startsWith('entry') ? -1 : 7
  }
  if (id === 'bridgeSession') scope = 1
  if (id === 'experienceHistory') {
    ux().historyDemo = true
    ux().selected.experience = 1
  }
  if (id === 'replaceReview' || id === 'unknownReview') {
    const x = book().proposal
    x.value.name = knownSkills[0].name
    x.value.title = knownSkills[0].title
    x.replace = true
    x.baseline = id === 'replaceReview' ? 3 : null
  }
  if (id === 'handVersion') {
    ux().handoff = 1
    ux().selected.handoff = 1
  }
  if (id === 'noteVersion') ux().noteRev = 2
  if (id === 'noteState') {
    ux().life = '已合并'
    data.focusNote = 6
  }
  if (id === 'pastReview') ux().queueStatus = '已批准'
  if (id === 'tagReview') ux().change = 'tag'
  if (id === 'runPart') ux().run = 1
  if (id === 'usagePeriod') ux().range = 30
  if (id === 'sourceBlocked') ux().blocked = true
  if (id === 'profileReview') {
    ux().profilePending = true
    ux().change = 'profile'
    ux().genPrompt = 3
    ux().base = 2
    ux().proposed = '附上回放批次和网关追踪号，先核对重复写入再扩大流量。'
  }
  if (id === 'entryLost') data.entryLost = true
}
function uxStart(id) {
  const open = {
    promptConflict: 'prompt',
    promptEdit: 'prompt',
    editConflict: 'edit',
    draftChange: 'edit',
    sourceOutcome: 'outcomes',
    langSettings: 'prefs',
    scopeExpired: 'scopePage',
  }
  if (open[id]) uxAction(open[id])
  if (id === 'sourceLost') uxAction('source', 1)
  if (id === 'oldInstruction' || id === 'longInstruction') uxAction('instruction')
}
function ux() {
  return (book().ux ??= {
    selected: {},
    page: {},
    texts: {},
    drafts: {},
    change: 'tag',
    queueStatus: '待审核',
    queueKind: '全部类型',
    life: '有效',
    range: 7,
  })
}
const uxBtn = (l, a, hot = false) => (hot ? primary(l, 'ux:' + a) : btn(l, 'ux:' + a))
const uxLink = (l, a) => link(l, 'ux:' + a)
const uxArea = (name, id, text, rows = 6) =>
  `<label class="form-label" for="${id}">${name}</label><textarea class="form-control mb-3" id="${id}" rows="${rows}">${esc(text)}</textarea>`
const uxText = (s) => `<div class="ux-copy">${esc(s)}</div>`
const uxFold = (title, meta, body, open = false) =>
  `<details class="ux-fold" ${open ? 'open' : ''}><summary>${title}<small>${meta}</small>${svg('chevron-down', 16)}</summary><div>${body}</div></details>`
const uxTools = (...children) => '<div class="ux-tools">' + children.join('') + '</div>'
function uxPager(k, items, size = 3) {
  const u = ux(),
    index = Math.min(u.page[k] || 0, Math.max(0, Math.ceil(items.length / size) - 1))
  u.page[k] = index
  return (
    items.slice(index * size, (index + 1) * size).join('') +
      (items.length > size
        ? `<div class="lib-pager"><span>第 ${index + 1} 页</span>${btn('上一页', 'ux:prev:' + k, 'pc-tool', index ? '' : 'disabled')}${btn('下一页', 'ux:next:' + k, 'pc-tool', (index + 1) * size < items.length ? '' : 'disabled')}</div>`
        : '') || hint('没有匹配记录。')
  )
}
const uxSwitch = (id, label, values, value) => select(label, 'ux-' + id, values, value)
const uxSearch = (k, label) => input(label, 'ux-' + k, ux()[k] || '', 'search')
const uxFilter = (k) => btn('查找', 'ux:filter:' + k, 'pc-tool')
function uxItems() {
  return {
    handoff: [
      [
        focusTitle(),
        '今天 14:32',
        '压测首批回放完成。首次请求超时，写入结果待核对。',
        nextAction(),
        '未记录灰度环境的队列水位。',
        '进行中',
      ],
      [
        '恢复灰度环境的回放流量',
        '昨天 16:08',
        '首批请求均返回相同的订单号，灰度环境已完成抽样。',
        '将流量恢复至 10%，观察 20 分钟。',
        '未覆盖跨区请求。',
        '进行中',
      ],
      ['确认订单索引更新', '周一 11:16', '索引状态与主表一致，抽样检查已经结束。', '', '无', '已完成'],
      [
        '核对异步通知',
        '周一 15:48',
        '下游测试环境暂时不可用。',
        '等待下游恢复后重发测试通知。',
        '未收到对端确认。',
        '受阻',
      ],
    ],
    topic: [
      ['超时与重试', '昨天 17:40', library[0][3], library[0][4]],
      ['订单写入核对', '昨天 11:20', library[1][3], library[1][4]],
      ['灰度回放', '周一 16:20', library[4][3], library[4][4]],
    ],
  }
}
const builtinPrompt = '从最近的工作记录中提取稳定、可复核的工作偏好。仅使用有明确依据的事实，保留适用范围。'
const promptTypes = [
  ['生成画像', builtinPrompt],
  ['提取记忆', '仅提取对后续任务有帮助的具体事实。'],
  ['主题记忆规划', '根据材料决定主题的边界。'],
  ['主题记忆归并', '合并重复线索，保留支持每个结论的依据。'],
  ['提炼经验', '说明情境、行动和结果。'],
  ['推导技能', '按用途组织步骤与校验要求。'],
]
function uxStore(f) {
  const u = ux(),
    i = u[f] || 0,
    id = f + '-' + i
  if (!u.texts[id]) {
    const entry = uxItems()[f]?.[i]
    const initial = {
      profile: [
        ['优先记录可复核的测试数据。', '自动生成'],
        [
          '保留回放样本与压测结论。先给出判断，再列出能复现问题的请求和结果。\n\n按项目归档。记录环境、业务单号、请求标识和重试次数。',
          '手动生成',
        ],
      ],
      prompt: [
        [builtinPrompt, '自动'],
        ['从测试结果提取工作偏好，保留复现条件。', '自定义'],
        [builtinPrompt, '自动'],
      ],
      experience: [
        ['队列积压时先检查写入，再逐步恢复回放。', '本地经验'],
        ...(u.historyDemo
          ? [['记录所有队列水位。用首次请求的幂等键进行回放，再逐批恢复流量。', '本地经验']]
          : []),
      ],
      handoff:
        i === 0
          ? [[entry?.[2], entry?.[3]]]
          : [
              ['回放和核对尚未结束。', '先确认测试结果。'],
              [entry?.[2], entry?.[3]],
            ],
      topic: [
        ['确认重试请求是否已经写入。', '核对首次请求的记录。'],
        [entry?.[2], entry?.[3]],
      ],
    }
    u.texts[id] = initial[f].map(([body, extra]) => ({ body, extra, prompt: f === 'profile' ? 3 : null }))
  }
  return u.texts[id]
}
function uxVersion(f) {
  const rows = uxStore(f),
    rev = ux().selected[f] || rows.length
  return { rows, rev, v: rows[rev - 1], head: rows.length, old: rev !== rows.length }
}
const uxCanRestore = (f) => canModify() && (f !== 'prompt' || capabilities().manage || !member())
function uxHistory(f) {
  const { rows, rev, head, old } = uxVersion(f)
  if (head === 1) return ''
  return `<details class="versions ux-history"><summary>修订历史 <span>${head} 个版本</span>${svg('chevron-down', 16)}</summary>${uxPager('rev' + f, rows.map((v, i) => row('修订 ' + (i + 1) + (i + 1 === head ? ' · 当前' : ''), v.from ? '恢复自修订 ' + v.from : esc(v.body.slice(0, 32)), i + 1 === rev ? badge('正在阅读') : f === 'profile' && i === 0 ? btn('打开', 'profileOld') : uxBtn('打开', 'version:' + f + ':' + (i + 1)))).reverse(), 3)}</details>`
}
function uxHistoryTools(f) {
  if (!uxVersion(f).old) return ''
  return actions(
    uxBtn('查看当前修订', 'version:' + f + ':0'),
    uxBtn('对比当前版本', 'compare:' + f),
    uxCanRestore(f) ? uxBtn('恢复此版本', 'restore:' + f) : '',
  )
}
function uxDirectory(f) {
  const hand = f === 'handoff',
    u = ux(),
    list = uxItems()[f]
  const entries = list
    .map(([name, date, body, next, ...more], i) =>
      !hand && u.topicQuery && ![name, body, next].join(' ').includes(u.topicQuery)
        ? ''
        : `<button class="method-entry" data-do="ux:read:${f}:${i}">${marker(hand ? 'arrows-exchange' : 'hierarchy-2', hand ? 'blue' : 'teal')}<span><b>${name}</b><small>${date}　·　${hand ? more[1] : '主题记忆'}</small><span>${esc(next || '没有待办事项')}</span></span>${svg('chevron-right', 17)}</button>`,
    )
    .filter(Boolean)
  return (
    heading(hand ? '交接' : '主题记忆', label(scope)) +
    (hand ? '' : uxTools(uxSearch('topicQuery', '搜索主题或正文'), uxFilter('topicQuery'))) +
    panel(hand ? '已保存的交接' : '主题目录', uxPager(f, entries, hand ? 3 : 2))
  )
}
function uxDocument(f) {
  const hand = f === 'handoff',
    i = ux()[f] || 0,
    [title, date, , , omissions, state] = uxItems()[f][i]
  const { rev, v, old } = uxVersion(f)
  const body =
    uxText(v.body) +
    sectionText(hand ? '下一步' : '处理方式', esc(v.extra || '没有待办事项。')) +
    (hand ? sectionText('未包含的信息', omissions) : '') +
    uxHistory(f)
  const refs =
    hand && i === 0 && scope === 3
      ? leaf('tools', '压测流量分批恢复', '经验 · 修订 1', 'readLocal')
      : leaf('brain', mem, '记忆 · 修订 3', 'basis')
  return readingPage(
    title,
    (hand ? '交接详情 · ' + state : '主题记忆') + ' · ' + date + ' · ' + (old ? '历史' : '') + '修订 ' + rev,
    body,
    '<h2>关联材料</h2>' +
      refs +
      (hand ? '' : leaf('brain', library[2][0], '记忆 · 修订 1', 'readNote:2')) +
      '<h2>处理记录</h2>' +
      uxLink('查看输入与结果', 'outcomes'),
    '',
    '',
    actions(hand ? uxBtn('下载 Markdown', 'download', true) : '', uxHistoryTools(f)),
  )
}
function uxExport() {
  const { rev, v } = uxVersion('handoff'),
    u = ux(),
    [title, date, , , omit, state] = uxItems().handoff[u.handoff || 0]
  if (scene === 'handError' && !u.downloadRetry) {
    u.downloadRetry = true
    return popup('下载未完成', '读取交接时连接中断。已保留修订 ' + rev + '。', '重新下载', 'ux:download')
  }
  const body =
    '# ' +
    title +
    '\n\n' +
    scopes[scope] +
    ' · ' +
    date +
    ' · 修订 ' +
    rev +
    ' · ' +
    state +
    '\n\n' +
    v.body +
    '\n\n## 下一步\n\n' +
    (v.extra || '无') +
    '\n\n## 未包含的信息\n\n' +
    omit +
    '\n\n## 关联材料\n\n' +
    (scope === 3 && !u.handoff ? '压测流量分批恢复 · 修订 1' : mem + ' · 修订 3') +
    '\n'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }))
  a.download = 'handoff-r' + rev + '.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  close()
}
function uxProfile() {
  const u = ux(),
    { v, rev, old } = uxVersion('profile')
  const can = canWrite() && canModify()
  const tools = old
    ? uxHistoryTools('profile')
    : u.profilePending
      ? canReview()
        ? uxBtn('审核候选', 'change:profile', true)
        : badge('等待审核')
      : can
        ? uxBtn('生成画像', 'generateProfile', true)
        : ''
  return readingPage(
    '工作偏好',
    label(scope) + ' · ' + (old ? '历史修订 ' : '当前修订 ') + rev + ' · ' + v.extra,
    uxText(v.body) + uxHistory('profile'),
    '<h2>生成依据</h2>' +
      factList([
        ['保存时间', rev === 1 ? '周一 11:10' : rev === 2 ? '昨天 16:20' : '刚刚'],
        ['处理窗口', rev === 1 ? '1 – 15' : '16 – 36'],
      ]) +
      row('订单回放记录', 'src_orders', link('阅读', 'peekItem:order')) +
      (v.prompt ? row('画像提示词', '修订 ' + v.prompt, uxLink('查看', 'promptRef:' + v.prompt)) : '') +
      uxLink('查看处理结果', 'outcomes'),
    '',
    '',
    tools,
  )
}
function uxPrompts() {
  const u = ux(),
    { v, rev, old } = uxVersion('prompt')
  const list = promptTypes
    .map(([name, text], i) => {
      const source =
        i === 0 ? (v.extra === '自动' ? '内置默认' : '空间自定义') : i === 2 ? '部署指导' : '内置默认'
      if (
        (u.promptSource && u.promptSource !== '全部来源' && u.promptSource !== source) ||
        (u.promptQuery && !(name + (i ? text : v.body)).includes(u.promptQuery))
      )
        return ''
      const meta = source + (i === 0 ? ' · ' + (old ? '历史' : '') + '修订 ' + rev : '')
      return uxFold(
        name,
        meta,
        uxText(i ? text : v.body) +
          explain(
            '模板与示例',
            factList([
              ['模板版本', 'v1'],
              ['内置指导', text],
              ['示例', '以材料中的具体行动为依据，保留原有证据指向。'],
            ]),
          ) +
          (i
            ? ''
            : (old ? uxHistoryTools('prompt') : uxCanRestore('prompt') ? uxBtn('编辑指导', 'prompt') : '') +
              uxHistory('prompt')),
        i === 0,
      )
    })
    .join('')
  return (
    heading('提示词', label(scope)) +
    uxTools(
      uxSearch('promptQuery', '查找用途或内容'),
      uxSwitch('promptSource', '来源', ['全部来源', '内置默认', '空间自定义', '部署指导'], u.promptSource),
      uxFilter('promptQuery'),
    ) +
    panel('按用途查看', list || hint('没有匹配的提示词。')) +
    explain('保存后何时生效？', '只影响后续处理，已有制品和示例保留。保存不会调用模型。')
  )
}
function uxEditPrompt() {
  const { v, head } = uxVersion('prompt'),
    u = ux()
  u.editHead = head
  popup(
    '编辑画像指导',
    uxSwitch('promptMode', '使用方式', ['自动', '自定义'], u.draftMode || '自定义') +
      '<div id="ux-edit">' +
      uxArea('自定义指令', 'ux-body', u.promptDraft ?? v.body) +
      '</div><div id="ux-auto" hidden>' +
      uxText(builtinPrompt) +
      '</div>' +
      hint('仅用于之后的画像生成。已有示例保留。'),
    '保存',
    'ux:savePrompt',
    false,
    true,
  )
  const set = () => {
    $('#ux-edit').hidden = $('#ux-promptMode').value === '自动'
    $('#ux-auto').hidden = !$('#ux-edit').hidden
  }
  $('#ux-promptMode').onchange = set
  set()
}
function uxSavePrompt() {
  const u = ux(),
    mode = $('#ux-promptMode').value,
    body = mode === '自动' ? builtinPrompt : $('#ux-body').value.trim(),
    { rows } = uxVersion('prompt')
  if (!body) return fail('填写指令，或改用自动模式。')
  if (scene === 'promptConflict' && !u.changed) {
    rows.push({ body: '保留可验证的偏好和应用范围。', extra: '自定义' })
    u.changed = true
  }
  if (rows.length !== u.editHead) {
    u.promptDraft = $('#ux-body').value
    u.draftMode = mode
    popup(
      '画像指导已更新',
      uxFold('最新版本', '修订 ' + rows.length, uxText(rows.at(-1).body), true) +
        uxFold('你的草稿', mode, uxText(body), true),
    )
    return pinActions(uxBtn('查看最新版本', 'discard') + uxBtn('继续编辑草稿', 'prompt', true))
  }
  rows.push({ body, extra: mode })
  u.selected.prompt = 0
  u.promptSource = '全部来源'
  u.promptQuery = ''
  delete u.promptDraft
  delete u.draftMode
  go('prompts', '画像指导已保存为修订 ' + rows.length + '。')
}
