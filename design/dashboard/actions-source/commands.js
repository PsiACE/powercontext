function uxAction(key, arg, extra) {
  const u = ux()
  switch (key) {
    case 'filter':
      u[arg] = $('#ux-' + arg).value.trim()
      u.page = {}
      return go(page)
    case 'prev':
    case 'next':
      u.page[arg] = (u.page[arg] || 0) + (key === 'next' ? 1 : -1)
      go(page)
      if (arg.startsWith('rev')) $('.ux-history').open = true
      return
    case 'read':
      u[arg] = +extra
      u.selected[arg] = 0
      return go(arg === 'topic' ? 'topicDoc' : 'handoff')
    case 'download':
      return uxExport()
    case 'memory':
      data.focusNote = +arg
      data.queryNote = ''
      data.noteSearch = null
      u.life = '有效'
      u.noteRev = 0
      return go('detail')
    case 'version':
      u.selected[arg] = +extra
      return go(
        { topic: 'topicDoc', profile: 'profile', handoff: 'handoff', prompt: 'prompts', experience: 'story' }[
          arg
        ],
      )
    case 'compare':
    case 'restore': {
      const { v, head, rev, rows } = uxVersion(arg),
        restore = key === 'restore'
      const text = (r) => uxText(r.body + '\n\n' + r.extra)
      u.restoreHead = head
      return popup(
        restore ? '恢复修订 ' + rev + '？' : '对比修订',
        restore
          ? hint(
              '将保存为修订 ' +
                (head + 1) +
                '，当前和历史版本都会保留。' +
                (arg === 'handoff' ? '请重新核对当时的下一步是否适用。' : ''),
            ) + input('恢复原因', 'ux-why')
          : uxFold('修订 ' + rev, '所选版本', text(v), true) +
              uxFold('修订 ' + head, '当前', text(rows.at(-1)), true),
        restore ? '确认恢复' : '',
        'ux:commit:' + arg,
        false,
        true,
      )
    }
    case 'commit': {
      const { v, head, rev, rows } = uxVersion(arg)
      if (!uxCanRestore(arg) || head !== u.restoreHead)
        return go(page, '权限或当前修订已变化，请重新核对。', 'warning')
      if (!$('#ux-why').value.trim()) return fail('请填写恢复原因。')
      rows.push({ ...v, from: rev, reason: $('#ux-why').value.trim() })
      u.selected[arg] = 0
      u.page['rev' + arg] = 0
      return go(page, '已保存为修订 ' + rows.length + '。')
    }
    case 'promptRef':
      return popup(
        '生成时使用的提示词',
        row('修订 ' + arg, uxStore('prompt')[arg - 1].extra) + uxText(uxStore('prompt')[arg - 1].body),
      )
    case 'prompt':
      return uxEditPrompt()
    case 'savePrompt':
      return uxSavePrompt()
    case 'discard':
      delete u.promptDraft
      delete u.draftMode
      return go('prompts')
    case 'generateProfile':
      return popup(
        '生成画像？',
        row(scopes[scope], '将使用当前提示词和可处理的资料。') + hint('本次生成可能产生模型用量。'),
        '生成画像',
        'ux:buildProfile',
      )
    case 'buildProfile':
      return uxGenerate()
    case 'change':
      u.change = arg
      return go('inspectChange')
    case 'approve':
      return popup(
        u.change === 'tag' ? '批准标签调整？' : '批准画像？',
        u.change === 'tag' ? '新增「回放」，移除「临时」，保留「压测」。' : '批准后将保存新的画像修订。',
        '确认批准',
        'ux:confirm',
      )
    case 'reject':
      return popup('拒绝候选？', uxArea('拒绝原因', 'ux-reason', '', 3), '拒绝', 'ux:refuse', true)
    case 'confirm':
    case 'refuse':
      return uxDecideChange(key === 'confirm')
    case 'currentReview':
      data.justDecided = true
      return go('review')
    case 'edit':
      return uxEditCandidate()
    case 'saveEdit':
      return uxSaveCandidate()
    case 'newest':
      delete u.revised
      return go('review')
    case 'job':
      u.run = +arg
      return go('runDoc')
    case 'jobReview': {
      const i = book().runs.findIndex(([x]) => x.runId === 'run_730')
      return i < 0 ? go('review') : act('openProposal:' + i)
    }
    case 'refs':
    case 'source':
      return uxSource(Number(arg), key === 'refs')
    case 'progress':
      return uxProgress()
    case 'outcomes':
      return uxOutcomes()
    case 'block':
      return popup(
        '主题记忆处理受阻',
        row('尝试次数已达上限', '阻塞记录 B-17 · 上一次模型调用超时。') +
          hint('确认模型服务已恢复，再重试这一次处理。'),
        canWrite() && u.blocked ? '重试处理' : '',
        'ux:retry',
      )
    case 'retry':
      if (!u.blocked || !canWrite()) return close()
      u.blocked = false
      u.queued = true
      return go('records', '重试已受理，等待后台处理。')
    case 'plugin':
      return go('pluginDoc')
    case 'reloadPlugin':
      u.pluginRestored = true
      return go(page)
    case 'pickSession':
      return popup('选择工作台会话', row('订单重试排查', '订单服务 · 已关联', uxBtn('选择', 'pick')))
    case 'pick':
      scene = 'bridgeSession'
      scope = 1
      return go('bridge')
    case 'launch':
      if (scene === 'bridgeSession' && scope === 1 && canRead()) return go('home')
      return go('bridge')
    case 'prefs':
      return uxSettings()
    case 'savePrefs':
      dark = $('#ux-theme').selectedIndex === 1
      document.documentElement.dataset.bsTheme = dark ? 'dark' : 'light'
      data.en = !!$('#ux-language').selectedIndex
      return go(page)
    case 'guideLang':
      data.en = !data.en
      return go(page)
    case 'scopePage':
      return popup(
        '空间列表已变化',
        '翻页位置已失效。重新加载后保留搜索词，不自动切换空间。',
        '重新查找',
        'ux:lookup',
      )
    case 'lookup':
      close()
      switcher()
      $('#scope-find').value = '回归验证'
      $('#scope-find').dispatchEvent(new Event('input'))
      return
    case 'retryMethods':
      u.recovered = true
      chooseKind('experience')
      book().q = '回放'
      return go('methods')
    case 'moreBatch':
      $('#ux-batch').hidden = false
      $('[data-do="ux:moreBatch"]').remove()
      return
    case 'instruction':
      return popup(
        '回放环境检查',
        hint('历史技能 · 修订 1') +
          uxText('1. 确认回放使用独立环境。\n2. 核对样本来源和队列水位。\n3. 完成后记录批次编号。') +
          (scene === 'longInstruction'
            ? uxFold(
                '查看详细步骤',
                '长文',
                Array.from({ length: 12 }, (_, i) =>
                  row('批次 ' + (i + 1), '核对每批写入结果与重试次数，发现重复时暂停后续请求。'),
                ).join(''),
                true,
              ) + hint('服务端仅返回了部分正文。')
            : ''),
        '',
        '',
        false,
        true,
      )
    case 'noteHistory':
      u.noteRev = +arg
      return go('detail')
    case 'notePage':
      u.noteRev = 0
      u.notesOffset = +arg
      data.focusNote = +arg
      return go('notes')
  }
}
