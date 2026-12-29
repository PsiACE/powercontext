let usageChart
function periodTotals() {
  let days = [3140, 4650, 3390, 4280, 5010, 3290, 4240].map((baseline_tokens, i) => ({
    date: '2026-12-' + (22 + i),
    baseline_tokens,
    recalled_tokens: [1960, 3020, 1940, 3080, 3520, 1990, 3110][i],
  }))
  if (page === 'usage' && ux().range !== 7)
    days = Array.from({ length: ux().range }, (_, i) => ({
      ...days[(i + 7 - (ux().range % 7)) % 7],
      date: new Date(Date.UTC(2026, 11, 29 - ux().range + i)).toISOString().slice(0, 10),
    }))
  if (scene === 'longer') days.forEach((d) => (d.recalled_tokens = d.baseline_tokens + 300))
  const total = (k) => days.reduce((n, d) => n + d[k], 0)
  const before = total('baseline_tokens'),
    after = total('recalled_tokens'),
    diff = before - after
  const number = (v) => v.toLocaleString('en-US')
  return {
    days,
    before: number(before),
    after: number(after),
    diff: number(Math.abs(diff)),
    change:
      diff === 0
        ? '持平'
        : (diff > 0 ? '减少 ' : '增加 ') + ((Math.abs(diff) * 100) / before).toFixed(1) + '%',
  }
}
function mountComparison(element) {
  const { days } = periodTotals()
  const labels = ['原始材料', '参考内容']
  const compact = element.dataset.compact === 'true'
  const singleDay = days.length === 1
  const style = getComputedStyle(document.documentElement)
  const numbers = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
  const chart = new ApexCharts(element, {
    chart: {
      type: 'bar',
      height: innerWidth < 600 ? 210 : 244,
      fontFamily: 'inherit',
      background: 'transparent',
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: { enabled: false },
      parentHeightOffset: 0,
    },
    theme: { mode: document.documentElement.dataset.bsTheme || 'light' },
    series: ['baseline_tokens', 'recalled_tokens'].map((field, index) => ({
      name: labels[index],
      data: days.map((day) =>
        singleDay ? day[field] : { x: day.date.slice(5).replace('-', '/'), y: day[field] },
      ),
    })),
    colors: [
      style.getPropertyValue('--tblr-gray-400').trim(),
      style.getPropertyValue('--tblr-primary').trim(),
    ],
    plotOptions: { bar: { columnWidth: '42%', borderRadius: 2 } },
    dataLabels: { enabled: false },
    legend: {
      show: false,
      position: 'bottom',
      markers: { width: 10, height: 10, radius: 100 },
      itemMargin: { horizontal: 8, vertical: 8 },
    },
    grid: {
      show: !compact,
      borderColor: style.getPropertyValue('--tblr-border-color').trim(),
      strokeDashArray: 4,
    },
    xaxis: {
      type: 'category',
      categories: singleDay ? days.map((day) => day.label) : [],
      tooltip: { enabled: false },
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: {
        rotate: 0,
        style: { fontSize: '11px' },
        hideOverlappingLabels: true,
        datetimeUTC: true,
        format: 'M/d',
      },
    },
    yaxis: { show: !compact, min: 0, labels: { formatter: (value) => numbers.format(value) } },
    tooltip: {
      fixed: { enabled: true, position: 'topLeft' },
      y: { formatter: (value) => `${value.toLocaleString()} tokens` },
    },
  })
  usageChart = chart
  chart.render()
}
function comparison() {
  if (scene === 'missingUsage')
    return '<div class="usage-empty"><h2>暂无可比较的记录</h2><p>这段时间没有可完整解析的原始材料。仍可查看模型报告的用量。</p></div>'
  const { before, after, change, diff } = periodTotals()
  return `<section class="pc-compare">
 <div class="comp-head"><h2>参考内容对比</h2><span>${page === 'usage' && ux().range !== 7 ? (ux().range === 1 ? '今天 · 12 月 28 日' : '近 30 天 · 11 月 29 日至 12 月 28 日') : '近 7 天 · 12 月 22 日至 28 日'}</span></div>
 <dl class="metric-line">
 <div><dt><i></i>原始材料</dt><dd>${before} <small>tokens</small></dd></div>
 <div><dt><i></i>参考内容</dt><dd>${after} <small>tokens</small></dd></div>
 <div><dt>估算变化</dt><dd>${change} <small>${diff} tokens</small></dd></div>
 </dl>
 <div class="chart-wrap"><div data-comparison-chart role="img" aria-label="每日文本规模，原始材料共 ${before}，参考内容共 ${after} tokens"></div></div>
 ${explain('估算口径', '仅比较可完整解析的原始材料和对应的参考内容。' + (scene === 'longer' ? '引用和上下文说明可能增加篇幅。' : '') + '估算值反映文本长度，无法据此推算费用。')}</section>`
}
function usagePage() {
  return (
    heading('Token 用量', label(scope)) +
    comparison() +
    `<section class="model-usage"><div class="comp-head"><h2>模型用量</h2><span>近 7 天 · 模型报告值</span></div><dl class="metric-line"><div><dt>输入</dt><dd>42,350 <small>tokens</small></dd></div><div><dt>输出</dt><dd>5,407 <small>tokens</small></dd></div><div><dt>向量</dt><dd>未报告</dd></div></dl></section>`
  )
}
function installChart() {
  const el = $('[data-comparison-chart]')
  if (!el) return
  const details = el.closest('details')
  if (!details) return mountComparison(el)
  details.ontoggle = () => {
    usageChart?.destroy()
    usageChart = null
    if (details.open && el.isConnected) mountComparison(el)
  }
}
