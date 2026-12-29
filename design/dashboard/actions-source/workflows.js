const focusTitle = () =>
  scope === 1
    ? '核对超时请求的写入结果'
    : scope === 3
      ? '检查压测环境的回放顺序'
      : scope === 7
        ? '核对本地回放的写入结果'
        : '核对超时请求的写入结果'
const nextAction = () =>
  scope === 3
    ? '检查分批恢复前的队列长度，再回放第一组请求。'
    : '使用相同的幂等键重试，核对两次返回的订单号是否一致。'
const marker = (id, c = 'blue') => `<span class="avatar bg-${c}-lt flow-icon">${svg(id, 20)}</span>`
const leaf = (id, t, d, a, color = 'blue') =>
  `<button class="work-item" data-do="${a}">${marker(id, color)}<span><strong>${t}</strong><small>${d}</small></span>${svg('chevron-right', 17)}</button>`
HOME_DESIGN
function firstWork() {
  const issued = !!data.issued,
    write =
      issued &&
      data.profile?.startsWith('contribute') &&
      (data.resources.includes(scopeId(0)) || data.resources === '全部已授权资源')
  return (
    heading('个人空间', '星河研发组 · 林青', admin() ? btn(svg('user-plus') + '邀请成员', 'invite') : '') +
    `<section class="card first-work"><div class="card-body">${marker(issued ? 'terminal-2' : 'plug')}<h2>${issued ? (write ? '在工具中保存第一条记录' : '使用令牌接入工具') : '接入你的第一个工具'}</h2><p class="text-secondary">${issued ? (write ? '还没有保存内容。' : '还没有保存内容。写入需要此空间的贡献权限。') : '还没有保存内容。可通过 CLI、Agent 或 MCP 写入。'}</p>
 ${issued ? leaf('key', esc(data.issued), esc(data.profile) + ' · 已签发，尚未确认工具连接', 'pat') : '<div class="mb-3">' + primary(svg('key') + '创建个人访问令牌', 'connectPat') + '</div>'}
 <div class="scope-ref"><div><small class="text-secondary">个人空间 ID</small><div><code>${scopeId(0)}</code></div></div>${btn(svg('copy', 16) + '复制', 'copyScope', 'btn-sm')}</div>
 ${issued ? '<div class="mt-3">' + btn('刷新空间', 'emptyRefresh') + '</div>' : ''}</div></section>`
  )
}
function resultLine(title, sub, action = '', type = 'green') {
  return `<div class="flow-result bg-${type}-lt" role="status">${svg(type === 'green' ? 'circle-check' : type === 'blue' ? 'arrow-right' : 'clock', 21)}<div class="flex-fill"><strong>${title}</strong><div class="mt-1">${sub}</div></div>${action}</div>`
}
const sourceName = (i) => (i >= 4 ? full(i) : scopes[i])
const namesLong = (ids) => ids.map(sourceName).join('、')
function inlineReview() {
  if (!canReview() || data.decision !== 'pending') return go('home', '审核状态已变化。', 'warning')
  const x = book().proposal
  popup(
    '核对' + methodName(x.family) + '候选',
    '<div class="text-secondary mb-2">' +
      scopes[scope] +
      ' · 候选 v' +
      x.version +
      '</div><h2>' +
      esc(x.value.title) +
      '</h2><p>' +
      esc(x.value.when) +
      '</p><h3>所用证据</h3>' +
      x.refs
        .map(
          (k) =>
            '<details class="fact"><summary>' +
            evidenceNames[k] +
            '</summary><p>' +
            evidenceBody(k) +
            '</p></details>',
        )
        .join(''),
  )
  pinActions(link('完整审核页', 'review') + btn('拒绝', 'decline') + primary('批准并发布', 'approve'))
}
