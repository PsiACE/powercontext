const trail = {
  visits: new Map(),
  next: 0,
  current: null,
  restoring: null,
  before: null,
  resize: null,
  sameSection(a, b) {
    return [
      ['org', 'teams', 'projects', 'invites'],
      ['out', 'in'],
      ['password', 'sessions', 'pat'],
      ['methods', 'skills'],
    ].some((g) => g.includes(a) && g.includes(b))
  },
  reset() {
    this.visits.clear()
    this.current = this.before = this.restoring = null
    this.resize?.disconnect()
  },
  remember(trigger) {
    const here = this.current
    if (!here || here.page !== page || here.scope !== scope) return
    const target = trigger?.closest('[data-do]')
    if (target?.closest('#main') && !target.closest('[data-return]')) {
      const siblings = Array.from(document.querySelectorAll('#main [data-do]')).filter(
        (el) => el.dataset.do === target.dataset.do,
      )
      here.focus = [target.dataset.do, siblings.indexOf(target)]
    }
    const b = data.books?.[scope] || {}
    Object.assign(here, {
      top: scrollY,
      uxState: b.ux
        ? {
            selected: { ...b.ux.selected },
            page: { ...b.ux.page },
            topic: b.ux.topic,
            handoff: b.ux.handoff,
            noteRev: b.ux.noteRev,
            life: b.ux.life,
            run: b.ux.run,
            change: b.ux.change,
          }
        : null,
      group: data.group,
      selected,
      queryNote: data.queryNote,
      focusNote: data.focusNote,
      tab:
        page === 'teams' || page === 'projects'
          ? { ...data[page === 'teams' ? 'teamFilter' : 'projectFilter'] }
          : null,
      candidate: page === 'review' ? b.proposal : null,
      search: data.q,
      filter: data.filter,
      offset: data.offset,
      method: b.method,
      term: b.q,
      skip: b.offset,
      chosen: b.chosen,
      rev: b.rev,
      compare: b.compare,
      story: b.story,
      trace: b.trace,
      oldProfile: b.oldProfile,
      expanded: Array.from(
        document.querySelectorAll('#main .versions,#main .bookmarks,#main details.explain'),
      ).map((e) => e.open),
      inventory: $('#inventory-notes')?.hidden === false,
    })
    if (page === 'detail') here.title = library[data.focusNote || 0][0]
    if (page === 'skillDoc') here.title = currentDoc().title
  },
  canOpen(v) {
    if (!v || v.role !== role || v.active !== active) return false
    if (v.scope >= 0 && !available().includes(v.scope)) return false
    if (['teams', 'invites', 'projects', 'org'].includes(v.page)) return org && admin()
    if (v.page === 'grants') return org && (admin() || managedTargets().includes(scopeFor(v.group)))
    if (v.page === 'admin') return projectAdmin()
    if (v.page === 'in') return hasShared() && managedTargets().includes(v.selected)
    if (v.page === 'out') return hasShared()
    if (['review', 'queue', 'inspectChange'].includes(v.page)) return v.scope === scope && canReview()
    if (['generate', 'refine', 'dream'].includes(v.page)) return v.scope === scope && canWrite()
    if (v.page === 'skillDoc') return !!data.books?.[v.scope]?.items[v.chosen]?.[v.rev - 1]
    if (!globalRoutes.includes(v.page)) return v.scope >= 0
    return true
  },
  parentFor(p, from) {
    if (!from || !this.canOpen(from)) return null
    if (this.sameSection(p, from.page)) return from.parent
    if (p === 'home') return null
    if (p === 'grants' && from.page === 'grants') return from.parent
    if (p === 'grants' || (p === 'in' && from.page === 'admin')) return from
    if (globalRoutes.includes(p)) {
      if (!globalRoutes.includes(from.page)) return from
      if ((p === 'observability' && from.page === 'runtime') || (from.page === 'membership' && p === 'org'))
        return from
      return from.parent
    }
    if (
      ['handoff', 'topicDoc', 'inspectChange', 'runDoc', 'pluginDoc', 'queue'].includes(p) ||
      (from.page === 'queue' && p === 'review') ||
      (from.page === 'runDoc' && p === 'review') ||
      (from.page === 'inspectChange' && ['story', 'profile'].includes(p))
    )
      return from
    if (
      [
        'detail',
        'skillDoc',
        'story',
        'copy',
        'generated',
        'traceView',
        'generate',
        'refine',
        'dream',
      ].includes(p)
    )
      return from
    if (
      from.page === 'home' ||
      from.page === 'in' ||
      (p === 'records' && from.page === 'profile') ||
      (p === 'review' && ['runs', 'skills', 'methods', 'running'].includes(from.page))
    )
      return from
    return null
  },
  enter(p) {
    this.resize?.disconnect()
    const from = this.current
    if (this.restoring) {
      this.current = this.restoring
      this.restoring = null
      return this.current
    }
    if (
      !data.hasVisited ||
      [
        'login',
        'stale',
        'code',
        'join',
        'external',
        'done',
        'reset',
        'invalid',
        'choose',
        'denied',
        'retry',
        'record',
        'onlySkill',
        'none',
        'pending',
      ].includes(p) ||
      from?.role !== role ||
      from.active !== active
    )
      this.reset()
    if (
      from &&
      this.current &&
      from.scope !== scope &&
      !(from.page === 'in' && ['methods', 'copy', 'dream'].includes(p))
    )
      this.reset()
    if (this.current && from.page === p) return
    const prev = this.current
    const parentVisit = this.parentFor(p, prev)
    const replace =
      !prev ||
      this.sameSection(prev.page, p) ||
      ['generate', 'dream', 'refine', 'password', 'restore'].includes(prev.page)
    const id = ++this.next
    const node = {
      id,
      page: p,
      scope,
      role,
      active,
      top: 0,
      parent: parentVisit,
      prev: replace ? prev?.prev : prev?.id,
    }
    this.current = node
    this.visits.set(id, node)
    if (this.visits.size > 100) this.visits.delete(this.visits.keys().next().value)
    const h = window.parent.history
    h[replace ? 'replaceState' : 'pushState']({ visit: id }, '')
  },
  restore(v) {
    if (!this.canOpen(v)) {
      this.reset()
      return go(
        canRead() && available().includes(scope) ? 'home' : 'denied',
        '先前页面已不可访问。',
        'warning',
      )
    }
    scope = v.scope
    selected = v.selected
    data.decision = data.decisions[scope] || 'pending'
    data.group = v.group
    data.queryNote = v.queryNote || ''
    data.focusNote = v.focusNote || 0
    if (v.tab) data[v.page === 'teams' ? 'teamFilter' : 'projectFilter'] = { ...v.tab }
    if (v.scope >= 0 && v.method) {
      const b = book()
      Object.assign(b, {
        method: v.method,
        q: v.term,
        offset: v.skip,
        chosen: v.chosen,
        rev: v.rev,
        compare: v.compare,
        story: v.story,
        trace: v.trace,
        oldProfile: v.oldProfile,
      })
    }
    if (v.uxState && v.scope >= 0)
      Object.assign(ux(), v.uxState, { selected: { ...v.uxState.selected }, page: { ...v.uxState.page } })
    if (v.candidate && v.page === 'review') {
      const b = book()
      const ix = b.runs.findIndex((pair) => pair[0] === v.candidate)
      if (ix !== -1) {
        const [proposal, decision] = b.runs.splice(ix, 1)[0]
        b.runs.unshift([b.proposal, data.decision])
        b.proposal = proposal
        data.decision = data.decisions[scope] = decision
      }
      data.justDecided = true
    }
    this.restoring = v
    go(v.page)
  },
  back() {
    const v = this.current,
      target = v.parent
    if (!target) {
      const next = this.fallback()
      if (!next) return
      this.reset()
      return act(next)
    }
    if (v.prev === target.id && window.parent.history.state?.visit === v.id)
      return window.parent.history.back()
    window.parent.history.replaceState({ visit: target.id }, '')
    this.restore(target)
  },
  fallback() {
    const parent = {
      handoff: 'handoffs',
      topicDoc: 'topics',
      inspectChange: 'queue',
      runDoc: 'runs',
      pluginDoc: 'extensions',
    }[page]
    if (parent) return parent
    if (page === 'grants') return admin() ? (groupTeam() ? 'teams' : 'projects') : 'admin'
    if (page === 'traceView') return 'diagnostics'
    if (page === 'observability') return 'runtime'
    if (page === 'record' || page === 'onlySkill') return 'membership'
    if (!currentSpace() || page === 'home') return ''
    if (page === 'detail') return 'notes'
    if (page === 'skillDoc') return 'skills'
    if (['story', 'copy', 'generated'].includes(page)) return 'methods'
    if (['dream', 'generate', 'refine'].includes(page))
      return methodPage(page === 'dream' ? 'skill' : book().method)
    return 'home'
  },
  bar() {
    const target = this.current?.parent
    const to = target?.page || this.fallback()
    if (!to) return ''
    const names = {
      ...uxNames,
      topics: '主题目录',
      home: inSpace() ? '空间概览' : scopes[target?.scope ?? scope],
      notes: '记忆目录',
      methods: '经验目录',
      skills: '技能目录',
      teams: '团队列表',
      projects: '项目列表',
      org: '组织成员',
      grants: '成员与权限',
      traceView: '诊断详情',
      story: '经验详情',
      copy: '项目副本',
      membership: '我的组织',
      pat: '个人访问令牌',
      sessions: '账号安全',
      password: '账号安全',
      detail: '记忆详情',
      generate: '直接生成',
      refine: 'Dream',
      dream: 'Dream',
      running: 'Dream 记录',
    }
    const label = target?.title || names[to] || routes[to]?.[0] || '上一级'
    const returnLabel = (!target && ['onlySkill', 'record'].includes(page) ? '前往' : '返回') + label
    const key = target && !inSpace() && !globalRoutes.includes(to) ? 'resume' : to
    return `<div class="back-space return-bar"><button type="button" data-do="${key}" data-return aria-label="${esc(returnLabel)}">${svg('arrow-left', 17)}<span>${esc(returnLabel)}</span></button></div>`
  },
  finish(v) {
    const bar = $('.return-bar'),
      chrome = $('.app-chrome')
    if (bar && chrome) {
      const update = () => bar.style.setProperty('--chrome-h', chrome.offsetHeight + 'px')
      update()
      this.resize = new ResizeObserver(update)
      this.resize.observe(chrome)
    }
    if (!v) {
      this.remember()
      return
    }
    if (v.inventory && $('#inventory-notes')?.hidden) toggleInventory()
    document.querySelectorAll('#main .versions,#main .bookmarks,#main details.explain').forEach((e, i) => {
      if (v.expanded?.[i] !== undefined) e.open = v.expanded[i]
    })
    const focus =
      v.focus &&
      Array.from(document.querySelectorAll('#main [data-do]')).filter((el) => el.dataset.do === v.focus[0])[
        v.focus[1]
      ]
    window.scrollTo(0, v.top || 0)
    if (focus?.getClientRects().length) {
      focus.focus({ preventScroll: true })
      const row = focus.closest('.method-entry,.list-group-item,.note-items button,.piece,.work-item')
      if (row) row.classList.add('return-target')
      const rect = focus.getBoundingClientRect()
      if (rect.top < (chrome?.offsetHeight || 0) + (bar?.offsetHeight || 0) || rect.bottom > innerHeight)
        focus.scrollIntoView({ block: 'center' })
    }
  },
}
document.addEventListener('click', (e) => trail.remember(e.target), true)
window.parent.history.scrollRestoration = 'manual'
window.parent.addEventListener('popstate', (e) => {
  const v = trail.visits.get(e.state?.visit)
  if (!v || $('#secret') || !trail.current) {
    window.parent.history.replaceState({ visit: trail.current?.id }, '', '#' + scene + '-' + stage)
    return
  }
  trail.remember()
  trail.restore(v)
})

window.addEventListener(
  'scroll',
  () => {
    const bar = $('.return-bar')
    if (bar) bar.classList.toggle('is-pinned', scrollY > 12)
  },
  { passive: true },
)
