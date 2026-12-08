const targets = [40, 80, 120, 160, 200];
const rates = [900, 1500, 2100];
const versions = [
  {id: 'density_v1', label: 'V1 · 长路线', short: 'V1', color: '#526b91'},
  {id: 'density_balanced_v2', label: 'V2 · 有限路线', short: 'V2', color: '#08796d'},
];
const policies = [
  {id: 'static', label: '静态基线', color: '#627287'},
  {id: 'webster', label: '约束单点', color: '#365eab'},
  {id: 'coordinated', label: '单向绿波', color: '#08796d'},
];
const directions = [
  {id: 'forward_corridor', label: '正向走廊', color: '#08796d'},
  {id: 'reverse_corridor', label: '反向走廊', color: '#b84936'},
  {id: 'other_routes', label: '其他路线', color: '#526b91'},
];
const densityMetrics = {
  speed_mps: {label: '平均速度', unit: 'm/s', step: 1},
  active_mean: {label: '平均在场', unit: '辆', step: 40},
  stopped_mean: {label: '平均停驶', unit: '辆', step: 20},
};
const tripKey = 'cohort_mean_time_from_planned_departure_s_lower_bound';
const waitKey = 'completed_mean_waitingTime';
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const format = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : '—';
const signed = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${format(value)}%` : '—';
const span = values => values.length ? `${format(Math.min(...values))} 至 ${format(Math.max(...values))}` : '—';
const delta = (base, value) => 100 * (base - value) / base;
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function buttonGroup(items, current, label, data, formatLabel = value => value) {
  return `<div class="study-segment" role="group" aria-label="${label}">${items.map(value =>
    `<button type="button" data-${data}="${value}" aria-pressed="${value === current}">${formatLabel(value)}</button>`).join('')}</div>`;
}

function updateButtons(container, data, selection) {
  container.querySelectorAll(`[data-${data}]`).forEach(button => {
    button.setAttribute('aria-pressed', String(button.getAttribute(`data-${data}`) === String(selection)));
  });
}

async function fetchFile(path, type) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`无法读取 ${path}（${response.status}）`);
  return response[type]();
}

function parseCsv(text) {
  const [header, ...lines] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const names = header.split(',');
  return lines.map(line => {
    const cells = (line.match(/("(?:[^"]|"")*"|[^,]*)(,|$)/g) || []).map(cell =>
      cell.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
    return Object.fromEntries(names.map((name, index) => [name, cells[index]]));
  });
}

function densityChart(rows, selection, metric) {
  const {label, unit, step} = densityMetrics[metric];
  const max = Math.ceil(Math.max(...rows.map(row => row[metric])) / step) * step;
  const left = 48, right = 573, top = 22, bottom = 222;
  const x = target => left + 38 + (target - 40) * (right - left - 76) / 160;
  const y = value => bottom - value / max * (bottom - top);
  const groups = versions.map((version, index) => ({
    ...version,
    points: targets.map(target => {
      const runs = rows.filter(row => row.version === version.id && row.target === target)
        .sort((a, b) => a.seed - b.seed);
      return {runs, x: x(target) + (index ? 7 : -7), avg: mean(runs.map(row => row[metric]))};
    }),
  }));
  const grid = Array.from({length: Math.round(max / step) + 1}, (_, index) => index * step).map(value =>
    `<line x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}" class="study-gridline"/>
     <text x="${left - 9}" y="${y(value) + 4}" text-anchor="end">${value}</text>`).join('');
  const marks = groups.map(group => `
    <polyline points="${group.points.map(point => `${point.x},${y(point.avg)}`).join(' ')}"
      fill="none" stroke="${group.color}" stroke-width="2.4" stroke-linejoin="round"
      ${group.id === versions[0].id ? 'stroke-dasharray="6 4"' : ''}/>
    ${group.points.map(point => {
      const ys = point.runs.map(run => y(run[metric]));
      const low = Math.min(...ys), high = Math.max(...ys);
      return `<g stroke="${group.color}" fill="${group.color}">
        <path d="M${point.x - 4},${low}h8 M${point.x},${low}V${high} M${point.x - 4},${high}h8"
          fill="none" stroke-width="1.25" opacity=".68"/>
        ${point.runs.map((run, index) => `<circle cx="${point.x + (index - 1) * 4}" cy="${y(run[metric])}" r="3"
          stroke="#fff" stroke-width=".8" opacity=".72"><title>${group.short} · 种子 ${run.seed} · ${format(run[metric])} ${unit}</title></circle>`).join('')}
        ${group.id === versions[0].id
          ? `<rect x="${point.x - 3}" y="${y(point.avg) - 3}" width="6" height="6" rx="1" stroke="#fff" stroke-width="1.2">`
          : `<circle cx="${point.x}" cy="${y(point.avg)}" r="4.1" stroke="#fff" stroke-width="1.2">`}
          <title>${group.short} 均值 ${format(point.avg)} ${unit}</title>${group.id === versions[0].id ? '</rect>' : '</circle>'}
      </g>`;
    }).join('')}`).join('');
  return `<svg class="study-chart" viewBox="0 0 590 268" role="img" aria-label="V1 与 V2 的${label}对比，图下有实际结果表">
    <text x="${left}" y="12" class="study-axis-unit">${unit}</text>
    <rect x="${x(selection) - 29}" y="${top}" width="58" height="${bottom - top}" rx="5" fill="#edf5f2"/>
    ${grid}${marks}
    ${targets.map(target => `<text x="${x(target)}" y="241" text-anchor="middle"
      ${target === selection ? 'class="study-axis-selected"' : ''}>${target}</text>`).join('')}
    <text x="310" y="261" text-anchor="middle">目标在场车辆（辆）</text>
  </svg>`;
}

function routeMap(network, route) {
  const roads = network.roads.filter(road => !road.internal && road.points.length > 1);
  const points = roads.flatMap(road => road.points);
  const minX = Math.min(...points.map(point => point[0]));
  const maxX = Math.max(...points.map(point => point[0]));
  const minY = Math.min(...points.map(point => point[1]));
  const maxY = Math.max(...points.map(point => point[1]));
  const scale = Math.min(336 / (maxX - minX), 230 / (maxY - minY));
  const pos = (x, y) => [200 + (x - (maxX + minX) / 2) * scale,
    134 + (y - (maxY + minY) / 2) * scale].map(value => Number(value.toFixed(1)));
  const polygon = items => items.map(item => pos(...item).join(',')).join(' ');
  const byId = new Map(roads.map(road => [road.id, road]));
  const routeRoads = (route?.edges || []).map(edge => byId.get(`${edge}_0`)).filter(Boolean);
  const ends = routeRoads.length ? [
    {point: routeRoads[0].points[0], label: '起', className: 'study-route-origin'},
    {point: routeRoads.at(-1).points.at(-1), label: '终', className: 'study-route-destination'},
  ] : [];
  return `<svg class="study-route-map" viewBox="0 0 400 268" role="img"
    aria-label="${route ? `Town01 路网上的实际路线 ${escape(route.id)}，标有起点及终点` : 'Town01 路网'}">
    <defs>
      <pattern id="study-route-grid" width="28" height="28" patternUnits="userSpaceOnUse">
        <path d="M28 0H0V28" fill="none" stroke="#edf3f2" stroke-width="1"/>
      </pattern>
      <marker id="study-route-arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto">
        <path d="M0 0L5 2.5L0 5z" fill="#08796d"/>
      </marker>
    </defs>
    <rect width="400" height="268" rx="11" fill="#f7faf9"/>
    <rect width="400" height="268" rx="11" fill="url(#study-route-grid)"/>
    <g fill="none" stroke="#c0cdcf" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
      ${roads.map(road => `<polyline points="${polygon(road.points)}"/>`).join('')}
    </g>
    ${network.junctions.map(junction => {
      const [x, y] = pos(junction.x, junction.y);
      return `<circle cx="${x}" cy="${y}" r="2.7" fill="#71898b"><title>路口 ${junction.id}</title></circle>`;
    }).join('')}
    <g fill="none" stroke="#08796d" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      ${routeRoads.map(road => `<polyline points="${polygon(road.points)}" marker-end="url(#study-route-arrow)"/>`).join('')}
    </g>
    ${ends.map(end => {
      const [x, y] = pos(...end.point);
      return `<g class="${end.className}"><circle cx="${x}" cy="${y}" r="8.5" stroke="#fff" stroke-width="1.5"/>
        <text x="${x}" y="${y + 3.2}" text-anchor="middle" fill="#fff" font-size="9">${end.label}</text></g>`;
    }).join('')}
  </svg>`;
}

export function mountRoutes(root, {catalog, network, reportError}) {
  const rows = catalog.density.slice().sort((a, b) =>
    a.target - b.target || b.version.localeCompare(a.version) || a.seed - b.seed);
  let target = 120;
  let metric = 'speed_mps';
  let routeToken = 0;
  let allRows = false;
  let routeList = [];
  const routeCache = new Map();
  const $ = selector => root.querySelector(selector);
  root.innerHTML = `<div class="study-density-controls">
    <div class="study-controls-group"><span>目标在场车辆</span>${buttonGroup(targets, target, '目标在场车辆', 'study-target', value => `${value} 辆`)}</div>
    <div class="study-controls-group"><span>比较指标</span>${buttonGroup(Object.keys(densityMetrics), metric, '路线比较指标', 'study-metric', key => densityMetrics[key].label)}</div>
  </div>
  <div class="study-route-grid">
    <article class="panel study-panel">
      <div class="study-panel-head"><div><h2 data-study-density-title></h2><p>五档规模 · 两种路线方案 · 每种条件三个种子</p></div></div>
      <div class="study-legend">${versions.map(v => `<span><i style="--series:${v.color}"></i>${v.label}</span>`).join('')}</div>
      <div data-study-density-chart></div>
      <p class="study-caption">折线为均值，圆点为单次运行，误差线为最小值至最大值。</p>
      <div class="study-density-summary" data-study-density-summary></div>
    </article>
    <article class="panel study-panel">
      <div class="study-panel-head"><div><h2>路线如何穿过 Town01</h2><p>选取该车数与种子下保存的原始路线</p></div></div>
      <div class="study-route-controls">
        <label>路线方案 <select data-study-version>${versions.map(v =>
          `<option value="${v.id}" ${v.short === 'V2' ? 'selected' : ''}>${v.short}</option>`).join('')}</select></label>
        <label>随机种子 <select data-study-route-seed>${catalog.protocol.seeds.map(seed =>
          `<option value="${seed}">${seed}</option>`).join('')}</select></label>
        <label>路线 <select data-study-route disabled><option>正在读取</option></select></label>
      </div>
      <div data-study-route-map>${routeMap(network)}</div>
      <p class="study-route-meta" data-study-route-meta aria-live="polite"></p>
      <p class="study-caption" data-study-route-rule></p>
    </article>
  </div>
  <article class="panel study-panel study-table-panel">
    <div class="study-panel-head"><div><h2>密度实验逐场记录</h2><p data-study-density-scope></p></div>
       <button type="button" class="study-secondary" data-study-all aria-expanded="false">查看全部 30 场</button></div>
    <div class="study-scroll"><table class="study-table">
      <thead><tr><th scope="col">路线</th><th scope="col">目标（辆）</th><th scope="col">种子</th><th scope="col">在场均值（辆）</th>
       <th scope="col">均速（m/s）</th><th scope="col">停驶均值（辆）</th><th scope="col">到达数</th><th scope="col">流动性筛查</th></tr></thead>
      <tbody data-study-density-table></tbody>
    </table></div>
    <p class="study-caption">流动性筛查要求均速至少 2 m/s、停驶占比低于 80%、有车辆到达。</p>
  </article>`;

  function renderTable() {
    const selection = allRows ? rows : rows.filter(row => row.target === target);
    $('[data-study-density-scope]').textContent = allRows ? '显示两种路线方案的全部 30 场' : `显示 ${target} 辆档的六场原始记录`;
    $('[data-study-density-table]').innerHTML = selection.map(row => {
      const version = versions.find(v => v.id === row.version);
      return `<tr><th scope="row">${version.short}</th><td>${row.target}</td><td>${row.seed}</td>
        <td>${format(row.active_mean)}</td><td>${format(row.speed_mps)}</td><td>${format(row.stopped_mean)}</td>
        <td>${row.arrivals}</td><td class="${row.flow_screen_pass ? 'study-gain' : 'study-loss'}">${row.flow_screen_pass ? '通过' : '未通过'}</td></tr>`;
    }).join('');
  }

  function renderDensity() {
    const {label, unit} = densityMetrics[metric];
    $('[data-study-density-title]').textContent = `${label}随车辆规模的变化`;
    $('[data-study-density-chart]').innerHTML = densityChart(rows, target, metric);
    $('[data-study-density-summary]').innerHTML = versions.map(version => {
      const group = rows.filter(row => row.target === target && row.version === version.id);
      const values = group.map(row => row[metric]);
      return `<div style="--series:${version.color}"><span>${version.short} · ${target} 辆档</span>
        <strong>${format(mean(values))} <small>${unit}</small></strong>
        <span>种子范围 ${span(values)} · 筛查 ${group.filter(row => row.flow_screen_pass).length}/${group.length}</span></div>`;
    }).join('');
    renderTable();
  }

  function showRoute() {
    const route = routeList[Number($('[data-study-route]').value)];
    $('[data-study-route-map]').innerHTML = routeMap(network, route);
    $('[data-study-route-meta]').textContent = route
      ? `${routeList.length} 条保存路线 · 当前 ${format(route.length_m, 0)} m，${route.edges.length} 个路段`
      : '';
  }

  async function loadRoutes() {
    const ticket = ++routeToken;
    const version = $('[data-study-version]').value;
    const seed = Number($('[data-study-route-seed]').value);
    const list = $('[data-study-route]');
    const meta = $('[data-study-route-meta]');
    const path = `data/routes/${version}/target_${target}_seed_${seed}/routes.json`;
    routeList = [];
    list.disabled = true;
    list.innerHTML = '<option>正在读取</option>';
    $('[data-study-route-map]').innerHTML = routeMap(network);
    meta.textContent = '正在读取场次路线…';
    $('[data-study-route-rule]').textContent = version === versions[0].id
      ? 'V1 从合法后继中随机延伸，已访问路段的权重随访问次数递减，路径累计至少约 1.6 km。'
      : 'V2 从 550–1200 m 的最短路径候选中剔除路口重访，再按起点、终点和路段使用次数评分。';
    try {
      if (!routeCache.has(path)) routeCache.set(path, await fetchFile(path, 'json'));
      if (ticket !== routeToken) return;
      routeList = routeCache.get(path);
      if (!routeList.length) throw new Error('本场次没有路线记录。');
      list.innerHTML = routeList.map((route, index) =>
        `<option value="${index}">${String(index + 1).padStart(2, '0')} · ${format(route.length_m, 0)} m</option>`).join('');
      list.disabled = false;
      showRoute();
    } catch (error) {
      if (ticket !== routeToken) return;
      list.innerHTML = '<option>读取失败</option>';
      meta.textContent = error.message;
      reportError?.(error);
    }
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-study-target')) {
      target = Number(button.dataset.studyTarget);
      updateButtons(root, 'study-target', target);
      renderDensity();
      loadRoutes();
    }
    if (button.hasAttribute('data-study-metric')) {
      metric = button.dataset.studyMetric;
      updateButtons(root, 'study-metric', metric);
      renderDensity();
    }
    if (button.hasAttribute('data-study-all')) {
      allRows = !allRows;
      button.textContent = allRows ? '仅看当前档位' : '查看全部 30 场';
      button.setAttribute('aria-expanded', String(allRows));
      renderTable();
    }
  });
  $('[data-study-version]').addEventListener('change', loadRoutes);
  $('[data-study-route-seed]').addEventListener('change', loadRoutes);
  $('[data-study-route]').addEventListener('change', showRoute);
  renderDensity();
  loadRoutes();
}

function chartRail(items, domain, suffix, labels, {paired = false} = {}) {
  const [min, max] = domain;
  const x = value => 140 + (value - min) / (max - min) * 337;
  const height = 63 + items.length * 40;
  const zero = x(0);
  const textValue = value => paired ? signed(value) : `${format(value)} s`;
  const description = items.map(item => `${item.label} ${textValue(item.average ?? mean(item.values))}`).join('，');
  return `<svg class="study-chart study-rail-chart" viewBox="0 0 530 ${height}" role="img" aria-label="${labels.title}。${description}">
    ${labels.ticks.map(tick => `<line x1="${x(tick)}" y1="12" x2="${x(tick)}" y2="${height - 34}"
      class="${tick ? 'study-gridline' : 'study-zeroline'}"/><text x="${x(tick)}" y="${height - 17}" text-anchor="middle">${tick}${suffix}</text>`).join('')}
    ${items.map((item, index) => {
      const y = 26 + index * 40;
      const minValue = Math.min(...item.values), maxValue = Math.max(...item.values);
      const avg = item.average ?? mean(item.values);
      const label = textValue(avg);
      return `<g><text x="0" y="${y + 5}" class="study-series-label">${item.label}</text>
        <rect x="${Math.min(zero, x(avg))}" y="${y - 9}" width="${Math.max(.7, Math.abs(x(avg) - zero))}" height="18" rx="4"
          fill="${item.color}" opacity="${paired ? '.22' : '.83'}"/>
        ${paired ? `<path d="M${x(minValue)},${y}H${x(maxValue)} M${x(minValue)},${y - 5}v10 M${x(maxValue)},${y - 5}v10"
          fill="none" stroke="${item.color}" stroke-width="1.4"/>` : ''}
        ${item.values.map((value, i) => `<circle cx="${x(value)}" cy="${y + (i - 1) * 4}" r="3.1" fill="${item.color}" stroke="#fff" stroke-width="1">
           <title>种子 ${item.seeds[i]} · ${paired ? signed(value) : `${format(value)} 秒`}</title></circle>`).join('')}
        <text x="529" y="${y + 4.5}" text-anchor="end" class="study-value-label" style="color:${item.color}">${label}</text>
      </g>`;
    }).join('')}
  </svg>`;
}

function paired(records, seeds, comparator, policy, field) {
  return seeds.map(seed => {
    const base = records.find(row => Number(row.seed) === seed && row.policy === comparator);
    const trial = records.find(row => Number(row.seed) === seed && row.policy === policy);
    if (!base || !trial || !(Number(base[field]) > 0) || !Number.isFinite(Number(trial[field]))) {
      throw new Error(`缺少 ${seed} 号种子下的 ${comparator} 与 ${policy} 配对结果。`);
    }
    return delta(Number(base[field]), Number(trial[field]));
  });
}

export function mountResults(root, {catalog, reportError}) {
  let rate = 1500;
  let measure = 'trip';
  let runs;
  let loadError;
  const seeds = catalog.protocol.seeds;
  const $ = selector => root.querySelector(selector);
  root.innerHTML = `<div class="study-results-controls">
    <div class="study-controls-group"><span>固定设计需求</span>${buttonGroup(rates, rate, '固定需求', 'study-rate', value => `${value} veh/h`)}</div>
    <p data-study-experiment-context aria-live="polite"></p>
  </div>
  <div class="study-policy-grid" data-study-policy-grid></div>
  <div class="study-outcome-grid">
    <article class="panel study-panel">
      <div class="study-panel-head"><div><h2>三种控制方案</h2><p>同一批计划车辆，逐种子比较</p></div></div>
      ${buttonGroup(['trip', 'wait'], measure, '行程指标', 'study-measure', value => value === 'trip' ? '总行程时间' : '等待时间')}
      <div data-study-time-plot></div>
      <p class="study-caption" data-study-time-caption></p>
    </article>
    <article class="panel study-panel">
      <div class="study-panel-head"><div><h2>单向绿波的收益与代价</h2><p>相对约束单点的行程时间改善</p></div></div>
      <div data-study-direction-plot></div>
      <p class="study-caption">负值表示用时增加。点为各配对种子，短线表示最小值至最大值。</p>
      <div class="study-direction-detail" data-study-direction-detail></div>
    </article>
  </div>
  <article class="panel study-panel study-table-panel">
    <div class="study-panel-head"><div><h2>配对改善怎么计算</h2><p>每个种子独立计算 (静态用时 − 方案用时) ÷ 静态用时，再对三个改善率取均值。</p></div></div>
    <div class="study-paired-grid">
      <div data-study-paired-plot></div>
      <div class="study-scroll"><table class="study-table">
        <thead><tr><th scope="col">随机种子</th><th scope="col">静态（s）</th><th scope="col">单点（s）</th><th scope="col">协调（s）</th>
          <th scope="col">单点改善</th><th scope="col">协调改善</th></tr></thead>
        <tbody data-study-paired-table></tbody>
      </table></div>
    </div>
  </article>`;

  function render() {
    const aggregate = catalog.fixed.aggregate.filter(row => row.rate === rate);
    const records = runs?.filter(row => Number(row.rate) === rate);
    const demand = catalog.protocol.demand_files.find(row => row.rate === rate);
    let pairedValues = {};
    if (records) {
      pairedValues = Object.fromEntries(policies.slice(1).map(policy =>
        [policy.id, paired(records, seeds, 'static', policy.id, tripKey)]));
    }
    $('[data-study-experiment-context]').textContent =
      `${demand.planned} 辆计划车辆 · 三种方案使用同一份出发计划`;
    $('[data-study-policy-grid]').innerHTML = policies.map(policy => {
      const row = aggregate.find(item => item.policy === policy.id);
      const values = pairedValues[policy.id];
      const tag = policy.id === 'static'
        ? '<span class="study-reference">基线参照</span>'
        : values
          ? `<span class="study-effect ${mean(values) >= 0 ? 'study-gain' : 'study-loss'}">${signed(mean(values))} <span>配对改善</span></span>`
          : '';
      return `<article class="panel study-policy" style="--series:${policy.color}">
        <h2><i></i>${policy.label}</h2><strong>${format(row.time_mean_s)} <small>s</small></strong>
        <span class="study-policy-metric">平均总行程时间</span>
        <div class="study-policy-foot">${tag}<span>等待 ${format(row.waiting_mean_s)} s</span></div>
      </article>`;
    }).join('');
    const timingField = measure === 'trip' ? tripKey : waitKey;
    const aggregateField = measure === 'trip' ? 'time_mean_s' : 'waiting_mean_s';
    const bound = measure === 'trip' ? 180 : 80;
    const ticks = measure === 'trip' ? [0, 45, 90, 135, 180] : [0, 20, 40, 60, 80];
    const comparison = policies.map(policy => ({
      ...policy,
      seeds,
      average: aggregate.find(row => row.policy === policy.id)[aggregateField],
      values: records ? seeds.map(seed =>
        Number(records.find(row => Number(row.seed) === seed && row.policy === policy.id)[timingField])) : [],
    }));
    $('[data-study-time-plot]').innerHTML = chartRail(comparison, [0, bound], ' s',
      {title: measure === 'trip' ? '三种控制下的平均总行程时间' : '三种控制下的平均等待时间', ticks});
    $('[data-study-time-caption]').textContent = measure === 'trip'
      ? '总行程时间从计划出发算至到达，包含车辆插入前的待发时间。'
      : '等待时间取 SUMO 行程记录中的车辆等待时间。';
    const groups = directions.map(direction => {
      const values = catalog.fixed.route_groups.filter(row => row.rate === rate && row.group === direction.id);
      return {
        ...direction,
        seeds,
        values: paired(values, seeds, 'webster', 'coordinated', 'mean_total_time_s'),
        single: mean(values.filter(row => row.policy === 'webster').map(row => row.mean_total_time_s)),
        coordinated: mean(values.filter(row => row.policy === 'coordinated').map(row => row.mean_total_time_s)),
      };
    });
    $('[data-study-direction-plot]').innerHTML = chartRail(groups, [-45, 35], '%',
      {title: '正向、反向及其他路线的配对行程时间改善', ticks: [-40, -20, 0, 20]}, {paired: true});
    $('[data-study-direction-detail]').innerHTML = groups.map(group =>
      `<div><span>${group.label}</span><strong>${format(group.single)} → ${format(group.coordinated)} s</strong></div>`).join('');
    $('[data-study-paired-plot]').innerHTML = records
      ? chartRail(policies.slice(1).map(policy => ({...policy, seeds, values: pairedValues[policy.id]})), [0, 14], '%',
        {title: '约束单点和单向绿波相对静态基线的配对改善', ticks: [0, 4, 8, 12]}, {paired: true})
      : '';
    $('[data-study-paired-table]').innerHTML = records
      ? `${seeds.map((seed, index) => {
        const values = policies.map(policy => Number(records.find(row =>
          Number(row.seed) === seed && row.policy === policy.id)[tripKey]));
        return `<tr><th scope="row">${seed}</th>${values.map(value => `<td>${format(value)}</td>`).join('')}
          <td class="${pairedValues.webster[index] >= 0 ? 'study-gain' : 'study-loss'}">${signed(pairedValues.webster[index])}</td>
          <td class="${pairedValues.coordinated[index] >= 0 ? 'study-gain' : 'study-loss'}">${signed(pairedValues.coordinated[index])}</td></tr>`;
      }).join('')}
      <tr class="study-table-total"><th scope="row">种子均值</th>
        ${policies.map(policy => `<td>${format(aggregate.find(row => row.policy === policy.id).time_mean_s)}</td>`).join('')}
        <td>${signed(mean(pairedValues.webster))}</td><td>${signed(mean(pairedValues.coordinated))}</td></tr>`
      : `<tr><td colspan="6" aria-live="polite">${loadError ? escape(loadError.message) : '正在读取逐场结果…'}</td></tr>`;
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-study-rate')) {
      rate = Number(button.dataset.studyRate);
      updateButtons(root, 'study-rate', rate);
      render();
    }
    if (button.hasAttribute('data-study-measure')) {
      measure = button.dataset.studyMeasure;
      updateButtons(root, 'study-measure', measure);
      render();
    }
  });
  render();
  fetchFile('data/fixed_runs.csv', 'text').then(text => {
    const records = parseCsv(text);
    for (const demand of rates) {
      const subset = records.filter(row => Number(row.rate) === demand);
      for (const seed of seeds) {
        const sameSeed = subset.filter(row => Number(row.seed) === seed);
        if (sameSeed.length !== policies.length || !sameSeed[0].demand_sha256
            || new Set(sameSeed.map(row => row.demand_sha256)).size !== 1) {
          throw new Error(`无法核对 ${demand} veh/h、种子 ${seed} 的共同需求。`);
        }
      }
      for (const policy of policies) {
        const samePolicy = subset.filter(row => row.policy === policy.id);
        if (samePolicy.length !== seeds.length || samePolicy.some(row =>
          !Number.isFinite(Number(row[tripKey])) || !Number.isFinite(Number(row[waitKey])))) {
          throw new Error(`无法读取 ${demand} veh/h 的 ${policy.label} 数据。`);
        }
      }
    }
    runs = records;
    render();
  }).catch(error => {
    runs = undefined;
    loadError = error;
    render();
    reportError?.(error);
  });
}
