const helpMark = () =>
  '<svg aria-hidden="true" class="pc-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.1 2.2Q12 12 12 13.7M12 17h.01"/></svg>'
const explain = (title, body) =>
  `<details class="explain"><summary>${helpMark()}<span>${title}</span>${svg('chevron-down', 14)}</summary><div>${body}</div></details>`
const factList = (items) =>
  '<dl class="key-facts">' +
  items.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') +
  '</dl>'
const signoff = (id, label, impact) =>
  `<label class="permit"><input type="checkbox" id="${id}" class="form-check-input"><span>${label}<small>${impact}</small></span></label>`
const helpScope = () => explain('可选范围', '仅限本组织中你所在的团队和参与的项目，还需要能阅读对应空间。')
const onlyManage = () => badge('仅管理', 'secondary')
const scopeStatus = () =>
  !data.shared.length || data.shared.every((i) => data.inactive?.includes(i))
    ? 'paused'
    : data.shared.some((i) => data.inactive?.includes(i))
      ? 'partial'
      : 'available'
const paused = () => scopeStatus() === 'paused'
function noticeFor(message, color) {
  if (!message) return ''
  if (color === 'action') return message
  if (color !== 'success') return alertBox(message, color)
  return `<div class="ack" role="status" aria-live="polite">${svg('circle-check', 18)}<span>${message}</span><button type="button" aria-label="关闭提示" class="btn-close" data-do="dismiss"></button></div>`
}
function wireFocus() {
  const ack = $('.ack')
  if (ack) {
    let handle
    const stop = () => clearTimeout(handle)
    const start = () => {
      stop()
      handle = setTimeout(() => {
        if (!ack.matches(':focus-within,:hover')) ack.remove()
      }, 4700)
    }
    ack.onmouseenter = ack.onfocusin = stop
    ack.onmouseleave = ack.onfocusout = start
    start()
  }
  const count = $('#selected-count')
  if (count) {
    const update = () => {
      count.textContent =
        '已选 ' +
        document.querySelectorAll('#batch-choices input:checked').length +
        ' / ' +
        (page === 'generate' ? 32 : 20)
    }
    $('#batch-choices').closest('section').addEventListener('change', update)
    update()
  }
}
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape') return
    const details = e.target.closest?.('details.explain[open]')
    if (details) {
      e.preventDefault()
      e.stopImmediatePropagation()
      details.open = false
      details.querySelector('summary').focus()
    }
  },
  true,
)
function sessionSource() {
  const stopped = paused()
  return scopeStatus() === 'available'
    ? ''
    : `<div class="source-state" role="status">${svg('clock', 17)}<span>${stopped ? '共享已暂停' : '部分空间暂停共享'}</span>${explain('影响范围', stopped ? '暂时不会有新交付。订阅选择和已有副本保留。' : '其他空间继续同步。已交付的副本保留。')}</div>`
}
function renewalForm() {
  const targets = sentTo(),
    inactive = data.inactive || []
  if (!inactive.length) return go('out')
  popup(
    '恢复空间共享',
    factList([
      ['恢复共享的空间', namesLong(inactive)],
      ['影响的接收方', targets.length ? names(targets) : '暂无接收方'],
    ]) +
      (targets.length
        ? signoff('renew', '确认向上述全部接收方恢复共享', '从现在起同步变更，不补拉暂停期间的版本。')
        : '') +
      explain(
        '哪些经验会同步？',
        '包含所选空间中所有作者符合条件的经验。每次拉取只取变更经验的最新有效版本。其他空间的同步进度和手动停订选择保持不变。',
      ),
    '恢复共享',
    'renewNow',
  )
}
function sourcePanel() {
  const inactive = data.shared.filter((i) => data.inactive?.includes(i))
  return (
    contentFact() +
    `<div class="source-detail"><span>包含的空间</span><div>${!data.shared.length ? '暂无空间 · 已暂停' : data.shared.map((i) => `<div class="source-row"><span>${esc(sourceName(i))}</span>${inactive.includes(i) ? badge('已暂停', 'orange') + btn('重新授权', 'resumeSource', 'btn-sm') : ''}</div>`).join('')}</div></div>`
  )
}
function roleChange(next, r, add, remove) {
  const delta = [
    add.length ? '添加「' + add.map((i) => roleNames[i]).join('」「') + '」' : '',
    remove.length ? '移除「' + remove.map((i) => roleNames[i]).join('」「') + '」' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const impact =
    !next.length && r.length
      ? groupTeam()
        ? '移除所有角色后，仍是团队成员。'
        : '移除最后一个角色后，成员将退出项目。'
      : next.length === 1 && next[0] === 3
        ? '仅选「管理员」无法阅读内容。可同时勾选「读者」。'
        : ''
  if (!delta && !impact) return ''
  const summary =
    next.length && delta
      ? '<div class="after-save"><b>保存后</b><span>' + permissionsFor(next) + '</span></div>'
      : ''
  return (
    '<div class="role-effect" role="status">' +
    (r.length && delta ? '<div>' + delta + '</div>' : '') +
    summary +
    (impact ? '<strong>' + impact + '</strong>' : '') +
    '</div>'
  )
}
function sharingCard() {
  const dest = sentTo(),
    title = esc(data.shareName || '通用压测经验')

  const state = (i) => status(grantState(i))
  const rows = dest
    .map(
      (i) =>
        `<div class="list-group-item recipient-row">${marker(teamSpace(i) ? 'users-group' : 'folder')}<div class="flex-fill"><b>${scopes[i]}</b><small>${kind(i)} · ${groupCodeAt(i)}</small></div>${state(i)}${btn('撤销授权', 'revoke:' + i, 'btn-sm btn-ghost-secondary')}</div>`,
    )
    .join('')
  const older = data.alternates
    .map((old, i) =>
      panel(
        esc(old.shareName || '通用压测经验'),
        row('经验更新 · ' + namesLong(old.shared), '', small('切换到此共享', 'swapShare:' + i)),
      ),
    )
    .join('')
  return (
    `<section class="card share-summary"><div class="card-body"><div class="action-row"><h2 class="card-title me-auto m-0">${title}</h2>${small('编辑范围', 'editShare')}</div>${sourcePanel()}</div>
 <div class="dest-head"><strong>团队与项目${dest.length ? '（' + dest.length + '）' : ''}</strong>${grantOptions().length ? (dest.length ? small(svg('plus', 15) + '添加团队或项目', 'grant') : primary('选择团队或项目', 'grant')) : ''}</div>
 <div class="list-group list-group-flush">${rows || (grantOptions().length ? '<div class="no-dest">已保存共享，请选择要授权的团队或项目。</div>' : '<div class="no-dest">暂无可授权的团队或项目。共享已保存。' + helpScope() + link('我的组织', 'membership') + '</div>')}</div>
 <div class="card-footer">${actions(explain('同步与留存', '订阅生效后仅拉取变更经验的最新有效版本，不补历史。接收方可保留副本并用 Dream 提炼技能。撤销授权只停止后续拉取。'), explain('按成员自动订阅', '团队或项目管理员可用你的成员 ID 设置自动订阅。只有你授权给该团队或项目的经验才会同步。' + row('成员 ID', '7f32', small('复制', 'copyId'))))}</div></section>` +
    older
  )
}
function receiveCard() {
  const live = ['manual', 'automatic'].includes(data.sub),
    stopped = data.sub === 'stopped',
    id = esc(data.shareName || '通用压测经验')
  const title = `<div class="target-title">${marker('folder')}<div><small>接收项目</small><h2>订单服务</h2></div>${!capabilities(1).read ? onlyManage() : ''}${small('更换项目或团队', 'targets')}</div>`
  const control = live
    ? btn('停订', 'unsubscribe', 'btn-sm')
    : primary(stopped ? '恢复订阅' : '订阅到订单服务', 'subscribe')
  const grant = data.granted
    ? `<div class="grant-line"><div><div class="action-row"><h3>${id}</h3>${status()}</div><p class="meta">成员 7f32 · 经验更新</p></div>${control}</div>${sessionSource()}`
    : alertBox('授权已撤销，停止后续拉取。已有副本保留。', 'info')
  const receipt = !capabilities(1).read
    ? ''
    : data.copy
      ? `<div class="copy-line">${leaf('circle-check', experience, '项目副本 · 修订 2 · 查看交付回执', 'receipt', 'teal')}${actions(link('查看项目经验', 'scopeMethods'), capabilities(1).write ? btn('选择经验发起 Dream', 'scopeDream', 'btn-sm') : '')}</div>`
      : live || stopped
        ? `<div class="copy-line">${row('交付记录', '尚无交付回执', btn('查看项目经验', 'scopeMethods', 'btn-sm'))}</div>`
        : ''
  const rule = `<aside class="rule-box"><h3>${svg('adjustments', 18)}按成员自动订阅</h3>${data.rule ? row('成员 · ' + esc(data.provider || '7f32'), '已开启', small('停用规则', 'disableRule')) : btn(svg('plus', 16) + '按成员 ID 添加', 'auto', 'btn-sm')}${explain('规则何时生效？', '仅对该成员明确授权给订单服务的经验生效。手动停订优先，重新授权也不会覆盖停订选择。')}</aside>`
  return (
    title +
    `<div class="subscription-grid"><section class="source-block">${grant + receipt}</section>${rule}</div>`
  )
}

function toggleInventory() {
  const node = $('#inventory-notes'),
    trigger = $('[data-do=inventoryInfo]')
  if (!node) return
  node.hidden = !node.hidden
  trigger.setAttribute('aria-expanded', String(!node.hidden))
  if (node.hidden) trigger.focus({ preventScroll: true })
}
document.addEventListener('change', (e) => {
  if (['agree', 'renew', 'expand'].includes(e.target.id) && e.target.checked)
    $('#overlay #err')?.replaceChildren()
})
