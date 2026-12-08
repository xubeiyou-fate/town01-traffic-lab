const DISPLAY_SPEED_MPS = 11.11;
const SATURATION_LIMIT = 0.95;
const MAX_CYCLE = 150;
const BASELINE_GREEN = 20;
const ROUTE_COUNT = 24;
const PLOT = { left: 90, top: 26, width: 688, height: 230 };

const mod = (value, modulus) => ((value % modulus) + modulus) % modulus;
const round = (value, digits = 2) => Number(value).toFixed(digits);
const short = (value, digits = 2) => Number(round(value, digits)).toString();

export function calculateTiming(source, protocol, designRate, minimumGreen) {
    const incoming = source.incoming;
    const flow = source.q_veh_h.map(value => value * designRate / protocol.design_rate_veh_h);
    const saturationFlow = protocol.saturation_assumption_veh_h_lane;
    const ratio = flow.map(value => value / saturationFlow);
    const totalRatio = ratio.reduce((sum, value) => sum + value, 0);
    const lost = incoming.length * (protocol.yellow_s + protocol.all_red_s);
    const minimumCycle = incoming.length * minimumGreen + lost;
    const rawCycle = totalRatio < 1 ? (1.5 * lost + 5) / (1 - totalRatio) : null;
    const start = rawCycle === null ? null : Math.max(Math.ceil(minimumCycle), Math.ceil(rawCycle));
    const inputs = { incoming, flow, saturationFlow, ratio, totalRatio, lost, minimumCycle, rawCycle, start };
    if (start === null) return { ...inputs, issue: '总流量比达到 1，Webster 初值无效。' };

    for (let cycle = start; cycle <= MAX_CYCLE; cycle++) {
        const remaining = cycle - minimumCycle;
        const greens = ratio.map(value => minimumGreen +
            remaining * (totalRatio ? value / totalRatio : 1 / incoming.length));
        const capacity = greens.map(value => saturationFlow * value / cycle);
        const saturation = flow.map((value, index) => value / capacity[index]);
        const maxSaturation = Math.max(...saturation);
        if (maxSaturation <= SATURATION_LIMIT) {
            return { ...inputs, cycle, greens, capacity, saturation, maxSaturation, remaining };
        }
    }
    return { ...inputs, issue: `在 ${MAX_CYCLE} s 搜索上限内未找到满足当前约束的周期。` };
}

function legend(items) {
    return `<div class="timing-legend">${items.map(([marker, text]) =>
        `<span><i class="${marker}" aria-hidden="true"></i>${text}</span>`).join('')}</div>`;
}

function timeline(title, greens, incoming, protocol, scale) {
    const duration = greens.reduce((sum, value) => sum + value + protocol.yellow_s + protocol.all_red_s, 0);
    const phases = greens.flatMap((green, index) => [
        ['green', green, `进口 ${incoming[index]} 绿 ${short(green)} s`, incoming[index]],
        ['yellow', protocol.yellow_s, `进口 ${incoming[index]} 黄 ${protocol.yellow_s} s`, ''],
        ['red', protocol.all_red_s, `全红 ${protocol.all_red_s} s`, ''],
    ]);
    return `<div class="timing-phase-row">
        <div class="timing-phase-label"><b>${title}</b><span>${short(duration)} s</span></div>
        <div class="timing-phase-track" role="img" aria-label="${title} ${short(duration)} 秒；${phases.map(phase => phase[2]).join('；')}">
            ${phases.map(([kind, seconds, label, name]) =>
                `<span class="timing-phase timing-${kind}" style="width:${100 * seconds / scale}%" title="${label}">${name}</span>`).join('')}
        </div>
    </div>`;
}

function timingCalculation(outlet, result, base, protocol, rate, minimumGreen, official) {
    const ordered = result.incoming;
    const baselineGreens = ordered.map(() => BASELINE_GREEN);
    const baselineCycle = ordered.length * (BASELINE_GREEN + protocol.yellow_s + protocol.all_red_s);
    const sampleIndex = 0;
    const sampleFlow = result.flow[sampleIndex];
    const sampleRouteUses = Math.round(base.q_veh_h[sampleIndex] * ROUTE_COUNT / protocol.design_rate_veh_h);
    const phaseScale = Math.max(baselineCycle, result.cycle ?? 0);
    const count = ordered.length;
    const hasPlan = Number.isFinite(result.cycle);
    const tableRows = ordered.map((name, index) => `<tr>
        <th scope="row">${name}</th><td>${round(result.flow[index])}</td><td>${round(result.ratio[index], 4)}</td>
        <td>${hasPlan ? round(result.greens[index]) : '—'}</td><td>${hasPlan ? round(result.capacity[index]) : '—'}</td>
        <td>${hasPlan ? round(result.saturation[index], 3) : '—'}</td></tr>`).join('');
    outlet.innerHTML = `
        <div class="timing-value-grid" aria-live="polite">
            <div><span>Webster 初值</span><strong>${result.rawCycle === null ? '—' : round(result.rawCycle)} <small>s</small></strong></div>
            <div><span>时间约束下界</span><strong>${short(result.minimumCycle)} <small>s</small></strong></div>
            <div class="timing-value-emphasis"><span>${official ? '正式配时周期' : '试算周期'}</span><strong>${hasPlan ? short(result.cycle) : '—'} <small>s</small></strong></div>
            <div><span>最大进口饱和度</span><strong>${hasPlan ? round(result.maxSaturation, 3) : '—'}</strong></div>
        </div>
        ${result.issue ? `<p class="timing-issue" role="status">${result.issue}</p>` : ''}
        <div class="timing-calc-grid">
            <article class="panel timing-panel">
                <h3>计算过程</h3>
                <ol class="timing-steps">
                    <li><b>按路线分配进口流率</b>
                        <span class="timing-equation">${short(rate)} × ${sampleRouteUses} / ${ROUTE_COUNT} = ${short(sampleFlow)} veh/h</span>
                        <small>以进口 ${ordered[0]} 为例，${ROUTE_COUNT} 条路线中有 ${sampleRouteUses} 条经该进口后继续通行。</small>
                    </li>
                    <li><b>求流量比与 Webster 初值</b>
                        <span class="timing-equation">y = ${short(sampleFlow)} / ${result.saturationFlow} = ${round(result.ratio[0], 4)}；Y = ${round(result.totalRatio, 4)}</span>
                        <span class="timing-equation">${result.rawCycle === null ? 'Y ≥ 1，周期公式无可用初值' : `C₀ = (1.5 × ${result.lost} + 5) / (1 − ${round(result.totalRatio, 4)}) = ${round(result.rawCycle)} s`}</span>
                    </li>
                    <li><b>检查最小绿灯与进口容量</b>
                        <span class="timing-equation">C ≥ ${count} × (${minimumGreen} + ${protocol.yellow_s} + ${protocol.all_red_s}) = ${short(result.minimumCycle)} s</span>
                        ${hasPlan ? `<span class="timing-equation">g = ${minimumGreen} + ${short(result.remaining)} × ${round(result.totalRatio ? result.ratio[0] / result.totalRatio : 1 / count, 4)} = ${short(result.greens[0])} s</span>
                        <span class="timing-equation">容量 = ${result.saturationFlow} × ${short(result.greens[0])} / ${result.cycle} = ${short(result.capacity[0])} veh/h</span>
                        <span class="timing-equation">饱和度 = ${short(sampleFlow)} / ${short(result.capacity[0])} = ${round(result.saturation[0], 3)}</span>
                        <small>从 ${result.start} s 逐秒搜索，首个各进口饱和度均不超过 ${SATURATION_LIMIT} 的周期为 ${result.cycle} s。</small>` : ''}
                    </li>
                </ol>
            </article>
            <article class="panel timing-panel">
                <h3>相位时序</h3>
                <div class="timing-timeline" aria-label="静态基线与单点配时相位对照">
                    ${timeline('静态基线', baselineGreens, ordered, protocol, phaseScale)}
                    ${hasPlan ? timeline(official ? '约束单点' : '试算方案', result.greens, ordered, protocol, phaseScale) : ''}
                    <div class="timing-axis"><span>0 s</span><span>${short(phaseScale / 2)} s</span><span>${short(phaseScale)} s</span></div>
                </div>
                ${legend([['timing-green', '绿灯 · 数字为进口边编号'], ['timing-yellow', '黄灯'], ['timing-red', '全红']])}
                <h3 class="timing-table-title">进口计算明细</h3>
                <div class="timing-table-wrap" tabindex="0" role="region" aria-label="进口配时计算明细">
                    <table><thead><tr><th scope="col">进口</th><th scope="col">流率<br>veh/h</th><th scope="col">流量比</th><th scope="col">绿灯<br>s</th><th scope="col">容量<br>veh/h</th><th scope="col">饱和度</th></tr></thead>
                    <tbody>${tableRows}</tbody></table>
                </div>
            </article>
        </div>`;
}

function getCorridor(protocol) {
    return Object.entries(protocol.coordination)
        .sort(([, first], [, second]) => first.travel_s - second.travel_s)
        .map(([id, item]) => {
            const approach = protocol.timing[id];
            const arrivalIndex = approach.incoming.indexOf(item.edge);
            const yellowRed = protocol.yellow_s + protocol.all_red_s;
            const greens = approach.y.map(ratio => protocol.green_min_s +
                (item.cycle_s - approach.lost_time_s - protocol.green_min_s * approach.incoming.length) *
                (approach.Y ? ratio / approach.Y : 1 / approach.incoming.length));
            const localStart = greens.slice(0, arrivalIndex)
                .reduce((sum, green) => sum + green + yellowRed, 0);
            return {
                id, edge: item.edge, travel: item.travel_s, distance: item.travel_s * DISPLAY_SPEED_MPS,
                start: item.desired_green_start_s, offset: item.sumo_offset_s,
                localStart, green: greens[arrivalIndex],
            };
        });
}

function corridorMap(network, corridor) {
    const roads = network.roads.filter(road => !road.internal);
    const points = roads.flatMap(road => road.points);
    const minX = Math.min(...points.map(point => point[0]));
    const minY = Math.min(...points.map(point => point[1]));
    const extentX = Math.max(...points.map(point => point[0])) - minX;
    const extentY = Math.max(...points.map(point => point[1])) - minY;
    const scale = Math.min(276 / extentX, 235 / extentY);
    const x = value => (340 - extentX * scale) / 2 + (value - minX) * scale;
    const y = value => (280 - extentY * scale) / 2 + (value - minY) * scale;
    const corridorIds = new Set(corridor.map(node => node.edge));
    const corridorJunctions = new Set(corridor.map(node => node.id));
    const paths = roads.map(road => {
        const hot = corridorIds.has(road.id.slice(0, road.id.lastIndexOf('_')));
        const polyline = `<polyline points="${road.points.map(point => `${x(point[0])},${y(point[1])}`).join(' ')}" class="${hot ? 'timing-map-route' : 'timing-map-road'}"/>`;
        return { hot, polyline };
    }).sort((a, b) => Number(a.hot) - Number(b.hot));
    return `<svg class="timing-corridor-map" viewBox="0 0 340 280" role="img" aria-label="Town01 实际路网，突出显示 255、306、171、110 四个协调路口">
        ${paths.map(path => path.polyline).join('')}
        ${network.junctions.map(node => corridorJunctions.has(node.id)
        ? `<circle cx="${x(node.x)}" cy="${y(node.y)}" r="5.5" class="timing-map-node hot" data-timing-node="${node.id}"/>
            <text x="${x(node.x) - 12}" y="${y(node.y) + 4}" text-anchor="end">${node.id}</text>`
        : `<circle cx="${x(node.x)}" cy="${y(node.y)}" r="2.4" class="timing-map-node"/>`).join('')}
    </svg>`;
}

function timeDistanceScale(corridor, cycle) {
    const { left, top, width, height } = PLOT;
    const end = cycle * 2;
    const largestDistance = corridor.at(-1).distance;
    return {
        x: time => left + time / end * width,
        y: distance => top + height - distance / largestDistance * height,
        end,
    };
}

function spaceTimeChart(corridor, cycle, bandwidth, { x, y, end }) {
    const { left, top, width, height } = PLOT;
    const ticks = Array.from({ length: 9 }, (_, index) => end * index / 8);
    const bands = [0, cycle].map(start => {
        const firstSide = corridor.map(node => `${x(start + node.travel)},${y(node.distance)}`);
        const secondSide = [...corridor].reverse().map(node => `${x(start + node.travel + bandwidth)},${y(node.distance)}`);
        return `<polygon class="timing-band" points="${[...firstSide, ...secondSide].join(' ')}"/>`;
    });
    return `<svg class="timing-space-chart" role="img" aria-label="四个路口的理论绿灯窗口和单向绿波时距图" viewBox="0 0 808 321">
        <defs><clipPath id="timing-plot-boundary"><rect x="${left - 7}" y="${top - 10}" width="${width + 14}" height="${height + 20}"/></clipPath></defs>
        ${ticks.map(tick => `<line class="timing-grid-line${tick === cycle ? ' timing-major' : ''}" x1="${x(tick)}" y1="${top}" x2="${x(tick)}" y2="${y(0)}"/>
            <text x="${x(tick)}" y="280" text-anchor="middle">${short(tick)}</text>`).join('')}
        ${corridor.map(node => `<line class="timing-grid-line" x1="${left}" y1="${y(node.distance)}" x2="${x(end)}" y2="${y(node.distance)}"/>
            <text class="timing-road-label" x="${left - 12}" y="${y(node.distance) - 3}" text-anchor="end">${node.id}</text>
            <text class="timing-distance-label" x="${left - 12}" y="${y(node.distance) + 11}" text-anchor="end">${short(node.distance, 1)} m</text>`).join('')}
        <g clip-path="url(#timing-plot-boundary)">
            ${bands.join('')}
            ${corridor.flatMap(node => [-cycle, 0, cycle].map(base => {
                const start = Math.max(0, node.start + base);
                const finish = Math.min(end, node.start + base + node.green);
                return finish > start
                    ? `<line class="timing-green-window" x1="${x(start)}" x2="${x(finish)}" y1="${y(node.distance)}" y2="${y(node.distance)}"/>`
                    : '';
            })).join('')}
            <g data-timing-observed-points></g>
            <polyline class="timing-travel-line" data-timing-travel-line/>
            ${corridor.map(node => `<circle class="timing-travel-dot" r="4.8" cy="${y(node.distance)}" data-timing-travel-dot="${node.id}"/>`).join('')}
        </g>
        <text x="${left + width / 2}" y="305" text-anchor="middle">周期参考时间（s）</text>
    </svg>`;
}

function coordinationPanel(panel, protocol, network, selectJunction) {
    const corridor = getCorridor(protocol);
    const cycle = protocol.common_cycle_s;
    const bandwidth = protocol.theoretical_single_direction_bandwidth_s;
    const scale = timeDistanceScale(corridor, cycle);
    const maxTime = Math.floor((scale.end - corridor.at(-1).travel) * 10) / 10;
    const example = corridor[1];
    const observedHtml = corridor.map(node => `<tr>
        <th scope="row"><button type="button" class="timing-junction-link" data-junction-link="${node.id}" aria-label="查看 ${node.id} 路口计算">${node.id}</button></th>
        <td>${round(node.distance)}</td><td>${round(node.travel)}</td><td>${round(node.start)}</td>
        <td>${round(node.localStart)}</td><td><strong>${round(node.offset)}</strong></td>
        <td data-timing-error="${node.id}">—</td></tr>`).join('');
    panel.innerHTML = `
        <div class="timing-section-heading">
            <div><h2>单向绿波</h2><p>${corridor.map(node => node.id).join(' → ')} · 正式方案的停止线与绿灯窗口</p></div>
            <div class="timing-wave-facts">
                <span><b>${cycle}</b> s 公共周期</span><span><b>${short(DISPLAY_SPEED_MPS)}</b> m/s 协调速度</span><span><b>${short(bandwidth)}</b> s 理论带宽</span>
            </div>
        </div>
        <div class="timing-wave-grid">
            <article class="panel timing-panel timing-space-panel">
                <h3>绿波时距图</h3>
                ${spaceTimeChart(corridor, cycle, bandwidth, scale)}
                ${legend([['timing-green', '理论绿窗'], ['timing-band-key', '可连续通过的理论窗口'], ['timing-travel-key', '示意车辆'], ['timing-observed-key', 'SUMO 灯态记录']])}
                <div class="timing-slider">
                    <label for="timing-start-time">示意车辆通过首路口的时刻 <output id="timing-start-value" for="timing-start-time"></output></label>
                    <input id="timing-start-time" type="range" min="0" max="${maxTime}" step="0.1" value="6">
                    <p class="timing-chart-summary" data-timing-wave-status></p>
                </div>
            </article>
            <article class="panel timing-panel timing-map-panel">
                <h3>协调走廊定位</h3>
                ${corridorMap(network, corridor)}
                <ol class="timing-corridor-list">${corridor.map(node =>
                    `<li data-timing-corridor-stop="${node.id}"><b>${node.id}</b><span data-timing-arrival="${node.id}"></span></li>`).join('')}</ol>
            </article>
        </div>
        <article class="panel timing-panel timing-offset-panel">
            <div class="timing-panel-heading"><h3>从传播时间到相位差</h3><span class="timing-validation" data-timing-validation>读取信号时钟记录</span></div>
            <p>累计停止线距离除以 ${DISPLAY_SPEED_MPS} m/s 得到传播时间。以 ${example.id} 路口为例，目标绿灯起点为 ${round(example.start)} s，本地绿灯起点为 ${short(example.localStart)} s，差值按 ${cycle} s 取模后，SUMO 写入值为 ${round(example.offset)} s。</p>
            <div class="timing-table-wrap" tabindex="0" role="region" aria-label="四路口相位差计算数据">
                <table><thead><tr><th scope="col">路口</th><th scope="col">累计距离 / m</th><th scope="col">传播时间 / s</th><th scope="col">目标绿灯起点 / s</th>
                    <th scope="col">本地绿灯起点 / s</th><th scope="col">SUMO 相位差 / s</th><th scope="col">绿灯起点误差 / s</th></tr></thead>
                    <tbody>${observedHtml}</tbody></table>
            </div>
            <p class="timing-footnote">时距图按设定速度推算车辆到达，交通效果以固定需求实验为准。</p>
        </article>`;

    const slider = panel.querySelector('#timing-start-time');
    const timeLabel = panel.querySelector('#timing-start-value');
    const status = panel.querySelector('[data-timing-wave-status]');
    const polyline = panel.querySelector('[data-timing-travel-line]');
    function updateVehicle() {
        const start = Number(slider.value);
        timeLabel.textContent = `${round(start, 1)} s`;
        const points = [];
        let inside = 0;
        for (const node of corridor) {
            const dot = panel.querySelector(`[data-timing-travel-dot="${node.id}"]`);
            const arrival = start + node.travel;
            const canPass = mod(arrival - node.start, cycle) < node.green;
            const x = scale.x(arrival);
            dot.setAttribute('cx', x);
            dot.classList.toggle('outside', !canPass);
            points.push(`${x},${dot.getAttribute('cy')}`);
            inside += Number(canPass);
            panel.querySelector(`[data-timing-node="${node.id}"]`).classList.toggle('outside', !canPass);
            const row = panel.querySelector(`[data-timing-corridor-stop="${node.id}"]`);
            row.classList.toggle('outside', !canPass);
            row.querySelector('[data-timing-arrival]').textContent = `${round(arrival)} s · ${canPass ? '绿窗内' : '绿窗外'}`;
        }
        polyline.setAttribute('points', points.join(' '));
        status.textContent = `按设定速度到达时，${inside} / ${corridor.length} 个路口处于绿灯窗口。`;
    }
    slider.addEventListener('input', updateVehicle);
    panel.addEventListener('click', event => {
        const link = event.target.closest('[data-junction-link]');
        if (link) selectJunction(link.dataset.junctionLink);
    });
    updateVehicle();

    async function loadValidation() {
        const badge = panel.querySelector('[data-timing-validation]');
        try {
            const response = await fetch('data/study_validation.json');
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const verification = await response.json();
            const ranges = corridor.map(node => verification.maximum_start_error_s?.[node.id]);
            const verified = verification.passed && verification.checks?.offset_clock_verified_at_0_05_s &&
                ranges.every(Number.isFinite);
            if (!verified) {
                badge.textContent = '信号时钟记录未确认';
                return;
            }
            const observed = panel.querySelector('[data-timing-observed-points]');
            observed.innerHTML = corridor.flatMap(node =>
                (verification.observed_green_starts?.[node.id] ?? [])
                    .filter(time => Number.isFinite(time) && time >= 0 && time <= scale.end)
                    .map(time => `<circle class="timing-observed-dot" cx="${scale.x(time)}" cy="${scale.y(node.distance)}" r="3">
                        <title>${node.id} 路口 · SUMO 绿灯开始 ${round(time)} s</title></circle>`))
                .join('');
            corridor.forEach((node, index) => {
                panel.querySelector(`[data-timing-error="${node.id}"]`).textContent = round(ranges[index], 3);
            });
            badge.textContent = `SUMO 最大起点误差 ${round(Math.max(...ranges))} s`;
            badge.classList.add('verified');
        } catch {
            badge.textContent = '信号时钟记录不可用';
        }
    }
    void loadValidation();
}

export function mountTiming(root, { catalog, network }) {
    const protocol = catalog.protocol;
    const defaultJunction = '255';
    const junctionIds = Object.keys(protocol.timing).sort((a, b) => Number(a) - Number(b));
    root.innerHTML = `<div class="timing-stack">
        <section class="timing-control-section" aria-label="单点配时">
            <div class="panel timing-panel timing-controls">
                <label for="timing-junction">信控路口
                    <select id="timing-junction">${junctionIds.map(id => `<option value="${id}">${id} 路口</option>`).join('')}</select>
                </label>
                <form class="timing-form" aria-label="配时参数试算">
                    <label for="timing-design-flow">设计流率（veh/h）
                        <input id="timing-design-flow" name="flow" type="number" min="0" max="10000" value="${protocol.design_rate_veh_h}" required>
                    </label>
                    <label for="timing-minimum-green">最小绿灯（s）
                        <input id="timing-minimum-green" name="green" type="number" min="1" max="45" value="${protocol.green_min_s}" required>
                    </label>
                    <button class="button timing-run" type="submit">计算配时</button>
                    <button class="button timing-reset" type="button">恢复报告参数</button>
                </form>
            </div>
            <p class="timing-mode" data-timing-mode></p>
            <div data-timing-calculation></div>
        </section>
        <section id="green-wave" aria-label="单向绿波"></section>
    </div>`;

    const select = root.querySelector('#timing-junction');
    const form = root.querySelector('.timing-form');
    const flowField = form.elements.flow;
    const greenField = form.elements.green;
    const mode = root.querySelector('[data-timing-mode]');
    const outlet = root.querySelector('[data-timing-calculation]');
    select.value = defaultJunction;
    let rate = protocol.design_rate_veh_h;
    let minimumGreen = protocol.green_min_s;
    const refreshCalculation = () => {
        const base = protocol.timing[select.value];
        const isOfficial = rate === protocol.design_rate_veh_h && minimumGreen === protocol.green_min_s;
        mode.textContent = isOfficial
            ? `正式试验参数 · 饱和流率按 ${protocol.saturation_assumption_veh_h_lane} veh/h/车道设定。`
            : '当前为模型试算，进口流率按同一路线分布缩放。下方绿波和实验结果仍使用正式试验参数。';
        timingCalculation(outlet, calculateTiming(base, protocol, rate, minimumGreen), base, protocol, rate, minimumGreen, isOfficial);
    };
    select.addEventListener('change', refreshCalculation);
    form.addEventListener('submit', event => {
        event.preventDefault();
        rate = flowField.valueAsNumber;
        minimumGreen = greenField.valueAsNumber;
        refreshCalculation();
    });
    root.querySelector('.timing-reset').addEventListener('click', () => {
        form.reset();
        rate = protocol.design_rate_veh_h;
        minimumGreen = protocol.green_min_s;
        refreshCalculation();
    });
    refreshCalculation();
    coordinationPanel(root.querySelector('#green-wave'), protocol, network, id => {
        select.value = id;
        refreshCalculation();
        select.focus({ preventScroll: true });
        select.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
}
