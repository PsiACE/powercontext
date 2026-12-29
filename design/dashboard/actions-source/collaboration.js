const indexOfScope = (id) => scopes.findIndex((n, i) => scopeId(i) === id)
const parents = {
  4: 10,
  5: 4,
  6: 4,
  8: 10,
  9: 7,
  11: 8,
  12: 6,
  13: 12,
  14: 9,
  15: 14,
  16: 10,
  17: 10,
  18: 7,
  19: 7,
}
const pathFor = (i) =>
  parents[i] != null && available().includes(parents[i]) ? [...pathFor(parents[i]), i] : [i]
const full = (i) =>
  pathFor(i)
    .map((x) => scopes[x])
    .join(' / ')
const offlineStars = {
  getItem: () => JSON.stringify({ pins: data.pins.map(scopeId), recent: (data.recent || []).map(scopeId) }),
  setItem: (k, v) => {
    let next = JSON.parse(v)
    data.pins = next.pins.map(indexOfScope)
    data.recent = next.recent.map(indexOfScope)
  },
}
async function scopeResponse(url) {
  const q = new URL(url, 'https://example.invalid').searchParams
  const ids = available(),
    local = ids.filter((i) => i >= 4 && !groupKey(i))
  const children = (i) => local.filter((n) => parents[n] === i || (i === -1 && !ids.includes(parents[n])))
  const item = (i) => ({
    scope_id: scopeId(i),
    title: scopes[i],
    kind: i === 0 ? 'personal' : projectSpace(i) ? 'project' : teamSpace(i) ? 'team' : 'independent',
    display_title: full(i),
    path: pathFor(i).map((j) => scopes[j]),
    has_children: children(i).length > 0,
  })
  const cut = (list, offset = 0, count = 3) => ({
    items: list.slice(offset, offset + count).map(item),
    next_cursor: offset + count < list.length ? String(offset + count) : null,
  })
  const offset = Number(q.get('cursor')) || 0
  let result = {}
  if (q.has('shortcut'))
    result.items = q
      .getAll('shortcut')
      .map(indexOfScope)
      .filter((i) => ids.includes(i))
      .map(item)
  else if (q.has('locate')) {
    const i = indexOfScope(q.get('locate')),
      path = ids.includes(i) ? pathFor(i) : []
    result = {
      items: path.map(item),
      children: Object.fromEntries(path.map((x) => [scopeId(x), cut(children(x))])),
    }
  } else if (q.has('query'))
    result = cut(
      ids.filter((i) => full(i).toLowerCase().includes(q.get('query').toLowerCase())),
      offset,
      5,
    )
  else if (q.get('group') === 'independent') result = cut(children(indexOfScope(q.get('branch'))), offset)
  else
    result = {
      primary: ids.filter((i) => i === 0 || teamSpace(i)).map(item),
      roots: cut(children(-1)),
      ...cut(
        [...new Set([...q.getAll('recent').map(indexOfScope), ...ids.filter(projectSpace)])].filter(
          (i) => projectSpace(i) && ids.includes(i),
        ),
        offset,
      ),
    }
  return { ok: true, json: async () => ({ ...result, storage_key: 'sample' }) }
}
function setupScope() {
  const el = $('.scope-form .scope-picker')
  if (!el) return
  if (el.closest('.global-scope')) {
    $('#scope').value = ''
    $('[data-scope-trigger] strong').textContent = '切换空间'
    $('[data-scope-trigger] .scope-kind').hidden = true
    el.querySelector('.scope-star').remove()
    $('#scope-switcher .scope-id').remove()
  }
  window.mountScopeNavigation(el, 'sample', scopeWords)
  $('#scope').onchange = () => act('scope:' + indexOfScope($('#scope').value))
  const d = $('#scope-switcher')
  d.addEventListener('close', () => {
    if (!d.open && dialog === '切换空间') dialog = ''
  })
}
const focusMenu = () => $('.account-trigger').click()
const svg = (id, scale = 19) =>
  `<svg width="${scale}" height="${scale}" aria-hidden="true" class="pc-icon"><use href="#ic-${id}"/></svg>`
const avatar = (n, color = 'blue') =>
  `<span class="avatar avatar-sm rounded-circle bg-${color}-lt fw-semibold">${esc(n.slice(0, 1))}</span>`
const split = '<div class="dropdown-divider"></div>'
const menuItem = (i, n, a, style = '') =>
  `<button class="dropdown-item ${style}" data-do="${a}">${svg(i, 18)}${n}</button>`
function accountMenu() {
  const mine = member(),
    name = mine ? actorName() : role === 'local' ? '本地访问' : '部署运维'
  const picture = mine
    ? avatar(name)
    : '<span class="avatar avatar-sm bg-secondary-lt">' +
      svg(role === 'local' ? 'device-desktop' : 'terminal-2') +
      '</span>'
  const drop = mine
    ? menuItem('shield-lock', '账号安全', 'sessions') +
      menuItem('key', '个人访问令牌', 'pat') +
      split +
      menuItem('building', data.pending ? '组织邀请 ' + badge('1') : '我的组织', 'membership') +
      (admin() && org ? menuItem('users', '组织设置', 'org') : '')
    : role === 'deploy' && mode === 'solo'
      ? menuItem('users-group', '开始团队协作', 'bootstrap')
      : ''
  return `<div class="dropdown"><button class="account-trigger dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false" aria-label="${name} · ${mine ? '打开账号菜单' : '打开访问菜单'}">${picture}<span class="user-name">${name}</span>${data.pending ? badge('1') : ''}</button><div class="dropdown-menu dropdown-menu-end acct-menu shadow"><div class="px-3 py-2"><strong>${name}</strong><div class="small text-secondary mt-1">${mine ? actorEmail() : role === 'local' ? '本地免认证' : '共享部署身份'}</div></div>${split + drop + (!inSpace() ? menuItem('activity', '运行时', 'runtime') : '') + menuItem('adjustments-horizontal', '显示设置', 'preferences') + (role === 'local' ? '' : split + menuItem('logout', '退出登录', 'exit'))}</div></div>`
}
function workDirectory() {
  const ids = available(),
    rec = (data.recent || []).filter((i) => projectSpace(i) && ids.includes(i)),
    stars = data.pins.filter((i) => ids.includes(i)),
    others = ids.filter((i) => i === 0 || groupKey(i))
  const tile = (i) =>
    `<div class="directory-item"><button class="tile-go" data-do="scope:${i}"><span class="avatar bg-${i === 3 ? 'teal' : i < 4 ? 'blue' : 'azure'}-lt">${svg(['user', 'folder', 'folder', 'users-group'][i] || 'sitemap')}</span><span class="text-truncate"><b>${scopes[i]}</b><small class="text-secondary d-block text-truncate">${pathFor(i).length > 1 ? full(i) : kind(i) + '空间'}</small></span></button><button class="scope-star" data-do="star:${i}" aria-pressed="${stars.includes(i)}" aria-label="切换星标 · ${scopes[i]}"></button></div>`
  const group = (title, list) =>
    list.length
      ? '<h2 class="h3 mt-4">' +
        title +
        '</h2><section class="directory">' +
        list.map(tile).join('') +
        '</section>'
      : ''
  return (
    heading('工作区', '星河研发组', primary(svg('search') + '查找空间', 'switch')) +
    group('星标空间', stars) +
    group(
      '个人与团队',
      others.filter((i) => (i === 0 || teamSpace(i)) && !stars.includes(i)),
    ) +
    group(
      '最近访问的项目',
      rec.filter((i) => !stars.includes(i)),
    ) +
    group(
      '可读项目',
      others.filter(projectSpace).filter((i) => !stars.includes(i) && !rec.includes(i)),
    ) +
    '<div class="mt-4">' +
    actions(
      ids.some((i) => i >= 4 && !groupKey(i)) ? btn(svg('sitemap') + '浏览独立空间', 'treeBrowse') : '',
      direct() ? btn(svg('folder-cog') + '空间管理', 'admin') : '',
      admin() ? btn(svg('building') + '组织设置', 'org') : '',
    ) +
    '</div>'
  )
}

const colors = ['blue', 'teal', 'purple', 'orange', 'azure', 'pink', 'cyan', 'green']
const namesPool = ['林青', '周溪', '苏遥', '陈言', '方旻', '程乐', '许桐', '李航']
const idsPool = ['lin', 'zhou', 'su', 'chen', 'fang', 'cheng', 'xu', 'li']
const teams = () => ['平台团队', '基础架构', ...data.newTeams]
const projects = () => ['订单服务', '搜索引擎', ...data.newProjects]
function initPeople() {
  data.people = namesPool.map((name, i) => ({
    i,
    name,
    email: idsPool[i] + '@example.test',
    subject: 'usr_' + idsPool[i],
    team: [0, 0, 1, -1, 0, 1, -1, 1][i],
    admin: i === 0 ? admin() : i === 2,
    active: !data.fresh || i === 0,
  }))
  data.roles = {
    p0: { 1: [1], 2: [0, 3], 3: [2], 4: [3], 5: [0], 7: [1, 2] },
    p1: { 1: [0], 3: [1] },
    t0: { 0: [1], 1: [0, 3], 4: [2] },
    t1: { 2: [3], 5: [1] },
  }
  if (scene === 'teamAdmin') data.roles.t0[0] = [3]
  else if (data.direct) data.roles.p0[0] = data.only ? [3] : [1, 3]
  if (data.viewer && data.direct) data.roles.p0[0] = [0, 3]
  if (data.fresh) {
    data.roles = {}
    data.people[0].team = -1
  }
  data.group = 'p0'
  data.filter = ''
  data.q = ''
  data.offset = 0
}
const person = (i) => data.people[i]
const activePeople = () => data.people.filter((p) => p.active)
const groupTeam = () => data.group[0] === 't'
const groupIdx = () => Number(data.group.slice(1))
const groupTitle = () => esc((groupTeam() ? teams() : projects())[groupIdx()])
const groupRoles = () => data.roles[data.group] || (data.roles[data.group] = {})
const teamLabel = (p) =>
  p.team === -1
    ? '未分配'
    : esc(teams()[p.team]) +
      (teams().filter((n) => n === teams()[p.team]).length > 1 ? ' · ' + groupCode(true, p.team) : '')
const compact = () => !admin() && page === 'grants'
const memberName = (p) => (compact() && p.i !== 0 ? esc(p.subject) : p.name)
const personLine = (p) =>
  `<div class="d-flex gap-2 align-items-center text-start">${avatar(memberName(p), colors[p.i])}<div><b>${memberName(p)}${p.i === 0 ? ' <span class="text-secondary fw-normal">（你）</span>' : ''}</b><small class="d-block text-secondary">${compact() && p.i !== 0 ? '账号 ID' : p.email}</small></div></div>`
function resetList() {
  data.offset = 0
  data.q = ''
  data.filter = ''
}
const isRoster = () => page === 'org' || page === 'grants'
function actionList(p) {
  if (!p.i) return '<span class="text-secondary wide">—</span>'
  return `<div class="dropdown"><button class="btn btn-icon pc-action btn-ghost-secondary" data-bs-toggle="dropdown" aria-label="更多操作 · ${p.name}">${svg('dots')}</button><div class="dropdown-menu dropdown-menu-end shadow">${menuItem('users-group', '更换团队', 'move:' + p.i) + menuItem('user-cog', '修改组织角色', 'kind:' + p.i) + split + menuItem('user-minus', '移出组织', 'remove:' + p.i, 'text-danger')}</div></div>`
}
function roster() {
  const orgList = page === 'org',
    team = !orgList && groupTeam(),
    roles = groupRoles()
  if (!orgList && !scopeFor(data.group)) bindGroup(data.group, (team ? teams() : projects())[groupIdx()])
  const people = activePeople().filter(
    (p) => orgList || (team && !compact() ? p.team === groupIdx() : roles[p.i]?.length),
  )
  const options = orgList ? ['组织管理员', '协作者'] : roleNames
  const filter = `<select id="people-filter" aria-label="${'角色'}" class="form-select w-auto"><option value="">${orgList ? '所有角色' : '所有角色'}</option>${options.map((v, i) => '<option value="' + i + '" ' + (data.filter === String(i) ? 'selected' : '') + '>' + v + '</option>').join('')}</select>`
  const controls = `<div class="card-header gap-2 flex-wrap"><label class="input-icon flex-fill"><span class="input-icon-addon">${svg('search')}</span><input class="form-control" value="${esc(data.q)}" type="search" id="people-search" placeholder="${compact() ? '搜索账号 ID' : orgList ? '搜索姓名、邮箱、团队或 ID' : '搜索姓名、邮箱或 ID'}" aria-label="搜索成员"></label>${filter}</div>`
  const filtered = people.filter(
    (p) =>
      (
        memberName(p) +
        (compact() ? '' : p.email) +
        p.subject +
        (orgList ? ' ' + teamLabel(p) + (p.team >= 0 ? ' ' + groupCode(true, p.team) : '') : '')
      )
        .toLowerCase()
        .includes(data.q.toLowerCase().trim()) &&
      (data.filter === '' ||
        (orgList ? (p.admin ? 0 : 1) === Number(data.filter) : roles[p.i]?.includes(Number(data.filter)))),
  )
  const head = orgList ? ['成员', '角色', '所属团队', '操作'] : ['成员', '角色', '权限', '操作']
  const tableRow = (p) => {
    const r = roles[p.i] || []
    const values = orgList
      ? [
          personLine(p),
          p.admin ? badge('组织管理员', 'blue') : '协作者',
          btn(teamLabel(p) + svg('chevron-down', 14), 'move:' + p.i, 'btn-sm btn-ghost-secondary'),
          actionList(p),
        ]
      : [
          personLine(p),
          r.length
            ? '<div class="action-row">' +
              r.map((j) => badge(roleNames[j], ['secondary', 'blue', 'teal', 'purple'][j])).join('') +
              '</div>'
            : '未分配',
          permissionsFor(r),
          p.i === 0 ? '—' : small(r.length ? '编辑角色' : '分配角色', 'editRoles:' + p.i),
        ]
    return (
      '<tr class="' +
      (p.i === data.changed ? 'row-focus' : '') +
      '">' +
      values
        .map((v, i) => `<td data-label="${head[i]}" class="${i === 3 ? 'text-end' : ''}">${v}</td>`)
        .join('') +
      '</tr>'
    )
  }
  if (data.locate != null) {
    const pos = filtered.findIndex((x) => x.i === data.locate)
    if (pos >= 0) data.offset = Math.floor(pos / 5) * 5
    data.locate = null
  }
  const start = (data.offset = Math.min(data.offset, Math.max(0, Math.floor((filtered.length - 1) / 5) * 5))),
    chunk = filtered.slice(start, start + 5)
  return `<div class="card directory-table">${controls}<div id="rows"><table class="table table-vcenter card-table"><thead><tr>${head.map((v, i) => '<th class="' + (i === 3 ? 'text-end' : '') + '">' + v + '</th>').join('')}</tr></thead><tbody>${chunk.map(tableRow).join('')}</tbody></table>${!chunk.length ? '<div class="card-body text-secondary">' + (people.length ? '没有匹配的成员。' : '尚无成员。') + '</div>' : ''}<div class="card-footer d-flex align-items-center gap-2 flex-wrap"><span class="text-secondary me-auto">${chunk.length ? '第 ' + (start + 1) + ' – ' + (start + chunk.length) + ' 位' : '0 位成员'}</span>${smallPage('上一页', 'back', start === 0)}${smallPage('下一页', 'next', start + 5 >= filtered.length)}</div></div></div>`
}
const smallPage = (n, a, off) => btn(n, 'slice:' + a, 'pc-tool', off ? 'disabled' : '')
function updateRows() {
  const tmp = document.createElement('div')
  tmp.innerHTML = roster()
  $('#rows').replaceWith(tmp.querySelector('#rows'))
}
function directory() {
  if (page === 'browse') return workDirectory()
  if (page === 'admin') {
    const list = managedTargets()
    const entry = (i) =>
      row(
        scopes[i],
        (available().includes(i) ? '可阅读和管理' : '仅管理') + ' · ' + groupCodeAt(i),
        actions(
          btn(svg('users') + '成员与权限', i === 1 ? 'projectAccess' : scopeAction(i)),
          sharing ? primary('管理订阅', 'goInbox:' + i) : '',
        ),
      )
    return (
      heading('空间管理', '星河研发组') +
      (list.some(teamSpace) ? panel('团队', list.filter(teamSpace).map(entry).join('')) : '') +
      (list.some(projectSpace) ? panel('项目', list.filter(projectSpace).map(entry).join('')) : '') +
      (!list.length ? hint('暂无可管理的空间。') : '')
    )
  }
  if (page === 'grants') {
    let team = groupTeam(),
      where = team ? '团队' : '项目'
    return (
      heading(
        groupTitle(),
        where + ' · ' + groupCode(team, groupIdx()) + ' · 成员与权限',
        primary(
          svg('user-plus') + (team && compact() ? '分配角色' : '添加成员'),
          team && !compact() ? 'attach' : 'addRoles',
        ),
      ) +
      roster() +
      explain(
        team ? '加入团队后能做什么？' : '哪些人可以访问项目？',
        team
          ? compact()
            ? '只能为本团队成员分配角色。换队请联系组织管理员。'
            : '每人只能加入一个团队。加入后，管理员还需为新成员分配角色。'
          : '有项目角色的成员可以参与项目。移除最后一个角色后，成员将退出项目。',
      )
    )
  }
  const nav = tabs([
    [svg('users') + '成员', 'org'],
    [svg('mail') + '邀请', 'invites'],
    [svg('users-group') + '团队', 'teams'],
    [svg('folder') + '项目', 'projects'],
  ])
  let action =
    page === 'teams'
      ? primary(svg('plus') + '创建团队', 'newTeam')
      : page === 'projects'
        ? primary(svg('plus') + '创建项目', 'newProject')
        : primary(svg('user-plus') + '邀请成员', 'invite')
  let head = heading('组织设置', '星河研发组', action) + nav
  if (page === 'org') return head + roster()
  if (page === 'invites')
    return (
      head +
      panel(
        '待处理邀请',
        data.invite ? row(esc(data.invite), '等待对方接受', badge('待加入')) : hint('暂无待处理邀请。'),
      )
    )
  const team = page === 'teams',
    list = team ? teams() : projects()
  const entries = list.map((n, i) => {
    if (data.fresh && i < 2) return ''
    const k = (team ? 't' : 'p') + i
    const group = data.roles[k] || {}
    const people = activePeople().filter((p) => (team ? p.team === i : group[p.i]?.length))
    const management = team ? 'teamAccess:' + i : 'projectAccess:' + i
    return `<div class="list-group-item d-flex flex-wrap align-items-center gap-3 py-3"><span class="avatar bg-${team ? 'teal' : 'blue'}-lt">${svg(team ? 'users-group' : 'folder')}</span><div class="flex-fill">${link(esc(n), management)}<div class="small text-secondary mt-1">${groupCode(team, i)} · ${people.length ? '已有成员' : '暂无成员'}</div></div><div class="avatar-list avatar-list-stacked wide">${people
      .slice(0, 4)
      .map((p) => avatar(p.name, colors[p.i]))
      .join('')}</div>${btn('成员与权限' + svg('chevron-right', 16), management, 'btn-sm')}</div>`
  })
  return head + groupBrowser(team, entries)
}

function candidates(action) {
  if (compact() && scene === 'roleFinder') return limitedFinder()
  let who = activePeople().filter(
    (p) =>
      (p.i || action === 'attach') &&
      (action === 'attach' ? p.team !== groupIdx() : !groupRoles()[p.i]?.length),
  )
  const isTeam = action === 'attach'
  const choices = who.map((p) => [p.i, p.name + ' · ' + p.email + (isTeam ? ' · ' + teamLabel(p) : '')])
  const subject = compact()
    ? input('账号 ID', 'subject', '', 'text', 'placeholder="例如 usr_xu"') +
      explain('在哪里找账号 ID？', '请向组织管理员索取。这里只能按账号 ID 添加成员。')
    : `<label class="form-label" for="subject">选择组织成员</label><select id="subject" placeholder="输入姓名或邮箱"><option value="">输入姓名或邮箱</option>${choices.map(([id, l]) => '<option value="' + id + '">' + l + '</option>').join('')}</select>`
  popup(
    isTeam ? '添加团队成员' : groupTeam() ? '分配角色' : '添加项目成员',
    hint((groupTeam() ? '团队' : '项目') + ' · ' + groupTitle()) +
      '<div class="mt-3 mb-4">' +
      (choices.length || compact() ? subject : '当前没有其他可添加的成员。') +
      '</div>',
    choices.length || compact() ? (isTeam ? '核对团队变更' : '选择角色') : '',
    isTeam ? 'toTeam' : 'toRoles',
  )
  if (!compact() && choices.length)
    new TomSelect('#subject', { maxItems: 1, allowEmptyOption: false, placeholder: '输入姓名或邮箱' })
}
function editRoles(id) {
  const p = person(id),
    r = groupRoles()[id] || []
  data.focusPerson = id
  const choices = roleNames.map((_, i) => permissionsFor([i]))
  popup(
    (r.length ? '编辑角色' : '分配角色') + ' · ' + groupTitle(),
    (scene === 'roleFinder' ? row(p.name, p.subject) : personLine(p)) +
      '<div class="role-list">' +
      roleNames
        .map((l, i) =>
          check(
            '<b>' + l + '</b><span class="text-secondary">' + choices[i] + '</span>',
            'r' + i,
            r.includes(i),
          ),
        )
        .join('') +
      '</div><div id="delta" aria-live="polite"></div>',
    '保存角色',
    'setRoles:editRoles',
  )
  const sync = () => {
    const next = [0, 1, 2, 3].filter((i) => $('#r' + i).checked)
    const add = next.filter((i) => !r.includes(i)),
      remove = r.filter((i) => !next.includes(i))
    $('#confirm').disabled = !(add.length || remove.length)
    const clearing = !next.length && r.length
    $('#confirm').textContent = clearing ? (groupTeam() ? '移除角色' : '移出项目') : '保存角色'
    $('#confirm').classList.toggle('btn-danger', !!clearing)
    $('#confirm').classList.toggle('btn-primary', !clearing)
    $('#delta').innerHTML = roleChange(next, r, add, remove)
  }
  document.querySelectorAll('#overlay .form-check-input').forEach((x) => (x.onchange = sync))
  sync()
}
function moveDialog(id, target) {
  const p = person(id)
  data.focusPerson = id
  const options = teams()
    .map((name, i) => ({ name, i }))
    .filter((t) => !data.fresh || t.i >= 2)
  const choice = `<label for="team" class="form-label mt-4">新团队</label>${searchBox('find-team', '搜索名称或团队 ID')}<select class="form-select mt-2" size="4" id="team">${[...options, { name: '未分配', i: -1 }].map((t) => '<option value="' + t.i + '" ' + (target === t.i ? 'selected' : '') + '>' + esc(t.name) + (t.i >= 0 ? ' · ' + groupCode(true, t.i) : '') + '</option>').join('')}</select>`
  popup(
    '更换团队 · ' + p.name,
    personLine(p) + hint('当前团队 · ' + teamLabel(p)) + choice + '<div id="impact" class="mt-3"></div>',
    '确认更换',
    'saveTeam',
  )
  const sync = () => {
    if ($('#team').selectedIndex < 0) {
      $('#confirm').disabled = true
      return
    }
    const next = Number($('#team').value)
    $('#confirm').disabled = next === p.team
    $('#impact').innerHTML =
      next === p.team
        ? ''
        : (p.team >= 0 ? alertBox('离开「' + teamLabel(p) + '」后将失去该团队的角色。项目权限不变。') : '') +
          (next >= 0
            ? hint('加入「' + esc(teams()[next]) + ' · ' + groupCode(true, next) + '」后需重新分配角色。')
            : '')
  }
  $('#team').onchange = sync
  sync()
  chooseTeam()
}
function peopleActions(key, arg) {
  const id = Number(arg || 1),
    p = person(id)
  if (
    ['editRoles', 'setRoles', 'clearRoles', 'addRoles', 'toRoles'].includes(key) &&
    !canManageMembers(scopeFor(data.group))
  )
    return go('denied')
  if (
    ['setRoles', 'clearRoles'].includes(key) &&
    (!data.focusPerson ||
      !person(data.focusPerson)?.active ||
      (groupTeam() && person(data.focusPerson).team !== groupIdx()))
  )
    return go('grants', '成员信息已变化，请重新选择。', 'warning')
  switch (key) {
    case 'memberMenu':
      return focusMenu()
    case 'star':
      data.pins = data.pins.includes(id) ? data.pins.filter((i) => i !== id) : [id, ...data.pins]
      return go(page)
    case 'slice':
      data.offset += arg === 'next' ? 5 : -5
      return updateRows()
    case 'teamAccess':
    case 'projectAccess': {
      const group = (key === 'teamAccess' ? 't' : 'p') + (arg || '0')
      if (!admin() && !canManageMembers(scopeFor(group))) return go('denied')
      data.group = group
      if (admin() && !scopeFor(group)) bindGroup(group, (groupTeam() ? teams() : projects())[groupIdx()])
      return go('grants')
    }
    case 'attach':
    case 'addRoles':
      return candidates(key)
    case 'toTeam':
    case 'toRoles': {
      let raw = $('#subject').value.trim(),
        who = activePeople().find((x) => (compact() ? raw === x.subject : String(x.i) === raw))
      if (!who || (!who.i && key !== 'toTeam')) return fail('无法添加此成员，请核对账号。')
      if (key === 'toRoles' && groupTeam() && who.team !== groupIdx()) return fail('请选择本团队的成员。')
      if (key === 'toRoles' && groupRoles()[who.i]?.length) return fail('已有角色，请从成员列表编辑。')
      return key === 'toTeam' ? moveDialog(who.i, groupIdx()) : editRoles(who.i)
    }
    case 'editRoles':
      return editRoles(id)
    case 'setRoles': {
      const roles = [0, 1, 2, 3].filter((i) => $('#r' + i).checked)
      if (!roles.length) {
        const who = memberName(person(data.focusPerson))
        return confirmAction(
          groupTeam() ? '移除全部角色？' : '从项目移除成员？',
          groupTeam()
            ? who + ' 将留在「' + groupTitle() + '」，不再拥有团队角色。'
            : who + ' 将失去「' + groupTitle() + '」中的所有角色。',
          'clearRoles',
          groupTeam() ? '移除角色' : '移出项目',
          true,
        )
      }
      const name = memberName(person(data.focusPerson))
      if (scene === 'limited' && !data.partial && roles.includes(2) && roles.includes(3)) {
        data.partial = true
        groupRoles()[data.focusPerson] = roles.filter((i) => i !== 3)
        data.changed = data.focusPerson
        return go(
          'grants',
          resultLine(
            name + ' · 部分角色已更新',
            '「审核者」已生效。「管理员」未生效，请核对后重试。',
            btn('核对剩余变更', 'retryRoles:' + data.focusPerson, 'btn-sm'),
            'orange',
          ),
          'action',
        )
      }
      groupRoles()[data.focusPerson] = roles
      data.locate = data.changed = data.focusPerson
      return go(
        'grants',
        resultLine(
          '已更新 ' + name + ' 在「' + groupTitle() + '」的角色',
          permissionsFor(roles) +
            (data.filter !== '' && !roles.includes(+data.filter) ? ' · 不在当前筛选结果中' : ''),
        ),
        'action',
      )
    }
    case 'clearRoles':
      delete groupRoles()[data.focusPerson]
      data.removedFrom = data.group + ':' + data.focusPerson
      data.changed = data.focusPerson
      return go('grants', groupTeam() ? '已移除全部角色。' : '已移出项目。')
    case 'move':
      return moveDialog(id, p.team)
    case 'saveTeam': {
      if ($('#team').selectedIndex < 0) return fail('请先选择目标团队。')
      const who = person(data.focusPerson)
      if (scene === 'conflict') {
        who.active = false
        return go('org', '成员信息已变化，请重新选择。', 'warning')
      }
      const next = Number($('#team').value)
      if (next !== who.team && who.team >= 0) delete data.roles['t' + who.team]?.[who.i]
      who.team = next
      if (who.i === 0) {
        if (teamSpace(scope)) scope = 0
        data.pins = data.pins.filter((i) => !teamSpace(i))
        data.extraTargets = data.extraTargets.filter((i) => !teamSpace(i))
        data.platform = false
        data.teamSub = null
        data.teamRule = null
        data.alternates.forEach((x) => {
          x.platform = false
          x.extraTargets = (x.extraTargets || []).filter((i) => !teamSpace(i))
        })
        trail.reset()
      }
      data.changed = data.locate = who.i
      return go(
        page,
        resultLine(
          next < 0 ? who.name + ' 已移出团队' : who.name + ' 已加入「' + teamLabel(who) + '」',
          next >= 0 ? '新团队的角色待分配。项目权限不变。' : '原团队的角色已移除。项目权限不变。',
          next >= 0 && who.i ? primary('为' + who.name + '分配角色', 'nextRoles:' + who.i) : '',
        ),
        'action',
      )
    }
    case 'kind':
      data.focusPerson = id
      return popup(
        '修改组织角色 · ' + p.name,
        select('组织角色', 'kind', ['协作者', '组织管理员'], p.admin ? '组织管理员' : '协作者') +
          hint('组织管理员可以管理成员和权限。改为协作者后，团队和项目角色保留。'),
        '保存',
        'saveKind',
      )
    case 'saveKind':
      person(data.focusPerson).admin = $('#kind').selectedIndex === 1
      resetList()
      return go('org', '组织角色已更新。')
    case 'remove':
      data.focusPerson = id
      return confirmAction(
        '移出组织 · ' + p.name + '？',
        p.email + ' 将无法访问组织空间，个人访问令牌也会失效。账号保留，重新加入后需重新分配角色。',
        'removed',
        '移出组织',
        true,
      )
    case 'removed':
      person(data.focusPerson).active = false
      for (const r of Object.values(data.roles)) delete r[data.focusPerson]
      resetList()
      return go('org', '成员已移出。')
    case 'createEntity': {
      const name = $('#title').value.trim(),
        project = arg === 'newProject'
      data.teamFilter = data.projectFilter = null
      if (!name) return fail('请填写名称。')
      const index = project ? projects().length : teams().length
      data[project ? 'newProjects' : 'newTeams'].push(name)
      data.group = (project ? 'p' : 't') + index
      bindGroup(data.group, name)
      data.roles[data.group] = project ? { 0: [1, 3] } : {}
      return go('grants', project ? '项目已创建。你是管理员和贡献者。' : '团队已创建，可以添加成员。')
    }
  }
}
function installPeople() {
  const input = $('#people-search')
  if (!input) return
  input.oninput = () => {
    data.offset = 0
    data.q = input.value
    updateRows()
  }
  $('#people-filter').onchange = (e) => {
    data.offset = 0
    data.filter = e.target.value
    updateRows()
  }
}
