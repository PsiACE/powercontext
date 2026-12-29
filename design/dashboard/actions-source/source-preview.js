const sourceScene = () =>
  ['commonInput', 'inputDetail', 'inputError', 'inputFeed', 'inputReceipt'].includes(scene)
const canSendInput = () => sourceScene() && scope === 0 && canRead() && capabilities().manage
const inputTargets = () => [4, 6].filter((i) => capabilities(i).write)
function sourceTransfer(key) {
  if (!canSendInput() || !['order', 'trace', 'feed'].includes(key)) return
  const feed = key === 'feed',
    destinations = inputTargets()
  const message = feed
    ? '从配置生效后开始，只分发明确标记为可分发且符合条件的新文本。历史资料需逐条共享。'
    : '只交付这一条文本的引用，不建立订阅。'
  const choices = destinations
    .map((i) =>
      check(esc(sourceName(i)), 'to-' + i, scene === 'inputError' && !data.sent?.[key]?.includes(i)),
    )
    .join('')
  const rule = feed
    ? select('分发范围', 'input-rule', ['全部符合条件的文本', '仅与指定主体相关']) +
      '<div id="subject-row" hidden>' +
      input('主体 ID', 'subject-id', '') +
      hint('按发布方标注的相关主体匹配整条资料。') +
      '</div>'
    : ''
  const terms = signoff(
    'input-agree',
    '允许接收空间的所有读者查看完整原文和元数据',
    '已交付的引用可在接收空间独立加工。撤销交付权限不会收回引用。',
  )
  popup(
    feed ? '分发后续资料' : '共享单条资料',
    row(feed ? '个人空间' : evidenceNames[key], message) +
      '<div class="form-label">接收空间</div>' +
      choices +
      rule +
      terms,
    feed ? '建立订阅' : '共享这条资料',
    'sendInput:' + key,
  )
  const sync = () => {
    const related = feed && $('#input-rule').selectedIndex === 1
    if (feed) $('#subject-row').hidden = !related
    $('#confirm').disabled =
      !destinations.some((i) => $('#to-' + i).checked) ||
      !$('#input-agree').checked ||
      (related && !$('#subject-id').value.trim())
  }
  $('.modal-body').oninput = (e) => {
    if (e.target.id !== 'input-agree') $('#input-agree').checked = false
    sync()
  }
  sync()
}
function sendInput(key) {
  if (!canSendInput() || !$('#input-agree')?.checked) return
  const ids = inputTargets().filter((i) => $('#to-' + i)?.checked)
  if (!ids.length) return fail('接收权限已变化，请重新选择。')
  const feed = key === 'feed'
  data.sent ??= {}
  const done = (data.sent[key] ??= [])
  const results = ids.map((i) => {
    const conflict = scene === 'inputError' && i === 6
    const exists = done.includes(i)
    if (!conflict && !exists) done.push(i)
    return row(
      esc(sourceName(i)),
      conflict
        ? '交付时权限已变化。请先核对权限。'
        : feed
          ? '已建立订阅，等待符合条件的新资料。'
          : exists
            ? '引用已存在，未重复写入。'
            : '已交付引用。',
      badge(
        conflict ? '未交付' : feed ? '已订阅' : exists ? '已有引用' : '已交付',
        conflict ? 'orange' : 'green',
      ),
    )
  })
  popup(feed ? '订阅结果' : '逐项交付结果', results.join(''))
  pinActions(btn('返回来源记录', 'close'))
}
function referenceList() {
  const stopped = data.inputStopped
  return (
    heading('来源记录', sourceName(scope)) +
    panel('已保存资料', row('订单回放记录', '引用 · 个人空间 · ref_71', btn('查看原文', 'readReference'))) +
    panel(
      '资料订阅',
      row(
        '个人空间',
        stopped ? '已停止接收新资料 · 已检查至 42，截止于 46' : '仅接收明确标记的后续文本 · 已检查至 42',
        stopped ? badge('正在处理截止前的资料', 'orange') : btn('停止订阅', 'stopInput'),
      ) + explain('分发进度与处理进度', '已检查的位置包含跳过的消息。当前空间的模型加工进度单独计算。'),
    ) +
    panel('自动处理', row('空间处理进度', '在本空间使用已收到的资料。', btn('查看进度', 'inspectProcessing')))
  )
}
function inspectReference() {
  popup(
    '资料原文',
    factList([
      ['本地引用', 'ref_71'],
      ['原文', '个人空间 · src_orders'],
    ]) +
      '<article class="peek"><p>' +
      esc(evidenceBody('order')) +
      '</p></article>' +
      explain(
        '引用何时失效？',
        '停订后仍可使用已交付的引用。原文管理员永久清除原文后，所有引用都将失效，已保存的制品保留。',
      ),
  )
  pinActions(btn('返回来源记录', 'close'))
}
function searchMode() {
  const input = $('#query-notes')
  if (!input) return
  const state = (data.noteSearch ??= { mode: '自动', term: data.queryNote || '' })
  input.placeholder = '查找记忆'
  input.setAttribute('aria-label', '查找记忆')
  input
    .closest('label')
    .insertAdjacentHTML(
      'afterend',
      `<div class="search-controls">${select('搜索模式', 'note-mode', ['自动', '全文检索', '语义检索', '混合检索'], state.mode)}${btn('搜索', 'findNotes')}</div><div id="note-response" aria-live="polite"></div>`,
    )
  const mode = $('#note-mode'),
    response = $('#note-response')
  function perform() {
    data.queryNote = input.value
    state.mode = mode.value
    state.term = data.queryNote.trim()
    const failed = scene === 'unsupportedMode' && state.term && mode.selectedIndex > 1
    const hits = [...document.querySelectorAll('.note-items button')].filter((x, i) => {
      const eligible =
        ux().life === '有效' ? i < 5 : i === ['已遗忘', '已合并', '已退役'].indexOf(ux().life) + 5
      const offset = ux().notesOffset || 0
      const match =
        eligible &&
        (state.term
          ? !failed && library[i].join(' ').toLowerCase().includes(state.term.toLowerCase())
          : ux().life !== '有效' || (i >= offset && i < offset + 3))
      x.querySelector('.ux-hit')?.remove()
      if (match && state.term)
        x.insertAdjacentHTML(
          'beforeend',
          '<small class="ux-hit">' +
            (mode.selectedIndex > 1 ? '语义' : '全文') +
            '命中 · ' +
            (0.94 - i * 0.07).toFixed(2) +
            '</small>',
        )
      x.hidden = !match
      return match
    })
    response.innerHTML = failed
      ? alertBox('当前服务不支持这种搜索模式。可以改用自动或全文检索。', 'info') +
        actions(btn('改用全文检索', 'useFts'), btn('改用自动', 'useAuto'))
      : !state.term
        ? ''
        : hint(
            '请求 ' +
              state.mode +
              ' · 实际 ' +
              (mode.selectedIndex === 0 ? '全文检索' : state.mode) +
              ' · ' +
              hits.length +
              ' 条',
          )
    $('#note-pages').innerHTML = state.term
      ? failed
        ? ''
        : hint('最多显示 50 条结果。')
      : ux().life === '有效'
        ? ux().notesOffset
          ? uxBtn('上一页', 'notePage:0')
          : uxBtn('下一页', 'notePage:3')
        : ''
    $('#no-hits').hidden = failed || hits.length > 0
    $('#no-hits').textContent = '没有匹配的记忆'
    const doc = $('.reader .document-body')
    if (doc)
      doc.hidden = !!state.term && (failed || !hits.some((x) => x.getAttribute('aria-pressed') === 'true'))
  }
  input.oninput = () => {
    data.queryNote = input.value
    if (!input.value) perform()
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      perform()
    }
  }
  mode.onchange = perform
  data.performSearch = perform
  perform()
}
