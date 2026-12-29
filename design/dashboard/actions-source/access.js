const roleNames = ['读者', '贡献者', '审核者', '管理员']
function abilities(roles) {
  const read = roles.some((r) => r === 0 || r === 1 || r === 2)
  const write = roles.includes(1),
    review = roles.includes(2),
    manage = roles.includes(3)
  return { read, write, review, manage, subscribe: manage && sharing }
}
function permissionsFor(roles) {
  const a = abilities(roles)
  return (
    [
      a.read && '阅读',
      a.write && '写入',
      a.review && '审核',
      a.manage && '分配角色',
      a.subscribe && '管理订阅',
    ]
      .filter(Boolean)
      .join('、') || '—'
  )
}
function groupKey(i) {
  return { 1: 'p0', 2: 'p1', 3: 't0' }[i] || data.groups?.[i]
}
function scopeFor(key) {
  return (
    { p0: 1, p1: 2, t0: 3 }[key] || Number(Object.keys(data.groups || {}).find((i) => data.groups[i] === key))
  )
}
function bindGroup(key, title) {
  if (scopeFor(key)) return
  const index = scopes.push(esc(title)) - 1
  data.groups[index] = key
}
function groupCodeAt(i) {
  const key = groupKey(i)
  return groupCode(key[0] === 't', Number(key.slice(1)))
}
const teamSpace = (i) => groupKey(i)?.startsWith('t') === true
const projectSpace = (i) => groupKey(i)?.startsWith('p') === true
const scopeAction = (i) => (teamSpace(i) ? 'teamAccess:' : 'projectAccess:') + groupKey(i).slice(1)
const groupScopes = () => [1, 2, 3, ...Object.keys(data.groups || {}).map(Number)]
function rolesAt(i, actor = 0) {
  const key = groupKey(i)
  const who = person(actor)
  if (!member() || !active || !who?.active || !key) return []
  if (teamSpace(i) && who.team !== Number(key.slice(1))) return []
  return data.roles[key]?.[actor] || []
}
function capabilities(i = scope) {
  if (groupKey(i)) return abilities(rolesAt(i))
  if (i == null || Number.isNaN(i) || i < 0 || !work()) return abilities([])
  if (!member()) return abilities([1, 2])
  if (i === 0) return abilities(active ? [1, 2, 3] : [])
  return abilities([1, ...(sources.includes(i) ? [3] : [])])
}
const canRead = () => capabilities().read
const canWrite = () => capabilities().write
const canReview = () => capabilities().review
const managedTargets = () => groupScopes().filter((i) => capabilities(i).manage)
const direct = () => managedTargets().length > 0
const currentAccess = () => {
  const a = capabilities()
  if (groupKey(scope)) return permissionsFor(rolesAt(scope))
  return [a.read && '阅读', a.write && '写入', a.review && '审核', a.manage && '管理']
    .filter(Boolean)
    .join(' · ')
}
const canManageMembers = (i) => org && !!groupKey(i) && (admin() || capabilities(i).manage)
function spaceActions(i) {
  return [
    canManageMembers(i)
      ? btn(svg('users', 17) + '成员与权限', scopeAction(i))
      : org && teamSpace(i)
        ? btn(svg('users', 17) + '团队成员', 'myTeam')
        : '',
    groupKey(i) && capabilities(i).subscribe ? btn(svg('adjustments', 17) + '管理订阅', 'goInbox:' + i) : '',
  ].filter(Boolean)
}
function spaceInfo() {
  return popup(
    scopes[scope],
    row('我的权限', currentAccess()) +
      row('空间 ID', scopeId(scope), small('复制', 'copyScope')) +
      actions(btn('接入工具', 'connect'), ...spaceActions(scope)),
  )
}
function actorName() {
  return data.people?.[0]?.name || '林青'
}
function actorEmail() {
  return data.people?.[0]?.email || 'lin@example.test'
}

let lens = null
function reviewControls() {
  const host = window.parent.document
  const picker = host.querySelector('#actor')
  if (!picker) return
  const row = host.querySelector('#actor-preview')
  const key = lens?.key || data.group
  row.hidden = !lens && !(org && admin() && page === 'grants' && scopeFor(key))
  if (row.hidden) return
  const state = lens?.data || data
  const team = key.startsWith('t')
  const candidates = state.people.filter(
    (p) =>
      p.active &&
      p.i !== 0 &&
      (team
        ? p.team === Number(key.slice(1))
        : state.roles[key]?.[p.i]?.length || state.removedFrom === key + ':' + p.i),
  )
  picker.replaceChildren(new Option('返回管理视角', ''))
  if (!lens) picker.options[0].text = candidates.length ? '选择成员' : '暂无其他成员'
  for (const p of candidates) {
    const names = (state.roles[key]?.[p.i] || []).map((i) => roleNames[i]).join('、')
    picker.add(new Option(p.name + ' · ' + (names || (team ? '未分配' : '已移出项目')), String(p.i)))
  }
  picker.value = lens ? String(lens.actor) : ''
  picker.disabled = !!dialog || !candidates.length
  host.querySelector('#leave-preview').disabled = !!$('#secret')
  host.querySelector('#leave-preview').hidden = !lens
  row.classList.toggle('previewing', !!lens)
}
function switchActor(next) {
  if ((dialog && next) || $('#secret')) return
  if (!lens && (!next || !admin() || page !== 'grants')) return
  if (!lens) {
    trail.remember()
    lens = {
      data,
      scope,
      selected,
      scene,
      role,
      active,
      mode,
      key: data.group,
      feedback: $('.flow-result')?.outerHTML || '',
      anchor: trail.current,
      visits: new Map(trail.visits),
      top: scrollY,
      dark,
      origin,
      scopeNames: [...scopes],
    }
  }
  const state = lens
  const actor = Number(next)
  close()
  trail.reset()
  scopes.splice(0, scopes.length, ...state.scopeNames)
  active = state.active
  role = state.role
  scene = state.scene
  mode = state.mode
  origin = state.origin
  dark = state.dark
  document.documentElement.dataset.bsTheme = dark ? 'dark' : 'light'
  if (!actor) {
    lens = null
    data = state.data
    selected = state.selected
    scope = state.scope
    const anchor = state.anchor
    page = 'grants'
    trail.visits = state.visits
    trail.restoring = anchor
    window.parent.history.replaceState({ visit: anchor.id }, '')
    go('grants', state.feedback, 'action')
    window.scrollTo(0, state.top)
    return
  }
  state.actor = actor
  const base = state.data
  data = {
    ...base,
    books: {},
    decisions: {},
    decision: 'pending',
    justDecided: false,
    people: structuredClone(base.people),
    roles: structuredClone(base.roles),
    extraTargets: [...base.extraTargets],
    inboxes: structuredClone(base.inboxes),
    groups: { ...base.groups },
    pins: [],
    recent: [],
    alternates: [],
    shared: [0],
    inactive: [],
    newProjects: [...base.newProjects],
    newTeams: [...base.newTeams],
    hasVisited: false,
    token: false,
    issued: null,
    teamFilter: null,
    projectFilter: null,
    shareName: base.shareName,
    shareOrigin: null,
    changed: null,
    focusNote: 0,
    queryNote: '',
    filter: '',
    offset: 0,
    q: '',
    locate: null,
    other: false,
  }
  const swap = (list) => {
    const old = list[0],
      chosen = list[actor]
    if (old) list[actor] = old
    else delete list[actor]
    if (chosen) list[0] = chosen
    else delete list[0]
  }
  swap(data.people)
  data.people.forEach((p, i) => (p.i = i))
  Object.values(data.roles).forEach(swap)
  data.admin = person(0).admin
  selected = scopeFor(state.key)
  scope = selected
  page = null
  const rights = capabilities()
  if (rights.read) return go('home')
  scope = -1
  if (rights.manage) return go('admin')
  go('denied')
}
window.switchActor = switchActor
window.addEventListener('load', () => {
  new MutationObserver(() => reviewControls()).observe($('#overlay'), { childList: true })
})

function otherInbox(head) {
  const i = selected
  const box = (data.inboxes[i] ??= {})
  const granted = sentTo().includes(i)
  const live = granted && ['manual', 'automatic'].includes(box.state)
  const text = live
    ? box.state === 'manual'
      ? '已订阅 · 手动'
      : '已订阅 · 自动'
    : box.state === 'stopped'
      ? '手动停订'
      : '待订阅'
  const title = `<div class="target-title">${marker(teamSpace(i) ? 'users-group' : 'folder')}<div><small>接收${kind(i)}</small><h2>${scopes[i]}</h2></div>${capabilities(i).read ? '' : onlyManage()}${small('更换项目或团队', 'targets')}</div>`
  const incoming = granted
    ? row(
        esc(data.shareName || '通用压测经验'),
        '成员 7f32 · 经验更新 · ' + text,
        btn(
          live ? '停订' : box.state === 'stopped' ? '恢复订阅' : '订阅到' + scopes[i],
          'otherSubscription:open',
        ),
      ) + sessionSource()
    : hint('暂未收到授权。可以按成员预订阅。')
  const rule = box.provider
    ? row(
        '成员 · ' + esc(box.provider),
        '只接收授权给「' + scopes[i] + '」的经验。',
        small('停用规则', 'otherRule:stop'),
      )
    : explain('规则何时生效？', '仅在成员授权给此空间后生效。手动停订优先。')
  return (
    head +
    title +
    panel('收到的授权', incoming) +
    panel('按成员自动订阅', rule, box.provider ? '' : small('按成员 ID 添加', 'otherRule:open'))
  )
}
function changeOtherSubscription(action) {
  const i = selected,
    box = data.inboxes[i]
  if (!box || !managedTargets().includes(i) || !sentTo().includes(i))
    return go('in', '授权已变化，请重新选择。', 'warning')
  const live = ['manual', 'automatic'].includes(box.state)
  if (action === 'open')
    return confirmAction(
      live ? '停止「' + scopes[i] + '」的订阅？' : '订阅到「' + scopes[i] + '」？',
      live ? retaining : subscribeTerms,
      'otherSubscription:save',
      live ? '停订' : '确认订阅',
      live,
    )
  box.state = live ? 'stopped' : 'manual'
  return go('in', live ? '已手动停订。' : '已订阅。')
}
function changeOtherRule(action) {
  const i = selected,
    box = data.inboxes[i]
  if (!box || !managedTargets().includes(i)) return go('in', '权限已变化，请重新选择。', 'warning')
  if (action === 'open')
    return popup(
      '自动订阅到' + scopes[i],
      input('提供者的成员 ID', 'provider', '7f32') + hint('仅接收授权给此空间的经验。手动停订优先。'),
      '开启规则',
      'otherRule:save',
    )
  if (action === 'stop') {
    box.provider = ''
    if (box.state === 'automatic') box.state = null
    return go('in', '规则已停用。')
  }
  if (!$('#provider').value.trim()) return fail('请填写成员 ID。')
  box.provider = $('#provider').value.trim()
  if (!box.state && box.provider === '7f32' && sentTo().includes(i)) box.state = 'automatic'
  return go('in', '已开启自动订阅。')
}
function newSpacePage() {
  if (page === 'home')
    return (
      heading(scopes[scope], kind(scope) + ' · ' + currentAccess(), actions(...spaceActions(scope))) +
      panel(
        '还没有保存内容',
        canWrite()
          ? hint('可以接入工具，向这个空间写入第一条记录。')
          : hint('成员保存内容后，就能在这里查看。'),
        canWrite() ? btn('接入工具', 'connect') : '',
      )
    )
  return (
    heading(routes[page]?.[0] || scopes[scope], scopes[scope]) +
    panel('暂无记录', hint('这个空间还没有内容。'))
  )
}
