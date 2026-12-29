const cleanTerm = (v) => v.normalize('NFKC').trim().toLowerCase()
const matchesTerm = (words, q) =>
  cleanTerm(q)
    .split(/\s+/)
    .every((w) => cleanTerm(words).includes(w))
const groupCode = (team, i) =>
  (team ? 'team_' : 'project_') +
  ((team ? ['platform', 'infra'] : ['orders', 'search'])[i] || String(i + 1).padStart(3, '0'))
function eligibleForGrant(i) {
  if (!sharing || !activeMember() || !groupScopes().includes(i)) return false
  if (!teamSpace(i) && !projectSpace(i)) return false
  return rolesAt(i).length > 0 && capabilities(i).read
}
function eligibleSource(i) {
  if (!sharing || !activeMember() || !sources.includes(i) || groupKey(i)) return false
  const rights = capabilities(i)
  return rights.manage && rights.read && available().includes(i)
}
const grantOptions = () => groupScopes().filter((i) => eligibleForGrant(i) && !sentTo().includes(i))
function shareShortcut() {
  if (!eligibleSource(scope)) return ''
  return btn(svg('share', 17) + (scene === 'otherFamily' ? '共享更新' : '共享经验更新'), 'fromScope')
}
function sharesHere() {
  if ((lens && !data.ownShare) || (data.fresh && !data.shareName)) return []
  return [data, ...data.alternates]
    .map((share, index) => ({ share, index }))
    .filter(({ share }) => share.shared?.includes(scope))
}
function selectShare(index) {
  if (!index) return
  const current = snapshot()
  Object.assign(data, data.alternates[index - 1])
  data.alternates[index - 1] = current
  data.old = data.alternates[0]
}
function createShare(name, sources) {
  if (lens && !data.ownShare) data.ownShare = true
  else if (!data.fresh || data.shareName) data.alternates.unshift(snapshot())
  const inboxes = Object.fromEntries(
    Object.entries(data.inboxes).map(([id, x]) => [id, { provider: x.provider }]),
  )
  Object.assign(data, {
    teamSub: null,
    inboxes,
    old: data.alternates[0],
    justGranted: null,
    extraTargets: [],
    copy: false,
    shareName: name,
    search: false,
    platform: false,
    granted: false,
    sub: 'pending',
    inactive: [],
    shared: sources,
    quickSource: null,
  })
}
function authorizeTarget(i) {
  if (i > 3) data.extraTargets.push(i)
  else data[['', 'granted', 'search', 'platform'][i]] = true
  if (i === 3) applyTeamRule()
  if (data.inboxes[i]?.provider === '7f32' && !data.inboxes[i].state) data.inboxes[i].state = 'automatic'
  if (i === 1 && data.sub !== 'stopped')
    data.sub = data.rule && data.provider === '7f32' ? 'automatic' : 'pending'
  data.justGranted = i
}
function shareAtTarget(i) {
  return sharesHere().find(({ share }) => sentTo(share).includes(i))
}
const subscribeTerms =
  '从订阅生效起，拉取新增或修改的经验，保留副本供检索和提炼技能。交付不会自动启动 Dream。'
const contentFact = () =>
  `<div class="share-kind"><span>共享内容</span><strong>${svg('book', 16)}经验更新</strong></div>`
const scopeExplanation = () =>
  explain(
    '哪些内容会共享？',
    '只同步所选空间内所有作者新增或修改的经验，子空间不在范围内。每次只取最新有效版本，可能含有旧文字。对方无法通过这份共享访问来源记录、记忆和技能。',
  )
const scopeConsent = () =>
  signoff(
    'agree',
    '允许对方保留副本，并用 Dream 提炼技能',
    '自动订阅可能立即生效。撤销授权后，已交付的副本仍由对方保留。',
  )
function openScopeShare() {
  if (!eligibleSource(scope)) return go('home', '当前空间不可共享。', 'warning')
  const options = groupScopes()
    .filter(eligibleForGrant)
    .sort((a, b) => Number(teamSpace(b)) - Number(teamSpace(a)))
  const future = scene === 'otherFamily'
  const title = future ? '共享更新' : '共享经验更新'
  const source = `<div class="quick-context"><div class="quick-origin">${svg(scope === 0 ? 'user' : 'sitemap', 16)}<strong>${esc(sourceName(scope))}</strong></div>
 ${future ? typeChoices() : ''}<div id="scope-terms">${termsForExperience()}</div></div>`
  if (!options.length) {
    popup(
      title,
      source +
        `<div class="empty-target"><strong>暂无可授权的团队或项目</strong>${hint('你需要加入团队或参与项目，并拥有对应空间的阅读权限。')}</div>`,
    )
    pinActions(btn('关闭', 'close') + primary('我的组织', 'membership'))
    return
  }
  const picker = `<div id="quick-share" data-source="${scope}">${source}
 <label class="form-label" for="destination-search">共享给</label>
 ${searchBox('destination-search', '搜索团队或项目名称、ID')}
 <div id="destination-list" role="radiogroup" aria-label="目标团队或项目"></div>
 <div id="destination-consent" hidden>${scopeConsent()}</div>
 </div>`
  popup(title, picker, '确认授权', 'scopeGrant')
  const search = $('#destination-search'),
    list = $('#destination-list'),
    agree = $('#agree'),
    submit = $('#confirm')
  const skill = () => future && $('#family-skill').checked
  function sync() {
    const id = Number($('#destination-list :checked')?.value)
    $('#destination-consent').hidden = !id || skill()
    if (skill()) {
      submit.disabled = true
      submit.textContent = '技能共享尚未开放'
      return
    }
    submit.disabled = !id || !agree.checked
    submit.textContent = id ? '授权给' + scopes[id] : '确认授权'
  }
  function draw() {
    const matches = options.filter((i) => matchesTerm(entityTitle(i), search.value))
    list.innerHTML =
      matches
        .map((i) => {
          const shared = !skill() && shareAtTarget(i)
          const title = `${marker(teamSpace(i) ? 'users-group' : 'folder', teamSpace(i) ? 'teal' : 'blue')}<span class="destination-title"><strong>${scopes[i]}</strong><small>${kind(i)} · ${groupCodeAt(i)}</small></span>`
          if (shared) {
            const state = shared.share.inactive?.includes(scope)
              ? badge('已暂停', 'orange')
              : status(grantState(i, shared.share))
            return `<div class="destination-row assigned">${title}${state}${link('管理', 'manageScopeShare:' + shared.index)}</div>`
          }
          return `<label class="destination-row">${title}<input type="radio" name="recipient" class="form-check-input" value="${i}" aria-label="${kind(i)} · ${scopes[i]} · ${groupCodeAt(i)}"></label>`
        })
        .join('') || '<div class="empty-target">没有匹配的团队或项目</div>'
    list.scrollTop = 0
    agree.checked = false
    sync()
  }
  if (future)
    $('#share-types').onchange = () => {
      $('#scope-terms').innerHTML = skill()
        ? '技能单独授权。已有经验授权和自动订阅均不适用。'
        : termsForExperience()
      draw()
    }
  search.oninput = draw
  list.onchange = () => {
    agree.checked = false
    sync()
  }
  agree.onchange = sync
  draw()
}
function submitScopeShare() {
  const source = Number($('#quick-share')?.dataset.source)
  const i = Number($('#destination-list :checked')?.value)
  if (!i || !$('#agree')?.checked || $('#family-skill')?.checked) return
  if (source !== scope || !eligibleSource(source)) return go('home', '空间权限已变化，未授权。', 'warning')
  if (!eligibleForGrant(i) || shareAtTarget(i)) {
    openScopeShare()
    return fail('目标的权限或授权状态已变化，请重新选择。')
  }
  const same = sharesHere().find(
    ({ share }) => share.quickSource === source && share.shared.length === 1 && !share.inactive?.length,
  )
  if (same) selectShare(same.index)
  else {
    const used = new Set([data, ...data.alternates].map((x) => x.shareName))
    let n = 1
    while (used.has('经验共享 ' + n)) n++
    createShare('经验共享 ' + n, [source])
    data.quickSource = source
  }
  if (scene === 'shareRetry' && !data.interrupted) {
    data.interrupted = true
    $('#confirm').textContent = '重试授权'
    return fail('已保存共享设置，但未能授权给' + scopes[i] + '。请重试。')
  }
  authorizeTarget(i)
  return go('home', grantNotice(i))
}

function grantState(i, share = data) {
  return (i === 1 ? share.sub : i === 3 ? share.teamSub : share.inboxes?.[i]?.state) || 'pending'
}
function grantNotice(i) {
  const text = {
    pending: '等待对方订阅',
    manual: '已订阅',
    automatic: '自动订阅已生效',
    stopped: '对方已手动停订',
  }
  return '已授权给' + scopes[i] + ' · ' + text[grantState(i)]
}
const entityTitle = (i) => label(i) + ' · ' + groupCodeAt(i)
const searchBox = (id, text) =>
  `<label class="input-icon flex-fill"><span class="input-icon-addon">${svg('search', 17)}</span><input type="search" autocomplete="off" id="${id}" class="form-control" aria-label="${text}" placeholder="${text}"></label>`
function groupBrowser(team, items) {
  const key = team ? 'teamFilter' : 'projectFilter',
    noun = team ? '团队' : '项目'
  data[key] ??= { q: '', pos: 0 }
  const state = data[key]
  const html = `<section class="directory-table card"><div class="card-header">${searchBox('group-filter', '搜索' + noun + '名称或 ID')}</div><div id="group-items" aria-live="polite"></div></section>`
  data.drawGroup = () => {
    const field = $('#group-filter')
    if (!field) return
    field.value = state.q
    const refresh = () => {
      const hits = items
        .map((row, i) => [row, i])
        .filter(
          ([r, i]) => r && matchesTerm((team ? teams() : projects())[i] + ' ' + groupCode(team, i), state.q),
        )
      const chunk = hits.slice(state.pos, state.pos + 4)
      const buttons =
        btn('上一页', 'groupPrev', 'pc-tool', state.pos ? '' : 'disabled') +
        btn('下一页', 'groupNext', 'pc-tool', hits.length > state.pos + 4 ? '' : 'disabled')
      $('#group-items').innerHTML = chunk.length
        ? '<div class="list-group list-group-flush">' +
          chunk.map(([r]) => r).join('') +
          '</div><div class="card-footer action-row"><span class="me-auto">第 ' +
          (1 + state.pos / 4) +
          ' 页</span>' +
          buttons +
          '</div>'
        : '<div class="card-body">' +
          (state.q ? '没有匹配的' + noun + '。 ' + link('清空搜索', 'groupAll') : '暂无' + noun + '。') +
          '</div>'
      for (const a of ['groupPrev', 'groupNext', 'groupAll']) {
        const b = $('[data-do="' + a + '"]')
        if (b)
          b.onclick = (e) => {
            e.stopPropagation()
            if (a === 'groupAll') field.value = state.q = ''
            state.pos = a === 'groupAll' ? 0 : state.pos + (a === 'groupPrev' ? -4 : 4)
            refresh()
          }
      }
    }
    field.oninput = () => {
      state.q = field.value
      state.pos = 0
      refresh()
    }
    refresh()
  }
  return html
}
function chooseTeam() {
  const field = $('#find-team'),
    box = $('#team')
  const all = [...box.options]
  field.oninput = () => {
    const options = all.filter((x) => matchesTerm(x.textContent, field.value))
    box.replaceChildren(...options)
    box.selectedIndex = -1
    $('#confirm').disabled = true
    $('#impact').innerHTML = options.length
      ? hint('找到 ' + options.length + ' 项，请选择新团队。')
      : hint('没有匹配的团队。清空搜索后可重新选择。')
  }
}
function pickManaged() {
  popup(
    '选择接收空间',
    searchBox('managed-filter', '搜索团队或项目名称、ID') +
      '<div id="managed-list" class="mt-3"></div>' +
      explain('可选范围', '这里只列出你能管理订阅的团队和项目。'),
  )
  const draw = () => {
    const list = managedTargets().filter((i) => matchesTerm(entityTitle(i), $('#managed-filter').value))
    $('#managed-list').innerHTML =
      list
        .map((i) =>
          row(
            scopes[i],
            kind(i) + ' · ' + (available().includes(i) ? '可阅读' : '仅管理') + ' · ' + groupCodeAt(i),
            i === selected ? badge('当前') : small('选择', 'target:' + i),
          ),
        )
        .join('') || hint('没有匹配的可管理空间。')
  }
  $('#managed-filter').oninput = draw
  draw()
}
function teamInbox(head) {
  const granted = data.platform,
    live = teamLive(),
    stopped = data.teamSub === 'stopped'
  return (
    head +
    `<div class="target-title">${marker('users-group', 'teal')}<div><small>接收团队</small><h2>平台团队</h2></div>${small('更换项目或团队', 'targets')}</div>` +
    (!available().includes(3) ? badge('仅管理', 'secondary') : '') +
    panel(
      '收到的授权',
      granted
        ? row(
            esc(data.shareName || '通用压测经验'),
            '成员 7f32 · 经验更新 · ' +
              (live
                ? data.teamSub === 'automatic'
                  ? '已订阅 · 自动'
                  : '已订阅 · 手动'
                : stopped
                  ? '手动停订'
                  : '待订阅'),
            btn(live ? '停订' : stopped ? '重新订阅' : '订阅到平台团队', 'teamSubscription'),
          ) + sessionSource()
        : hint('暂无授权。可以按成员预订阅。'),
    ) +
    panel(
      '按成员自动订阅',
      data.teamRule
        ? row(
            '成员 · ' + esc(data.teamRule),
            '仅接收对平台团队的授权，手动停订优先。',
            small('停用规则', 'endTeamRule'),
          )
        : explain('规则何时生效？', '仅在提供者明确授权给本团队后生效。手动停订优先。'),
      small('按成员 ID 添加', 'teamAuto'),
    )
  )
}
function shareTeamFilter() {
  const teamsAvailable = groupScopes().filter(eligibleForGrant).filter(teamSpace)
  if (person(0)?.team === -1) return hint('你还没有加入团队。请联系组织管理员。')
  if (!teamsAvailable.length) return hint('当前没有可选团队。请联系团队管理员开通阅读权限。')
  if (sentTo().includes(teamsAvailable[0]))
    return hint(scopes[teamsAvailable[0]] + '已获授权。可在共享详情中管理。')
  return helpScope()
}
function sourceGrant(initial) {
  const valid = grantOptions
  if (!valid().length)
    return popup('选择团队或项目', hint('暂时没有其他可授权的团队或项目。已有设置会保留。') + helpScope())
  const t = esc(data.shareName || '通用压测经验')
  popup(
    '共享经验更新',
    `<div class="share-overview">${marker('book')}<div><strong>${t}</strong><small>${data.shared.length ? data.shared.map((i) => esc(sourceName(i))).join('、') : '共享已暂停'}</small></div></div>
 <div class="action-row mb-2" id="recipient-type">${['全部', '团队', '项目'].map((n, i) => btn(n, 'filterDest:' + i, 'pc-tool', 'aria-pressed="' + (i === 0) + '"')).join('')}</div>
 <label class="visually-hidden" for="recipient">查找团队或项目</label><select id="recipient" class="form-select"><option value="">选择团队或项目</option></select>
 <div id="grant-impact" class="mt-2" aria-live="polite"></div><div id="permit-row" hidden>${scopeConsent()}</div>`,
    '确认授权',
    'doGrant',
  )
  let filter = 0
  const picker = new TomSelect('#recipient', {
    maxItems: 1,
    plugins: ['clear_button'],
    maxOptions: 25,
    placeholder: '输入名称查找团队或项目',
    allowEmptyOption: false,
    searchField: ['name', 'sub'],
    closeAfterSelect: true,
    hideSelected: true,
    render: {
      option: (v, e) =>
        '<div class="recipient-choice"><b>' + e(v.name) + '</b><small>' + e(v.sub) + '</small></div>',
      no_results: () => '<div class="no-results">没有匹配的团队或项目</div>',
    },
  })
  function preview() {
    const i = Number(picker.getValue())
    $('#confirm').disabled = true
    $('#agree').onchange = () => {
      $('#confirm').disabled = !i || !$('#agree').checked
    }
    $('#permit-row').hidden = !i
    $('#grant-impact').innerHTML = i
      ? '<div class="grant-preview">' +
        esc(kind(i) + ' · ' + groupCodeAt(i)) +
        '</div><div class="extent">' +
        (paused()
          ? '共享已暂停。恢复且订阅生效后才能拉取。'
          : '订阅后，对方可获取所选空间内所有作者新增或修改的经验。') +
        '</div>'
      : filter === 2
        ? helpScope()
        : shareTeamFilter()
    if ($('#overlay #err')) $('#overlay #err').replaceChildren()
    $('#confirm').textContent = i ? '授权给' + scopes[i] : '确认授权'
    $('#agree').checked = false
  }
  function refresh() {
    picker.clear(true)
    picker.clearOptions()
    const options = valid().filter((i) => !filter || (filter === 1) === teamSpace(i))
    picker.settings.placeholder = ['输入名称查找团队或项目', '输入团队名称或 ID', '输入项目名称或 ID'][filter]
    picker.control_input.placeholder = picker.settings.placeholder
    picker.addOptions(
      options.map((i) => ({
        value: String(i),
        text: scopes[i],
        name: scopes[i],
        sub: kind(i) + ' · ' + groupCodeAt(i),
      })),
    )
    picker.setTextboxValue('')
    picker.refreshOptions(false)
    preview()
    document
      .querySelectorAll('#recipient-type button')
      .forEach((b, i) => b.setAttribute('aria-pressed', String(i === filter)))
  }
  picker.on('change', preview)
  picker.on('item_add', () => {
    picker.close()
    picker.blur()
  })
  picker.on('type', (q) => {
    if (q && picker.getValue()) {
      picker.clear()
      picker.setTextboxValue(q)
      picker.refreshOptions(true)
    }
  })
  document.querySelectorAll('#recipient-type button').forEach(
    (b, i) =>
      (b.onclick = (e) => {
        e.stopPropagation()
        filter = i
        refresh()
        picker.focus()
        picker.open()
      }),
  )
  refresh()
  if (initial && valid().includes(initial)) picker.setValue(String(initial))
  if (['grantTeam', 'teamUnread', 'unassignedTeam', 'moreTeams', 'teamError'].includes(scene)) {
    filter = 1
    refresh()
    picker.focus()
    picker.open()
  }
  if (['moreTeams', 'teamError'].includes(scene) && !data.found) {
    const missing = scene === 'moreTeams'
    picker.close()
    picker.disable()
    picker.clearOptions()
    document.querySelectorAll('#recipient-type button').forEach((b) => (b.disabled = true))
    $('#grant-impact').innerHTML =
      '<div class="action-row"><span class="flex-fill">' +
      (missing ? '本页没有可显示的团队，还有下一页。' : '暂时无法查询可授权团队，共享设置已保留。') +
      '</span>' +
      small(missing ? '继续查找' : '重试', 'tryMore') +
      '</div>'
    $('[data-do="tryMore"]').onclick = (e) => {
      e.stopPropagation()
      data.found = true
      picker.enable()
      document.querySelectorAll('#recipient-type button').forEach((b) => (b.disabled = false))
      refresh()
      picker.focus()
      picker.open()
    }
  }
}

function limitedFinder() {
  popup(
    '分配角色',
    hint('平台团队') +
      '<div class="my-3">' +
      searchBox('find-subject', '搜索姓名或账号 ID') +
      '</div><div id="limited-items" aria-live="polite"></div>',
  )
  const search = $('#find-subject')
  const refresh = () => {
    const q = cleanTerm(search.value)
    const candidates = activePeople().filter(
      (p) => p.i && p.team === groupIdx() && matchesTerm(p.name + ' ' + p.subject, q),
    )
    $('#limited-items').innerHTML = !q
      ? ''
      : candidates
          .map((p) =>
            row(
              p.name,
              p.subject,
              small(groupRoles()[p.i]?.length ? '编辑角色' : '选择角色', 'editRoles:' + p.i),
            ),
          )
          .join('') || hint('没有符合条件的成员。换队请联系组织管理员。')
  }
  search.oninput = refresh
  refresh()
}

const teamLive = () => ['manual', 'automatic'].includes(data.teamSub)
function applyTeamRule() {
  if (data.teamRule === '7f32' && data.platform && !data.teamSub) data.teamSub = 'automatic'
}
const termsForExperience = () =>
  `<p>订阅后可获取本空间所有作者的经验更新。</p>` +
  explain(
    '共享范围',
    '只同步新增或修改的经验，每次取最新有效版本。不会补发历史版本，新版本可能包含旧文字。子空间、原始资料、记忆和技能均不在授权范围内。',
  )
function typeChoices() {
  return `<fieldset id="share-types"><legend class="visually-hidden">共享内容</legend>${[
    ['experience', 'book', '经验更新'],
    ['skill', 'tools', '技能更新'],
  ]
    .map(
      ([id, icon, text], i) =>
        `<label><input type="radio" id="family-${id}" name="family" class="form-check-input" ${i === 0 ? 'checked' : ''}>${svg(icon, 16)}${text}</label>`,
    )
    .join('')}</fieldset>`
}
