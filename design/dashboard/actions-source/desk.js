function weave() {
  let lines = ''
  for (let n = 0; n < 21; n++) {
    const j = n / 20
    lines += `<path d="M 0 ${157 - 58 * j} C 108 ${156 - 52 * j} 115 ${8 + 172 * j} 212 ${51 + 81 * j} S 295 ${197 - 260 * j} 429 ${47 + 44 * j}"/>`
  }
  return `<svg aria-hidden="true" class="weave" viewBox="0 0 400 194" fill="none" preserveAspectRatio="none"><defs><linearGradient id="thread"><stop stop-color="currentColor" stop-opacity="0"/><stop offset=".55" stop-color="currentColor" stop-opacity=".42"/><stop offset="1" stop-color="currentColor" stop-opacity=".74"/></linearGradient></defs><g stroke="url(#thread)" stroke-width=".9">${lines}</g></svg>`
}
function startWork() {
  const project = scope === 1 || scope === 2,
    team = scope === 3
  const access = currentAccess()
  const context =
    member() && active
      ? (scope === 0 || groupKey(scope) ? '星河研发组　/　' : '') + access
      : kind(scope) + '空间'
  const tools = [
    ...spaceActions(scope),
    shareShortcut(),
    activeMember() && btn(svg('dots', 18), 'spaceInfo', 'btn-icon', 'aria-label="空间详情" title="空间详情"'),
  ].filter(Boolean)
  const header = heading(scopes[scope], context, tools.length ? actions(...tools) : '')
  const trouble =
    scene === 'issueHome' && !data.recovered
      ? `<div class="alert alert-warning d-flex align-items-center flex-wrap gap-2"><div class="me-auto"><b>用量暂时不可用</b><div>其他内容仍可阅读。</div></div>${btn('重新加载用量', 'loadUsage', 'btn-sm')}</div>`
      : ''
  const quiet = scene === 'withoutHandoff' && scope === 0
  const handoff = `<section class="lead-story">${weave()}<div class="story-label">${svg('arrows-exchange', 17)} 最近交接 <time>今天 14:32</time></div><h2>${focusTitle()}</h2><p>${nextAction()}</p>${primary('打开交接' + svg('arrow-right', 17), 'handoff')}</section>`
  const pending = canReview() && pendingCount(),
    candidate =
      data.decision === 'pending' ? book().proposal : book().runs.find((x) => x[1] === 'pending')?.[0]
  const delivered = scope === 1 && sharing && data.copy
  const next = pending
    ? [
        'clipboard-check',
        '待审核',
        esc(candidate.value.title),
        methodName(candidate.family) + '候选 · 第 ' + candidate.version + ' 版',
        '核对依据',
        'quickReview',
      ]
    : delivered
      ? ['circle-check', '项目新经验', experience, '项目副本 · 修订 2', '查看副本与回执', 'copy']
      : ['book', '相关主题', '超时与重试', '主题记忆 · 排障记录', '阅读主题', 'topics']
  const task = `<section class="desk-task"><div class="task-label">${svg(next[0], 18)}${next[1]}${pending ? '<span class="pending-count">' + pending + '</span>' : ''}</div><h3>${next[2]}</h3><p>${next[3]}</p>${link(next[4] + svg('arrow-right', 16), next[5])}</section>`
  const item = (ico, color, title, meta, stamp, action) =>
    `<button class="piece" data-do="${action}">${marker(ico, color)}<span>${title}<small>${meta}</small></span><time>${stamp}</time>${svg('chevron-right', 16)}</button>`
  const recent = `<section class="recent"><div class="title-row"><h2>最近保存</h2>${link('记忆目录' + svg('arrow-right', 16), 'notes')}</div>${item('brain', 'blue', mem, '记忆 · 修订 3', '今天 14:32', 'readRecent') + item('tools', 'teal', '压测流量分批恢复', '经验 · 修订 1', '今天 11:20', 'readLocal') + item('hierarchy-2', 'purple', '超时与重试', '主题记忆', '昨天 17:40', 'topics')}</section>`
  const inventory = [
    ['记忆', project || team ? 24 : 18, 'notes'],
    ['主题记忆', 3, 'topics'],
    ['经验', book().stories.length + 1 + (delivered ? 1 : 0), 'methods'],
    ['技能', book().items.length, 'skills'],
    ['交接', quiet ? 0 : 4, 'handoffs'],
    ['画像', 1, 'profile'],
  ]
  const stats = `<section class="activity" aria-label="空间概览"><div class="inventory">${inventory.map(([k, n, a]) => `<button data-do="${a}"><span>${k}</span><strong>${n}</strong></button>`).join('')}</div>
 <div class="activity-links">${link('累计保存来源 <strong>' + (project || team ? 82 : 36) + '</strong>', 'records')}
 ${link('近 7 天上下文准备 <strong>' + (project || team ? 153 : 48) + '</strong>', 'diagnostics')}
 ${!trouble ? link(svg('chart-bar', 16) + '查看用量', 'usage') : ''}${btn(helpMark() + '统计口径', 'inventoryInfo', 'btn-link p-0', 'aria-expanded="false" aria-controls="inventory-notes"')}</div>
 <div id="inventory-notes" hidden><div class="inventory-inner"><div>${factList([
   ['库存', '当前空间的最新版本，包含不同生命周期状态。'],
   ['已保存来源', '当前空间的累计数量。'],
   ['上下文准备', '近 7 天的准备次数，工具是否采用需另行核对。'],
 ])}</div>${btn('收起', 'foldInventory', 'btn-sm')}</div></div></section>`
  const quick = org
    ? `<section class="star-block">${hubMarkup}<div class="pin-empty"><h2>星标空间</h2><p>点击空间名旁的星标，即可从这里直接打开。</p>${link('查找空间', 'switch')}</div></section>`
    : ''
  const usage = trouble
    ? ''
    : `<details class="usage-preview"><summary><span>${svg('chart-bar', 18)} Token 用量</span><span>近 7 天</span><span>${scene === 'missingUsage' ? '没有可比记录' : '参考内容估算' + periodTotals().change}</span>${svg('chevron-down', 16)}</summary>${comparison()}<div class="mt-3">${link('查看用量明细', 'usage')}</div></details>`
  return (
    header +
    trouble +
    stats +
    (ux().blocked
      ? resultLine('主题记忆处理受阻', '尝试次数已达上限', uxBtn('查看原因', 'block'), 'orange')
      : '') +
    `<div class="desk${quiet ? ' quiet-desk' : ''}">${quiet ? recent + quick : handoff + task + recent + quick}</div>${usage}` +
    uxFold(
      '最近输入',
      '今天 14:32 · 订单回放记录',
      row('订单回放记录', '已保存 · 记忆处理已追平', btn('查看来源', 'records')) +
        row('操作结果', '按已保存的版本核对', uxBtn('查看结果', 'outcomes')),
    )
  )
}
const library = [
  [
    mem,
    '修订 3',
    '今天 14:32',
    '客户端收到超时响应时，服务端可能已经完成写入。重试前先查询订单状态，避免重复创建。',
    '同一笔订单重试时，沿用首次请求携带的幂等键。比较两次返回的订单号，并保留服务端的请求标识。',
  ],
  [
    '订单核对使用业务单号',
    '修订 2',
    '今天 11:20',
    '先核对业务单号，再定位内部订单号。',
    '回放样本中请同时保留请求时间和业务单号。',
  ],
  [
    '区分连接超时和响应超时',
    '修订 1',
    '昨天 17:40',
    '连接建立前与写入后超时需要不同的排查步骤。',
    '先确认客户端日志中的失败阶段，再核对服务端的请求记录。',
  ],
  [
    '保留回放前的队列水位',
    '修订 1',
    '昨天 11:05',
    '压测恢复前排查旧请求堆积。',
    '分批增加流量，记录每一批的队列长度。',
  ],
  [
    '灰度环境使用独立样本',
    '修订 2',
    '周一 16:20',
    '每个环境独立准备数据。',
    '保留可复核的原始样本，更新记录时指定环境和批次。',
  ],
]

library.push(
  ...['已过期的演练约定', '合并相同请求的识别规则', '废弃的灰度测试计划'].map((t, i) => [
    t,
    '修订 1',
    '周一 10:20',
    ['测试过期后不再沿用临时策略。', '相同业务单号需要检查幂等键。', '旧回放配置已停止使用。'][i],
    '保留历史记录以便复核。',
  ]),
)
const sectionText = (title, text) => `<h3>${title}</h3><p>${text}</p>`
function reader() {
  const i = data.focusNote || 0,
    entry = library[i]
  const history =
    i === 0
      ? `<details class="versions"><summary>${svg('clock', 16)} 修订历史 <span>3 个版本</span>${svg('chevron-down', 16)}</summary>
 <div class="revisions"><h4>修订 3 · 当前版本</h4><p>${entry[4]}</p>
 <h4>修订 2 · 昨天 16:20</h4>${uxLink('查看修订 2', 'noteHistory:2')}<p>检查写入结果，再决定是否重放。保留两次请求的订单号。</p>
 <h4>修订 1 · 周一 11:10</h4>${uxLink('查看修订 1', 'noteHistory:1')}<p>请求超时后，先核对订单状态。</p></div></details>`
      : ''
  const plain = page === 'record'
  const listing = `<details class="bookmarks" ${page === 'notes' || innerWidth > 760 ? 'open' : ''}><summary>浏览其他记忆 ${svg('chevron-down', 16)}</summary>
 <label class="input-icon"><span class="input-icon-addon">${svg('search', 17)}</span><input class="form-control" id="query-notes" placeholder="在本页查找" aria-label="在本页查找" value="${esc(data.queryNote || '')}"></label>${uxSwitch('life', '记忆状态', ['有效', '已遗忘', '已合并', '已退役'], ux().life)}<div class="note-items">${library.map(([name, v, time], j) => `<button data-do="readNote:${j}" aria-pressed="${j === i}">${name}<small>${v} · ${time}</small></button>`).join('')}</div><div id="note-pages"></div><div id="no-hits" hidden>本页无匹配记录</div></details>`
  const pageHead = plain
    ? heading('记忆详情', '仅可阅读这条记录')
    : '<h1 class="visually-hidden">记忆目录</h1>'
  return (
    pageHead +
    `<div class="reader ${plain ? 'single-reader' : ''}">${plain ? '' : listing}
 <article class="document-body">
 <h2>${entry[0]}</h2><div class="note-meta">${svg('brain', 17)} 记忆 · ${!plain && ux().noteRev ? '历史版本' : entry[1] + ' · ' + entry[2]}</div>
 ${!plain && ux().life === '已合并' ? uxBtn('查看合并结果', 'memory:0') : ''}
 ${
   !plain && ux().noteRev
     ? sectionText(
         '历史修订 ' + ux().noteRev,
         ux().noteRev === 2
           ? '检查写入结果，再决定是否重放。保留两次请求的订单号。'
           : '请求超时后，先核对订单状态。',
       ) + uxBtn('查看当前修订', 'noteHistory:0')
     : `<p>${entry[3]}</p>${sectionText(i === 0 ? '重试时如何核对' : '操作要点', entry[4])}
 ${i === 0 ? '<blockquote>订单号一致，才说明这两次请求指向同一笔订单。</blockquote>' : ''}
 `
 }${plain ? '' : history}</article></div>`
  )
}
function wireReader() {
  const input = $('#query-notes')
  if (!input) return
  searchMode()
  const breakpoint = matchMedia('(max-width:760px)')
  const list = $('.bookmarks')
  const adapt = () => {
    list.open = !breakpoint.matches || page === 'notes'
  }
  breakpoint.onchange = adapt
  const chrome = $('.app-chrome'),
    cleanup = chrome.cleanup
  chrome.cleanup = () => {
    breakpoint.onchange = null
    cleanup?.()
  }
}
function readingPage(title, meta, body, aside, returnTo, where, tool = '') {
  return `<div class="reading-bar">${tool}</div><div class="reading-grid"><article class="document-body"><h1>${title}</h1><div class="note-meta">${meta}</div>${body}</article><aside>${aside}</aside></div>`
}
function localStory() {
  const from = data.storyOrigin || 'methods'
  return readingPage(
    '压测流量分批恢复',
    '本地经验 · 修订 1 · 今天 11:20',
    '<p>队列里还有超时的旧请求。直接恢复全部流量，容易让重试和新请求同时写入。</p>' +
      sectionText(
        '行动',
        '记录队列水位，选一组可以回放的请求。用首次请求的幂等键逐条重试，核对返回的订单号。',
      ) +
      sectionText('结果', '确认没有重复写入后，再逐批恢复流量。观察每批的队列长度、超时数量和请求耗时。'),
    '<h2>适用范围</h2><p>可核对写入结果的订单回放任务。</p><h2>保存位置</h2><p>' + label(scope) + '</p>',
    from,
    from === 'home' ? '返回概览' : '返回经验与技能',
  )
}
function copyStory() {
  return readingPage(
    experience,
    '订单服务 · 经验副本 · 修订 2',
    '<p>首次写入响应超时后，客户端重新生成请求标识。服务端将重试视为新写入，同一笔订单被创建了两次。</p>' +
      sectionText('复现条件', '首次写入完成、客户端没有收到响应，并且重试时没有复用幂等键。') +
      sectionText('处理方式', '回放时复用首次请求的幂等键，核对两次返回的订单号。'),
    '<h2>交付回执</h2>' +
      badge('已交付', 'green') +
      factList([
        ['本地修订', '2'],
        ['经验 ID', 'exp_orders'],
      ]) +
      explain(
        '副本和原件',
        '只读取本项目的副本。撤销授权后停止更新，已有副本保留。每次同步只拉取最新有效版本，不可直接改写同步副本。交付不会自动发起 Dream。',
      ),
    data.returnInbox ? 'in' : 'methods',
    data.returnInbox ? '返回接收订阅' : '返回经验目录',
    canWrite() ? primary('选择经验发起 Dream', 'dream') : '',
  )
}
function topicStory() {
  return readingPage(
    '超时与重试',
    '主题记忆 · 昨天 17:40',
    '<p>客户端超时只说明没有按时拿到响应。是否需要重试，取决于请求在哪个阶段中断。</p>' +
      sectionText('连接建立前', '先检查连接失败的原因，再按退避策略重试。') +
      sectionText('等待响应时', '先根据业务单号查询写入结果。需要再次提交时，保留原有的幂等键。'),
    '<h2>相关记忆</h2>' +
      leaf('brain', mem, '修订 3', 'readRecent') +
      leaf('brain', library[2][0], '修订 1', 'readNote:2'),
    'home',
    '返回概览',
  )
}
function handoffStory() {
  const team = scope === 3
  return readingPage(
    focusTitle(),
    '交接详情 · 今天 14:32 · 修订 1',
    '<p>' +
      (team ? '回放队列已暂停，准备分批恢复。' : '首个请求已超时，仍需确认写入结果。') +
      '</p>' +
      sectionText('交接时记录的下一步', nextAction()) +
      '<div class="related-basis"><h3>关联材料</h3>' +
      leaf(
        team ? 'tools' : 'notes',
        team ? '压测流量分批恢复' : mem,
        team ? '经验 · 修订 1' : '记忆 · 修订 3',
        team ? 'readLocal' : 'basis',
      ) +
      '</div>',
    '<h2>交接范围</h2><p>' + label(scope) + '</p>',
    'home',
    '返回概览',
  )
}
function evidenceView(what) {
  const note = what === 'basis',
    copy = what === 'inspect'
  const title = note ? mem : copy ? experience : '压测流量分批恢复'
  const text = note
    ? library[0].slice(3)
    : copy
      ? [
          '超时后重试生成了新的请求标识，造成重复写入。',
          '回放时复用首次请求的幂等键，核对返回的订单号。证据核对止于项目副本。',
        ]
      : ['先验证少量重放请求，确认没有重复写入。', '逐批恢复流量，观察每批的队列长度和请求耗时。']
  popup(
    '核对关联材料',
    `<article class="peek"><h2>${title}</h2><div class="note-meta">${note ? '记忆 · 修订 3' : copy ? '项目副本 · 修订 2' : '本地经验 · 修订 1'}</div><p>${text.join('</p><p>')}</p></article>`,
  )
  pinActions(btn(page === 'review' ? '返回审核' : page === 'topicDoc' ? '返回主题' : '返回交接', 'close'))
}
