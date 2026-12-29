const currentSpace = () => canRead() && !['retry', 'record', 'onlySkill', 'denied'].includes(page)
const projectAdmin = () => org && active && member() && direct()
const adminLinks = () =>
  [
    admin() && org && 'org',
    projectAdmin() && 'admin',
    role === 'deploy' && mode === 'opened' && 'ops',
  ].filter(Boolean)
const hasShared = () => member() && active && sharing
const sharingTarget = () =>
  (lens && direct()) || ['manage', 'admin', 'teamAdmin'].includes(scene) ? 'in' : 'out'
const globalRoutes = [
  'bridge',
  'runtime',
  'observability',
  'onlySkill',
  'org',
  'grants',
  'projects',
  'teams',
  'invites',
  'membership',
  'admin',
  'out',
  'in',
  'pat',
  'sessions',
  'password',
  'none',
  'pending',
  'ops',
  'browse',
  'retry',
  'restore',
  'denied',
  'record',
  'choose',
]
const inSpace = () => currentSpace() && !globalRoutes.includes(page)
const inGroup = (k) =>
  activeRoute() === k || (k === 'handoffs' && activeRoute() === 'handoff') || (k === 'out' && page === 'in')
const navAction = (k, title, iconName, cls = '') =>
  `<button class="top-action ${cls}" data-do="${k}" ${inGroup(k) ? 'aria-current="page"' : ''}>${iconName ? svg(iconName, 18) : ''}${title || routes[k][0]}</button>`
const navLink = (k) => menuItem(routes[k][1], routes[k][0], k, inGroup(k) ? 'active' : '')
const dropMenu = (id, title, body, extra = '') =>
  `<div class="dropdown ${extra}"><button class="top-action menu-trigger" id="${id}" data-bs-toggle="dropdown" aria-expanded="false">${title}${svg('chevron-down', 14)}</button><div class="dropdown-menu dropdown-menu-end shadow-sm" aria-labelledby="${id}">${body}</div></div>`
function topLinks() {
  const adminItems = adminLinks()
  const listSpace =
    org && activeMember() && (currentSpace() || ['admin', 'grants', 'in', 'out', 'browse'].includes(page))
  const browse = listSpace ? navAction('browse', '工作区', 'folders') : ''
  const share = hasShared() ? navAction(sharingTarget(), '共享', 'share') : ''
  const manage =
    adminItems.length > 1
      ? dropMenu(
          'manage-menu',
          svg('settings', 17) + '管理',
          adminItems.map(navLink).join(''),
          adminItems.some(inGroup) ? 'is-active' : '',
        )
      : adminItems.map((k) => navAction(k, '', routes[k][1])).join('')
  const collapsed = [listSpace && 'browse', hasShared() && sharingTarget(), ...adminItems].filter(Boolean)
  const globalMenu =
    collapsed.length || (inSpace() && activeMember())
      ? dropMenu(
          'extra-menu',
          '<span class="visually-hidden">工作区与管理</span>' + svg('menu-2', 21),
          collapsed.map((k) => (k === 'out' ? menuItem('share', '共享', k) : navLink(k))).join('') +
            (hasShared() && direct() && sharingTarget() === 'out' ? navLink('in') : '') +
            (inSpace() && active && member()
              ? (collapsed.length ? split : '') + menuItem('terminal-2', '接入工具', 'connect')
              : ''),
          'global-small',
        )
      : ''
  return `<nav class="top-links" aria-label="全局导航">${browse + share + manage}</nav>${globalMenu}`
}
function contentNav() {
  if (!inSpace()) return ''
  const core = [
    ['home', '概览'],
    ['notes', '记忆'],
    ['topics', '主题记忆'],
    ['methods', '经验与技能'],
    ['profile', '画像'],
    [scene === 'withoutHandoff' ? 'handoff' : 'handoffs', '交接'],
    ...(canReview() ? [['review', '审核']] : []),
  ]
  const extra = [
    'records',
    'runs',
    'usage',
    'diagnostics',
    ...(!member() || capabilities().manage ? ['prompts'] : []),
    ...(['pluginList', 'pluginDown'].includes(scene) ? ['extensions'] : []),
    'runtime',
    'observability',
  ]
  const menu = extra.map((k, i) => (i === 2 || i === 4 || k === 'runtime' ? split : '') + navLink(k)).join('')
  const narrow = core.filter(([k]) => !['home', 'notes', 'methods'].includes(k))
  const narrowMenu = narrow.map(([k]) => navLink(k)).join('') + split
  const current = activeRoute() === 'handoff' && scene !== 'withoutHandoff' ? 'handoffs' : activeRoute()
  const currentTool = extra.includes(current)
  const short = narrow.some(([k]) => current === k)
  return `<nav id="dashboard-navigation" aria-label="当前空间"><div class="bound local-row">
 ${core.map(([k, t]) => navAction(k, t + (k === 'review' && !data.fresh && scope < 20 && uxReviewCount() ? '<span class="pending-count">' + uxReviewCount() + '</span>' : ''), '', narrow.some((x) => x[0] === k) ? 'tab-wide' : '')).join('')}
 ${dropMenu('tool-menu', currentTool ? routes[current][0] : '更多', '<div class="small-entries">' + narrowMenu + '</div>' + menu, 'secondary-menu ' + (currentTool ? 'is-active' : short ? 'small-active' : ''))}
 ${activeMember() ? navAction('connect', '接入工具', 'terminal-2', 'connect-action') : ''}
 </div></nav>`
}
const activeMember = () => active && member()
function shell(body) {
  if (page === 'bridge') return '<main id="main" class="bound py-5">' + body + '</main>'
  const fullPicker = org && currentSpace()
  const fallback = `<div class="scope-picker d-flex rounded"><button data-scope-trigger data-do="switch"><span class="scope-kind">${kind(scope)}</span><strong>${scopes[scope]}</strong><kbd>Ctrl K</kbd></button></div>`
  const picker = fullPicker
    ? switchMarkup.replaceAll('CURRENT_SCOPE', scopeId(scope)).replaceAll('CURRENT_TITLE', scopes[scope])
    : fallback
  const placement = currentSpace()
    ? inSpace()
      ? picker
      : fullPicker
        ? '<div class="global-scope">' + picker + '</div>'
        : navAction('switch', '切换空间', 'folders')
    : ''
  const back = trail.bar()
  const hasStars = fullPicker && body.includes(hubMarkup)
  const standAlone = fullPicker && !hasStars ? '<div class="star-pocket">' + hubMarkup + '</div>' : ''
  return `<div id="workspace" class="page" data-page="${page}">
 <header class="app-chrome"><div class="dashboard-topbar bound">
 <button class="wordmark" data-do="start" aria-label="PowerContext 首页">${logo()}</button>
 ${placement ? '<span class="top-slash" aria-hidden="true"></span>' : ''}${placement}
 <div class="top-account">${topLinks()}${accountMenu()}</div>
 </div>${contentNav()}</header>
 ${standAlone}
 <main id="main" class="page-body"><div class="bound"><div class="home-view">${back}${notice}${body}</div></div></main></div>`
}
function wireNav() {
  const tools = $('.home-view>.reading-bar')
  if (tools && $('.return-bar')) {
    while (tools.firstChild) $('.return-bar').append(tools.firstChild)
    tools.remove()
  }
  const peopleSearch = $('#people-search')
  if (peopleSearch) {
    const text = peopleSearch.placeholder
    const narrow = matchMedia('(max-width:520px)')
    const refresh = () => {
      peopleSearch.placeholder = narrow.matches ? (compact() ? '搜索账号 ID' : '搜索成员') : text
    }
    peopleSearch.setAttribute('aria-label', text)
    refresh()
    narrow.onchange = refresh
    const bar = $('.app-chrome')
    bar.resetSearch = () => (narrow.onchange = null)
  }
  const allPins = $('.star-block [data-all-pins]')
  if (allPins) allPins.textContent = '查看全部'
  const pocket = $('.star-pocket')
  if (pocket) {
    const hub = pocket.firstElementChild
    hub.open = false
    const chrome = $('.app-chrome')
    const row = $('.local-row')
    if (row) row.insertBefore(pocket, row.querySelector('.connect-action'))
    else if ($('.back-space')) $('.back-space').append(pocket)
    hub.addEventListener('toggle', () => {
      if (hub.open && $('#scope-switcher')?.open) hub.open = false
    })
    const closePins = (e) => {
      if (!hub.isConnected || (!hub.contains(e.target) && hub.open) || e.key === 'Escape') hub.open = false
    }
    document.addEventListener('click', closePins, true)
    document.addEventListener('keydown', closePins)
    chrome.cleanup = () => {
      document.removeEventListener('click', closePins, true)
      document.removeEventListener('keydown', closePins)
    }
  }
  const trigger = $('[data-scope-trigger]')
  if (trigger && inSpace()) {
    trigger.insertAdjacentHTML(
      'afterbegin',
      svg(
        teamSpace(scope) ? 'users-group' : projectSpace(scope) ? 'folder' : scope === 0 ? 'user' : 'sitemap',
        17,
      ),
    )
    if (scope > 3 && pathFor(scope).length > 1) trigger.querySelector('strong').textContent = full(scope)
  }
  if ($('.home-view>.nav-tabs') && page === 'in')
    $('.home-view>.nav-tabs').setAttribute('aria-label', '共享管理')
  if (page === 'notes' || page === 'detail') wireReader()
}
