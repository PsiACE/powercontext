const knownSkills = [
  {
    name: 'trace-request-path',
    title: '验证请求追踪链路',
    when: '当请求跨过网关和多个服务，响应超时或日志无法串联时，用一次可识别的请求核对链路。',
    steps: [
      '在灰度环境发送一笔测试请求，记下业务单号、发起时间和请求标识。',
      '按请求标识依次查找网关、订单服务和写入日志，核对每一跳的时间与上游标识。',
      '找到第一处标识缺失或改变的位置，保留该段的请求样本和返回状态。',
    ],
    checks: ['每一跳都能回溯到同一次请求。', '同一次重试的业务单号一致，单次请求标识可区分。'],
    refs: ['订单回放记录', '网关追踪样本'],
  },
  {
    name: 'check-queue-drain',
    title: '分批恢复前检查队列水位',
    when: '适用于队列暂停后的小流量回放。',
    steps: [
      '保存恢复前的队列水位和最早入队时间。',
      '只恢复第一批请求，观察队列与错误率。',
      '确认水位回落后再恢复下一批。',
    ],
    checks: ['积压没有持续增长。', '回放前后无新增重复写入。'],
    refs: ['流量恢复记录'],
  },
]
const skillDraft = () => ({
  name: 'verify-retry-idempotency',
  title: skill,
  when: '在调整超时重试策略之后、扩大压测流量之前，验证重复提交不会重复写入。',
  steps: [
    '用同一业务单号发起一笔测试订单，记录首次请求的幂等键。',
    '模拟首次响应超时，沿用相同的幂等键和请求内容再次提交。',
    '核对两次返回的订单号，再按业务单号查询实际写入次数。',
  ],
  checks: ['两次返回同一个订单号。', '同一业务单号仅有一条写入记录。'],
})
const firstSkill = {
  ...knownSkills[0],
  steps: [knownSkills[0].steps[0], '根据发起时间在订单服务中搜索请求日志。'],
  checks: [knownSkills[0].checks[0]],
}
const defaultProposal = () => ({
  runId: 'run_730',
  family: 'skill',
  version: 1,
  origin: 'dream',
  value: skillDraft(),
  refs: [...(scope === 1 && sharing && data.copy ? ['copy'] : []), 'local'],
})
function book() {
  data.books ??= {}
  return (data.books[scope] ??= {
    items: [
      [firstSkill, { ...knownSkills[0], steps: knownSkills[0].steps.slice(0, 2) }, knownSkills[0]],
      [knownSkills[1]],
    ],
    proposal: defaultProposal(),
    chosen: 0,
    rev: 3,
    q: '',
    offset: 0,
    method: 'skill',
    stories: [],
    runs: [],
    replace: !member() || scope === 0,
  })
}
const docTitle = () => book().proposal.value.title
const currentDoc = () => book().items[book().chosen][book().rev - 1]
const canModify = () => book().replace && canRead()
const chooseKind = (family) => {
  const b = book()
  if (b.method !== family) {
    b.method = family
    b.q = ''
    b.offset = 0
  }
}
const exactSkill = (i, r) => {
  const b = book()
  chooseKind('skill')
  b.chosen = i
  b.rev = r || b.items[i].length
  b.compare = null
  go('skillDoc')
}
const evidenceNames = {
  batch: '回放批次 17',
  sample: '灰度抽样',
  local: '压测流量分批恢复',
  copy: experience,
  trace: '网关追踪样本',
  order: '订单回放记录',
  memory: mem,
}
const refLabel = (k) =>
  ({
    batch: '资料 · src_17',
    sample: '资料 · src_16',
    local: '本地经验 · 修订 1',
    copy: '项目副本 · 修订 2',
    order: '资料 · src_orders',
    trace: '资料 · src_trace',
    memory: '有效记忆 · 修订 3',
  })[k]
const evidenceBody = (k) =>
  ({
    batch: '回放 17 号样本。',
    sample: '灰度订单核验结果一致。',
    local: '重放少量请求后，再逐批恢复流量。每一批都要核对耗时、队列水位和重复写入数。',
    copy: '首次写入完成但未收到响应。重试更换了请求标识，服务端再次执行写入。复盘时要求复用幂等键。',
    order: '订单回放样本 R-17。首次请求响应超时，第二次使用相同业务单号。写入记录中只有一条订单。',
    trace: '回放 R-17 自网关进入订单服务。按发起时间和请求标识核对，写入端保留相同的上游标识。',
    memory: library[0][3] + ' ' + library[0][4],
  })[k]
function inspectRecord(keys, index = 0) {
  const body = (i) => {
    const k = keys[i]
    return `<article class="peek"><h2>${evidenceNames[k]}</h2><div class="note-meta">${refLabel(k)}</div>${scene === 'materialError' && i === 1 ? alertBox('这份材料暂时无法读取。可切换其他材料或关闭后继续阅读。') : `<p>${evidenceBody(k)}</p>`}${k === 'copy' ? hint('仅展示当前项目保存的副本。') : ''}</article>`
  }
  popup(
    page === 'records' ? '资料原文' : '核对材料',
    (keys.length > 1
      ? select(
          '选择材料',
          'material',
          keys.map((k) => evidenceNames[k]),
          evidenceNames[keys[index]],
        )
      : '') +
      '<div id="material-body">' +
      body(index) +
      '</div>',
    '',
    '',
    false,
    true,
  )
  $('.modal-dialog').classList.add('source-reader')
  if ($('#material'))
    $('#material').onchange = (e) =>
      ($('#material-body').innerHTML =
        e.target.selectedIndex < 0 ? hint('请选择材料。') : body(e.target.selectedIndex))
  if (page === 'records' && canRead()) {
    const skill = book().items[0][2]
    if (skill.refs.includes(evidenceNames[keys[index]])) {
      $('#material-body').insertAdjacentHTML(
        'beforeend',
        panel('本空间的关联制品', row(esc(skill.title), '技能 · 修订 3', btn('查看版本', 'viewSkill:0:3'))),
      )
    }
  }
  pinActions(btn(page === 'records' ? '返回来源记录' : '返回阅读', 'close'))
}
function processStrip(family) {
  const fail = scene === 'statusError' && !data.refreshed
  const running = book().running
  return `<div class="process-access">${fail ? badge('处理状态不可用', 'orange') : running ? badge('Dream 处理中', 'blue') : ''}${link(svg('activity', 16) + (fail ? '重新读取' : '处理记录'), fail ? 'refreshState' : 'processingStatus')}</div>`
}
function methodList() {
  const b = book(),
    isSkill = page === 'skills'
  chooseKind(isSkill ? 'skill' : 'experience')
  const title = isSkill ? '技能' : '经验'
  const tabs = `<nav class="nav nav-tabs mb-4" aria-label="经验与技能">${[
    ['methods', '经验'],
    ['skills', '技能'],
  ]
    .map(
      ([a, l]) =>
        `<button class="nav-link ${page === a ? 'active' : ''}" data-do="${a}" ${page === a ? 'aria-current="page"' : ''}>${l}</button>`,
    )
    .join('')}</nav>`
  const candidates = [...b.runs, [b.proposal, data.decision]].filter(
    ([p, s]) => s === 'pending' && p.family === b.method,
  )
  const gen = canWrite()
    ? actions(
        btn(svg('moon-stars', 17) + '发起 Dream', 'begin:dream'),
        primary(svg('plus', 16) + '直接生成' + title, 'begin:direct'),
      )
    : ''
  const control = `<div class="lib-head">${searchBox('method-search', '搜索' + title + '名称或内容')}${processStrip(title)}</div>`
  const rows = isSkill
    ? b.items
        .map((versions, i) => {
          const v = versions.at(-1)
          return {
            key: 'viewSkill:' + i,
            title: v.title,
            sub: v.name,
            desc: v.when,
            rev: versions.length,
            words: v.steps.join(' '),
          }
        })
        .reverse()
    : [
        ...b.stories.map((v, i) => ({
          key: 'generatedStory:' + i,
          title: v.title,
          sub: '本地经验',
          desc: v.when,
          rev: 1,
        })),
        ...(scope === 1 && sharing && data.copy
          ? [
              {
                key: 'copy',
                title: experience,
                sub: '共享交付 · 项目副本',
                desc: '首次写入完成，但客户端没有收到响应。',
                rev: 2,
              },
            ]
          : []),
        {
          key: 'readLocal',
          title: evidenceNames.local,
          sub: '本地经验',
          desc: '回放队列积压时，直接恢复全部流量可能触发重复写入。',
          rev: 1,
        },
      ]
  const list = () => {
    const hits = rows.filter((x) => matchesTerm([x.title, x.desc, x.sub, x.words].join(' '), b.q))
    return (
      hits
        .slice(b.offset, b.offset + 2)
        .map(
          (x) =>
            `<button class="method-entry" data-do="${x.key}">${marker(isSkill ? 'tools' : 'book', isSkill ? 'blue' : 'teal')}<span><b>${esc(x.title)}</b><small>${esc(x.sub)}　·　修订 ${x.rev}</small><span>${esc(x.desc)}</span></span>${svg('chevron-right', 17)}</button>`,
        )
        .join('') +
      (!hits.length
        ? `<div class="p-4 text-center">没有匹配的${title}。${link('清空搜索', 'clearMethod')}</div>`
        : '') +
      (hits.length > 2
        ? `<div class="lib-pager"><span>第 ${b.offset / 2 + 1} 页</span> ${btn('上一页', 'methodPrev', 'pc-tool', b.offset ? '' : 'disabled')}${btn('下一页', 'methodNext', 'pc-tool', b.offset + 2 < hits.length ? '' : 'disabled')}</div>`
        : '')
    )
  }
  b.wire = () => {
    const input = $('#method-search')
    input.value = b.q
    input.oninput = () => {
      b.q = input.value
      b.offset = 0
      $('#method-rows').innerHTML = list()
    }
  }
  return (
    heading('经验与技能', scopes[scope], gen) +
    tabs +
    control +
    `<div id="method-rows" aria-live="polite">${list()}</div>` +
    (canReview() && candidates.length > 0
      ? `<div class="awaiting">${link(svg('clipboard-check', 17) + '待审核的' + title + ' · ' + candidates.length + svg('chevron-right', 14), 'review')}</div>`
      : '')
  )
}
const lines = (arr, tag) =>
  `<${tag} class="doc-lines">${arr.map((t) => '<li>' + esc(t) + '</li>').join('')}</${tag}>`
const skillBody = (v) =>
  `<p>${esc(v.when)}</p><h3>操作步骤</h3>${lines(v.steps, 'ol')}<h3>校验要求</h3>${lines(v.checks, 'ul')}`
function sourceKeys() {
  const b = book()
  return currentDoc().evidence || (b.chosen === 0 ? ['order', 'trace'] : ['local'])
}
function revisionList() {
  const b = book(),
    doc = currentDoc(),
    all = b.items[b.chosen],
    old = b.rev !== all.length
  const versions = all
    .map(
      (v, i) =>
        `<div class="version-row">${b.rev === i + 1 ? '<b>修订 ' + (i + 1) + '</b>' : link('修订 ' + (i + 1), 'readVersion:' + (i + 1))}${all.length === i + 1 ? badge('当前', 'blue') : ''}<span>${v.rollback ? '恢复自修订 ' + v.rollback : i ? '调整操作步骤' : '首次保存'}</span>${b.rev === i + 1 ? '' : small('比较', 'compareSkill:' + (i + 1))}</div>`,
    )
    .reverse()
    .join('')
  const cmp = all[b.compare - 1]
  const diff = cmp
    ? `<section class="comparison"><h3>修订 ${b.rev} 与修订 ${b.compare}</h3>${['steps', 'checks']
        .map(
          (k, i) =>
            '<b>' +
            ['操作步骤', '校验要求'][i] +
            '</b>' +
            [doc, cmp]
              .map(
                (v, n) =>
                  `<div>修订 ${n ? b.compare : b.rev}　${
                    v[k]
                      .filter((x) => !(n ? doc : cmp)[k].includes(x))
                      .map(esc)
                      .join(' ') || '没有独有内容'
                  }</div>`,
              )
              .join(''),
        )
        .join('')}${link('收起比较', 'compareSkill:0')}</section>`
    : ''
  const same = ['steps', 'checks', 'when', 'title'].every(
    (k) => JSON.stringify(doc[k]) === JSON.stringify(all.at(-1)[k]),
  )
  return `<details id="skill-versions" class="versions" ${b.history ? 'open' : ''}><summary>${svg('clock', 16)} 修订历史 <span>${all.length} 个版本</span>${svg('chevron-down', 16)}</summary>${versions}${diff}${old && canModify() && !same ? btn('将此版本保存为新修订', 'rollbackSkill') : ''}${old && same ? hint('内容与当前修订相同。') : ''}</details>`
}
function skillPage() {
  const b = book(),
    doc = currentDoc(),
    heads = b.items[b.chosen],
    historical = b.rev !== heads.length
  const top = `<div class="reading-bar">${trail.current?.parent?.page === 'review' ? btn('技能目录', 'skills') : historical ? btn('查看当前修订 ' + heads.length, 'readVersion:' + heads.length) : ''}</div>`
  const refs = sourceKeys()
  const refRows = refs
    .map(
      (k, i) =>
        `<button class="ref-link" data-do="material:${i}"><span>${evidenceNames[k]}<small>${refLabel(k)}</small></span>${svg('chevron-right', 15)}</button>`,
    )
    .join('')
  return (
    top +
    `<div class="reading-grid skill-layout"><article class="document-body"><div class="doc-type">${svg('tools', 16)} 技能 <span>·</span> ${scopes[scope]} <span>·</span> 修订 ${b.rev} ${historical ? badge('历史版本', 'secondary') : ''}</div>
 <h1>${esc(doc.title)}</h1><div class="note-meta">${esc(doc.name)}</div>${skillBody(doc)}${revisionList()}</article>
 <aside><h2>来源与依据</h2>${refRows}<div class="assoc"><h2>处理记录</h2>${doc.rollback ? badge('恢复自修订 ' + doc.rollback) : doc.origin ? badge(doc.origin === 'direct' ? '直接生成 · 已审核' : 'Dream · 已审核') : b.chosen === 0 && b.rev === 3 ? badge('修订已采纳', 'green') : ''}<div class="mt-2">${link('核对版本关联' + svg('arrow-right', 15), 'processingStatus')}</div></div></aside></div>`
  )
}
function rollbackDialog() {
  const b = book()
  b.expected = b.items[b.chosen].length
  popup(
    '将修订 ' + b.rev + ' 保存为新版本',
    hint('保留当前修订 ' + b.expected + ' 和全部历史。') +
      input('恢复原因', 'revision-reason', '', 'text', 'maxlength="1024"'),
    '保存新修订',
    'commitVersion',
  )
}
function commitVersion() {
  const b = book(),
    all = b.items[b.chosen],
    reason = $('#revision-reason').value.trim()
  if (!reason) return fail('请填写恢复原因。')
  if (!canModify()) return go('denied')
  if (scene === 'skillConflict' && !b.stale) {
    b.stale = true
    all.push({ ...all.at(-1), checks: [...all.at(-1).checks, '核对完整的下游返回时间。'] })
  }
  if (b.expected !== all.length) {
    b.compare = all.length
    b.history = true
    return go('skillDoc', '当前版本已变化。未保存，请与最新修订比较后再决定。', 'warning')
  }
  all.push({ ...currentDoc(), rollback: b.rev, reason })
  b.rev = all.length
  b.compare = null
  b.history = true
  return go('skillDoc', '已保存为修订 ' + b.rev + '，原版本仍可阅读。')
}

const methodName = (f) => (f === 'skill' ? '技能' : '经验')
const methodPage = (f) => (f === 'skill' ? 'skills' : 'methods')
function processingStatus() {
  const b = book(),
    detail = page === 'skillDoc',
    v = detail && currentDoc()
  const family = methodName(b.method)
  const result = detail
    ? v.rollback
      ? '从修订 ' + v.rollback + ' 恢复，原因是 ' + esc(v.reason)
      : v.origin
        ? '审核通过后写入修订 ' + b.rev
        : b.chosen === 0 && b.rev === 3
          ? '修订 2 作为目标，审核通过后写入修订 3。'
          : '当前窗口未发现与此版本关联的记录。'
    : ''
  const line = detail
    ? row('当前版本 · 修订 ' + b.rev, result) +
      (b.chosen === 0 && b.rev === 2
        ? row('作为修订目标', '修订建议已被采纳。', small('查看结果', 'readVersion:3'))
        : '')
    : row('当前处理状态', b.running ? 'Dream 正在处理所选材料。' : '近期窗口没有进行中的记录。') +
      (b.method === 'skill'
        ? row('推导技能', '最近一次任务已结束。候选是否发布由审核决定。')
        : row('来源消费', '最近一批来源处理已结束。'))
  popup(
    detail ? '核对版本关联' : '空间处理状态',
    hint(
      scopes[scope] + ' · ' + (detail ? esc(v.title) + ' · 修订 ' + b.rev : family + ' · 不受目录关键词影响'),
    ) +
      line +
      `<h3 class="mt-3">操作结果</h3>${select('操作类型', 'outcome', b.method === 'skill' ? ['推导技能', '修订技能', '修订标签'] : ['提炼经验', '修订经验', '修订标签'], detail ? '修订技能' : '推导技能')}<div id="op-result"></div>` +
      explain(
        '记录范围',
        '每次最多读取 6 条运行。只对当前操作和所选版本建立关联。没有匹配记录不代表没有执行过。',
      ) +
      '<div role="status" id="update-at"></div>',
    '',
    '',
    false,
    true,
  )
  const field = $('#outcome')
  const show = () => {
    const result = $('#op-result')
    result.innerHTML = detail
      ? field.selectedIndex === 1 && b.chosen === 0 && [2, 3].includes(b.rev)
        ? row('已采纳 · 订单追踪核验', b.rev === 3 ? '结果为此版本' : '目标为此版本')
        : hint('没有匹配的关联记录。')
      : field.selectedIndex === 2
        ? hint('近期没有标签修订。')
        : row(
            field.value + ' · 最近记录',
            field.selectedIndex === 1 ? '已保存修订' : '已完成 · 提出候选',
            b.method === 'skill' && field.selectedIndex === 1 ? small('打开修订 3', 'viewSkill:0:3') : '',
          )
    const found = result.querySelector('.item') ? 1 : 0
    result.insertAdjacentHTML('afterbegin', hint('已读取 ' + found + ' 条运行 · 未扫描全部历史'))
  }
  field.onchange = show
  show()
  $('.modal-dialog').classList.add('process-panel')
  pinActions(btn('关闭', 'close') + primary('刷新状态', 'manualStatus'))
}
function generatePage() {
  const b = book(),
    directMode = page === 'generate',
    family = page === 'dream' ? 'skill' : b.method,
    isSkill = family === 'skill'
  const noun = methodName(family),
    copies = sharing && scope === 1 && data.copy
  const choices = directMode
    ? ['来源记录', '已保存经验', ...(!isSkill ? ['有效记忆'] : [])]
    : isSkill
      ? ['已保存经验']
      : ['已保存经验', '有效记忆']
  const body = (choice) => {
    const refs =
      choice === '来源记录'
        ? ['order', 'trace']
        : choice === '有效记忆'
          ? ['memory']
          : [...(copies ? ['copy'] : []), 'local']
    return refs
      .map(
        (k) =>
          `<div class="evidence-check"><label><input class="form-check-input" id="${k}Evidence" type="checkbox" value="${k}" ${page === 'dream' ? 'checked' : ''}><span>${evidenceNames[k]}<small>${refLabel(k)}</small></span></label>${link('预览', 'peekItem:' + k)}</div>`,
      )
      .join('')
  }
  const title = directMode ? '直接生成' + noun : '用 Dream ' + (isSkill ? '提炼技能' : '精炼经验')
  if (!canWrite()) return heading(title, label(scope)) + alertBox('当前没有发起权限。')
  b.setupChoice = () => {
    const field = $('#batch-type')
    if (field) field.onchange = () => ($('#batch-choices').innerHTML = body(field.value))
  }
  return (
    heading(title, scopes[scope]) +
    `<div class="batch-panel"><section class="pt-4">${choices.length > 1 ? select('选择一种输入', 'batch-type', choices) : '<h3>选择' + choices[0] + '</h3>'}<div id="batch-choices">${body(choices[0])}</div>
 ${directMode ? '<div class="mt-4">' + input('生成原因（可选）', 'why') + '</div>' : ''}
 <div id="err" role="alert"></div><div class="batch-actions"><span id="selected-count" role="status"></span>${btn('取消', methodPage(family))}${primary(directMode ? '生成候选' : '发起 Dream', directMode ? 'directSubmit' : 'run')}</div>
 ${explain(directMode ? '生成后在哪里查看？' : 'Dream 如何处理材料？', directMode ? '只使用本页勾选的一种材料。直接生成不创建 Dream 运行，最多等待两分钟。若产生候选，可由审核者在收件箱处理。' : '只处理本页勾选的版本。可在 Dream 记录中刷新进度。产生的候选需审核后才会写入目录。' + (copies ? '共享经验仅使用本项目保存的副本。' : ''))}</section></div>`
  )
}
function startGeneration(isDirect) {
  const b = book(),
    refs = Array.from(document.querySelectorAll('#batch-choices input:checked'), (x) => x.value)
  if (!canWrite()) return go('denied')
  if (refs.length > (isDirect ? 32 : 20)) return fail('已超过可选上限。')
  if (!refs.length) return fail('请至少选择一条材料。')
  const family = page === 'dream' ? 'skill' : b.method
  const value =
    family === 'skill'
      ? skillDraft()
      : {
          title: '分批核对超时订单的写入结果',
          when: '回放期间出现重复请求。',
          action: '按业务单号核对每批请求的写入结果。',
          outcome: '确认无重复写入后才扩大流量。',
        }
  if (family === 'skill' && refs.every((k) => ['trace', 'order'].includes(k)))
    Object.assign(value, {
      title: '通过业务单号核对回放结果',
      name: 'verify-replay',
      when: '回放订单请求后，核对日志和实际写入。',
      steps: ['找到回放记录的业务单号。', '按单号查询写入记录，比较返回的订单号。'],
      checks: ['写入记录只有一条。'],
    })
  const item = { family, value, refs, origin: isDirect ? 'direct' : 'dream', version: 1 }
  if (isDirect) {
    if (scene === 'noChange') return go(methodPage(family), '没有可新增的候选，已保存内容保持不变。', 'info')
    if (scene === 'generationTimeout')
      return go(methodPage(family), '请求超时，结果待确认。请先查看审核收件箱，避免重复提交。', 'warning')
    return addProposal(item)
  }
  b.running = item
  return go('running', '已受理。可在 Dream 记录中查看进度。')
}
function addProposal(item) {
  const b = book()
  if (data.decision !== 'none') b.runs.unshift([b.proposal, data.decision])
  b.proposal = item
  data.decision = data.decisions[scope] = 'pending'
  if (item.origin === 'dream') {
    b.finished = item
    b.running = null
    return go('running', '生成完成 · 候选待审核。')
  }
  return go(canReview() ? 'review' : methodPage(item.family), '已提交候选，等待审核。')
}
function runHistory() {
  const b = book(),
    item = b.running || b.finished
  const status = b.running
    ? '处理中'
    : item === b.proposal
      ? { pending: '候选待审核', approved: '已发布', rejected: '已拒绝' }[data.decision]
      : '已完成'
  const list = item
    ? row(
        (item.family === 'skill' ? '技能提炼' : '经验精炼') + ' · ' + status,
        item.refs.map((k) => evidenceNames[k]).join('、'),
        b.running
          ? primary('刷新进度', 'refresh')
          : canReview() && item === b.proposal
            ? btn('查看审核结果', 'review')
            : '',
      )
    : ''
  return (
    heading('Dream 记录', label(scope)) +
    panel(
      '最近运行',
      list + row('技能修订 · 已完成', '验证请求追踪链路 · 目标为修订 2', small('查看结果', 'originalSkill')),
    ) +
    explain('找不到直接生成的记录？', '直接生成不创建 Dream 运行。若有候选，审核者可在收件箱中查看。')
  )
}
function storyBody(v) {
  return (
    '<h3>情境</h3><p>' +
    esc(v.when) +
    '</p><h3>行动</h3><p>' +
    esc(v.action) +
    '</p><h3>结果</h3><p>' +
    esc(v.outcome) +
    '</p>'
  )
}
function approvalPage() {
  const b = book(),
    x = b.proposal,
    title = methodName(x.family),
    pending = data.decision === 'pending'
  if (!canReview()) return heading('审核收件箱', label(scope)) + alertBox('当前无审核权限。')
  if (data.decision === 'none') return heading('审核收件箱', label(scope)) + hint('没有待审核的候选。')
  const others = b.runs
    .map(([p, state], i) =>
      row(
        esc(p.value.title),
        methodName(p.family) +
          ' · ' +
          (p.origin === 'direct' ? '直接生成' : 'Dream') +
          ' · ' +
          { approved: '已发布', pending: '待审核', rejected: '已拒绝' }[state],
        small('查看', 'openProposal:' + i),
      ),
    )
    .join('')
  const info = pending
    ? actions(uxBtn('修改候选', 'edit'), btn('拒绝', 'decline'), primary('批准并发布', 'approve'))
    : data.decision === 'approved'
      ? actions(badge('已发布', 'green'), btn('打开已保存的修订 ' + x.published.rev, 'published'))
      : badge('已拒绝', 'secondary')
  return (
    heading('审核收件箱', btn('审核目录', 'queue', 'btn-link p-0'), info) +
    `<div class="reading-grid skill-layout"><article class="document-body"><div class="doc-type">${title} · ${x.origin === 'direct' ? '直接生成' : 'Dream'} · 候选 v${x.version}</div><h1>${esc(x.value.title)}</h1>${x.reason ? hint('拒绝原因 · ' + esc(x.reason)) : ''}${x.family === 'skill' ? skillBody(x.value) : storyBody(x.value)}</article><aside><h2>所用证据</h2>${x.refs.map((k) => row(evidenceNames[k], refLabel(k), link('阅读', 'peekItem:' + k))).join('')}</aside></div>` +
    (others ? panel('其他候选', others) : '')
  )
}
function decideResult(action) {
  const b = book(),
    x = b.proposal,
    approve = action === 'approve'
  if (!canReview() || data.decision !== 'pending' || b.expectedProposal !== x)
    return go('home', '审核状态已变化，请重新核对。', 'warning')
  if (!approve && !$('#reject-reason').value.trim()) return fail('请填写拒绝原因。')
  if (approve) {
    const v = { ...x.value, evidence: x.refs, origin: x.origin }
    if (x.family === 'skill') {
      let i = b.items.findIndex((vs) => vs.at(-1).name === v.name)
      if (i === -1) {
        i = b.items.length
        b.items.push([])
      }
      x.published = { i, rev: b.items[i].push(v) }
    } else {
      x.published = { i: b.stories.push(v) - 1, rev: 1 }
    }
  } else x.reason = $('#reject-reason').value.trim()
  data.decisions[scope] = data.decision = approve ? 'approved' : 'rejected'
  data.justDecided = page === 'review'
  const msg = approve ? '已发布' + methodName(x.family) + '「' + esc(x.value.title) + '」。' : '已拒绝候选。'
  return page === 'home'
    ? go('home', msg + (approve ? link('打开保存版本', 'published') : ''), 'action')
    : go('review', msg)
}

const pendingCount = () =>
  book().runs.filter((x) => x[1] === 'pending').length + Number(data.decision === 'pending')
function onlySkill() {
  const value = currentDoc()
  return `<div class="reading-grid skill-layout"><article class="document-body"><div class="doc-type">技能 · 修订 ${book().rev} · 仅此记录</div><h1>${value.title}</h1><div class="note-meta">${value.name}</div>${skillBody(value)}</article><aside><h2>来源与依据</h2>${sourceKeys()
    .map((k, i) => row(evidenceNames[k], refLabel(k), link('核对', 'material:' + i)))
    .join('')}</aside></div>`
}
function extras() {
  const old = book().oldProfile
  if (page === 'profile')
    return readingPage(
      '工作偏好',
      label(scope) + ' · ' + (old ? '历史修订 1' : '当前修订 2'),
      '<p>保留回放样本与压测结论。先给出判断，再列出能复现问题的请求和结果。</p>' +
        (old
          ? ''
          : '<h3>记录约定</h3><p>按项目归档。记录环境、业务单号、请求标识和重试次数，以便复核。</p>') +
        '<details class="versions"><summary>修订历史 <span>2 个版本</span></summary>' +
        row('修订 2 · 当前', '新增记录约定', old ? small('打开', 'profileHead') : badge('正在阅读')) +
        row('修订 1', '首次保存', old ? badge('正在阅读') : small('打开', 'profileOld')) +
        '</details>',
      '<h2>原始材料</h2>' +
        row('订单回放记录', 'src_orders', link('阅读', 'peekItem:order')) +
        (old ? '' : '<h2>处理状态</h2>' + link('查看来源记录', 'records')),
      'home',
      '返回概览',
      old ? btn('查看当前修订', 'profileHead') : '',
    )
  if (page === 'records') {
    if (scene === 'inputReceipt' && scope === 4) return referenceList()
    const records = ['order', 'trace'].map((k) => {
      const relation = canSendInput()
        ? btn('共享单条', 'commonSpaces:' + k, '', 'aria-label="只共享' + evidenceNames[k] + '"')
        : ''
      return row(
        evidenceNames[k],
        refLabel(k).split(' · ')[1] + ' · content',
        actions(
          relation,
          btn('查看原文', 'peekItem:' + k, '', 'aria-label="查看' + evidenceNames[k] + '的原文"'),
        ),
      )
    })
    return (
      heading(
        '来源记录',
        esc(sourceName(scope)),
        canSendInput() ? btn('分发后续资料', 'commonSpaces:feed') : '',
      ) +
      panel('已保存资料', records.join('')) +
      panel(
        '自动处理',
        row(
          '空间处理进度',
          '按记忆、画像和经验分别查看当前空间的处理进度。',
          actions(btn('查看进度', 'inspectProcessing')),
        ),
      )
    )
  }
  if (page === 'runtime')
    return (
      heading('运行时', '当前服务实例', btn('重新检查', 'healthRefresh')) +
      panel(
        '服务检查',
        row('存活检查', '服务可以响应检查请求。', '', badge('存活', 'green')) +
          row(
            '就绪检查',
            !data.health ? '暂时无法读取检查结果。' : '当前实例返回 HTTP 503，暂时无法接收工作。',
            '',
            badge(!data.health ? '暂时不可检查' : '未就绪', 'orange'),
          ),
      ) +
      panel(
        '进一步检查',
        row(
          '监控与观测',
          '服务检查不能说明 Worker 是否运行，也不能证明遥测已送达。',
          btn('查看观测指南', 'observability'),
        ),
      )
    )
  if (page === 'observability')
    return readingPage(
      '监控与观测',
      '服务实例 · 排查指南',
      '<h3>先检查实例</h3><p>分开检查服务存活与就绪状态。读取超时后先核对实例地址和可达性，再重新检查。</p><h3>定位失败的请求</h3><p>按操作和结果定位异常的时段。根据请求标识对照日志和 Trace，核对耗时与失败阶段。</p><h3>核对后台处理</h3><p>进入具体空间查看来源消费与任务记录。服务实例就绪无法说明某次任务已经运行。</p>',
      '<h2>读取范围</h2><p>此处只提供排查说明。实际遥测请在部署配置的观测系统中查看。</p>',
      'runtime',
      '返回运行时',
    )
  if (page === 'diagnostics') {
    const chosen = book().filter || '所有结果'
    return (
      heading('上下文诊断', label(scope)) +
      select('准备结果', 'diagnosis', ['所有结果', '已准备', '空结果', '失败', '已取消'], chosen) +
      panel(
        '召回记录',
        ['已准备', '空结果']
          .map((s, i) =>
            chosen === '所有结果' || s === chosen
              ? row(
                  i ? '如何恢复已清空的测试数据？' : '如何确认重试不会重复写入？',
                  s + ' · ' + (i ? '0 条选中 · 26 ms' : '2 条选中 · 84 ms'),
                  btn('查看详情', 'traceDetail:' + i),
                )
              : '',
          )
          .join('') || hint('本次筛选未找到匹配记录。'),
      )
    )
  }
  if (page === 'traceView') {
    const empty = book().trace
    const stages = empty
      ? [
          ['检索', '无匹配内容'],
          ['重排', '未执行'],
          ['预算组装', '没有选中内容'],
          ['最终上下文', '空结果'],
        ]
      : [
          ['检索', '3 条候选 · 46 ms', '业务单号、重试与队列水位各命中一条记忆。'],
          ['重排', '输入 3 条 · 输出 2 条', '优先保留幂等键及业务单号相关的两条记忆。'],
          ['预算组装', '选中 2 条 · 排除 1 条', '同一笔订单重试时沿用首次幂等键。核对业务单号。'],
          ['最终上下文', '已准备', '同一笔订单重试时沿用首次幂等键。核对业务单号。'],
        ]
    return readingPage(
      empty ? '如何恢复已清空的测试数据？' : '如何确认重试不会重复写入？',
      '查询 · ' + (empty ? '26 ms' : '84 ms'),
      stages
        .map(([k, v, t]) =>
          t
            ? '<details class="versions"><summary>' +
              k +
              '<span>' +
              v +
              '</span>' +
              svg('chevron-down', 16) +
              '</summary><p>' +
              t +
              '</p></details>'
            : row(k, v),
        )
        .join(''),
      explain('阶段耗时与结果', '阶段耗时可能重叠。最终上下文只说明准备结果，无法证明模型使用了这些内容。'),
      'diagnostics',
      '返回召回记录',
    )
  }
  if (page === 'prompts')
    return (
      heading('提示词', label(scope)) +
      panel(
        '按用途查看',
        ['生成画像', '提炼经验', '推导技能']
          .map(
            (v, i) =>
              '<details class="versions"><summary>' +
              v +
              '<span>部署默认</span>' +
              svg('chevron-down', 16) +
              '</summary><p>' +
              ['从所选材料归纳可复核的工作偏好。', '说明情境、行动和结果。', '按用途组织步骤和校验要求。'][
                i
              ] +
              '</p></details>',
          )
          .join(''),
      ) +
      hint('此处展示当前生效的示例指令。')
    )
}
