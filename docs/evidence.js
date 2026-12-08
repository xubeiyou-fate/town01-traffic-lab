function performanceChart(runs) {
  const ladder = runs.filter(run => run.resolution === "1280x720" && !run.name.endsWith("_confirm"))
    .sort((a, b) => a.target - b.target);
  const left = 100;
  const plotWidth = 326;
  const domain = 2;
  const x = value => left + value / domain * plotWidth;
  return `
    <svg class="perf-chart" viewBox="0 0 480 218" role="img" aria-labelledby="perf-title perf-desc">
      <title id="perf-title">五档车数的 720p 录制速度</title>
      <desc id="perf-desc">${ladder.map(run => `${run.target} 辆为 ${run.formal_rtf.toFixed(2)} 倍`).join("，")}。虚线为 RTF 等于 1。</desc>
      <line x1="${x(1)}" x2="${x(1)}" y1="18" y2="191" class="perf-threshold"></line>
      ${ladder.map((run, index) => {
        const y = 39 + index * 31;
        return `
          <text x="${left - 15}" y="${y + 5}" text-anchor="end">${run.target} 辆</text>
          <rect x="${left}" y="${y - 6}" width="${plotWidth}" height="12" rx="4" fill="#edf2ef"></rect>
          <rect x="${left}" y="${y - 6}" width="${x(run.formal_rtf) - left}" height="12" rx="4"
            fill="${run.formal_rtf >= 1 ? "#287d65" : "#819d98"}"></rect>
          <text x="${x(run.formal_rtf) + 9}" y="${y + 5}" class="perf-value">${run.formal_rtf.toFixed(2)}</text>`;
      }).join("")}
      <text x="${left}" y="211" text-anchor="middle">0</text>
      <text x="${x(1)}" y="211" text-anchor="middle">1.00 · 实时线</text>
      <text x="${x(2)}" y="211" text-anchor="middle">2.00</text>
    </svg>`;
}

function confirmationTable(runs) {
  const confirmation = runs.filter(run => run.target === 120 &&
    (run.name.endsWith("_confirm") || run.resolution === "1920x1080"));
  const seeds = [...new Set(confirmation.map(run => run.seed))].sort((a, b) => a - b);
  const value = (seed, resolution) => {
    const run = confirmation.find(item => item.seed === seed && item.resolution === resolution);
    return run ? run.formal_rtf.toFixed(2) : "—";
  };
  return `
    <div class="evidence-table-wrap">
      <table class="evidence-table">
        <thead><tr><th scope="col">随机种子</th><th scope="col">720p</th><th scope="col">1080p</th></tr></thead>
        <tbody>${seeds.map(seed => `<tr><th scope="row">${seed}</th>
          <td>${value(seed, "1280x720")}</td><td>${value(seed, "1920x1080")}</td></tr>`).join("")}</tbody>
      </table>
    </div>`;
}

function allRunsTable(runs) {
  return `
    <div class="evidence-table-wrap" tabindex="0" role="region" aria-label="全部录像场次">
      <table class="evidence-table">
        <thead><tr><th scope="col">场次</th><th scope="col">分辨率</th><th scope="col">在场均值</th>
          <th scope="col">正式 RTF</th><th scope="col">显存峰值</th><th scope="col">解码帧数</th><th scope="col">审计</th></tr></thead>
        <tbody>${runs.map(run => `<tr>
          <th scope="row">${run.target} 辆 · 种子 ${run.seed}${run.name.endsWith("_confirm") || run.resolution === "1920x1080" ? " · 复验" : ""}</th>
          <td>${run.resolution.replace("x", " × ")}</td><td>${run.active_mean.toFixed(1)} 辆</td>
          <td>${run.formal_rtf.toFixed(2)}</td><td>${run.gpu_peak_mb.toFixed(0)} MB</td><td>${run.decoded_frames}</td>
          <td>${run.independent_audit_pass ? "通过" : "未通过"}</td>
        </tr>`).join("")}</tbody>
      </table>
    </div>`;
}

export function mountEvidence(root, {catalog}) {
  const {gate, gpu} = catalog;
  root.innerHTML = `
    <div class="evidence-layout">
      <div class="evidence-overview">
        <article class="panel evidence-intro">
          <div class="evidence-intro-inner">
            <p class="eyebrow">公开版 · 2026 年 11 月 24 日</p>
            <h2>Town01 交通组织与信号控制技术报告</h2>
            <p>路线构造、反馈调度、约束配时和单向协调，含公式、图表与实验分析。</p>
            <a class="button" href="report/town01-report.pdf" target="_blank" rel="noopener">打开技术报告 PDF <span aria-hidden="true">↗</span></a>
          </div>
          <div class="evidence-counts">
            <div><strong>${gate.density_runs}</strong><span>密度实验</span></div>
            <div><strong>${gate.fixed_runs}</strong><span>固定需求实验</span></div>
            <div><strong>${gate.gpu_runs}</strong><span>录像实验</span></div>
          </div>
        </article>
        <article class="panel evidence-block">
          <h2>下载实验数据</h2>
          <ul class="evidence-list">
            <li><a href="data/density_runs.csv" download>密度实验逐场结果 <small>CSV</small></a></li>
            <li><a href="data/fixed_runs.csv" download>固定需求逐场结果 <small>CSV</small></a></li>
            <li><a href="data/fixed_route_groups.csv" download>正反方向与其他路线 <small>CSV</small></a></li>
            <li><a href="data/protocol.json" download>配时与需求协议 <small>JSON</small></a></li>
            <li><a href="data/experiment_gate.json" download>实验验收状态 <small>JSON</small></a></li>
            <li><a href="data/experiment-results.md" download>完整实验结果与验收 <small>Markdown</small></a></li>
          </ul>
        </article>
      </div>
      <article class="panel evidence-block">
        <h2>录像性能</h2>
        <p>RTF 为每秒墙钟时间推进的仿真秒数。这里比较正式录制窗口。</p>
        <div class="perf-layout">
          <div><h3>五档车数 · 720p 单场</h3>${performanceChart(gpu)}</div>
          <div><h3>120 辆 · 双分辨率三种子复验</h3>
            <p>三场 1080p 正式 RTF 均低于 1，演示页使用预录画面。</p>${confirmationTable(gpu)}</div>
        </div>
        <details class="evidence-runs">
          <summary>查看 ${gpu.length} 场录像的逐场记录</summary>
          ${allRunsTable(gpu)}
          <p><a href="data/gpu_runs.csv" download>下载录像性能 CSV</a></p>
        </details>
      </article>
    </div>`;
}
