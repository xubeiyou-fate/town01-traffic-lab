const cameraChapters = [
  { time: 0, title: "路口近景" },
  { time: 50, title: "道路全景" },
  { time: 75, title: "车辆跟拍" },
  { time: 100, title: "路口近景" },
  { time: 150, title: "道路全景" },
  { time: 175, title: "车辆跟拍" },
];

// Each adjacent pair of linkIndex values in Town01.net.xml shares an incoming lane.
const incomingLanes = {
  26: ["1_2", "16_2", "-8_2"],
  54: ["-1_2", "25_2", "2_2"],
  87: ["6_2", "-3_2", "-24_2"],
  110: ["-2_2", "21_2", "5_2"],
  143: ["7_2", "-19_2", "-6_2"],
  171: ["-21_2", "22_2", "9_2"],
  194: ["19_2", "-12_2", "-18_2"],
  222: ["-10_2", "17_2", "-16_2"],
  255: ["24_2", "12_2", "-23_2"],
  278: ["-17_2", "-4_2", "18_2"],
  306: ["4_2", "23_2", "-22_2"],
  332: ["-25_2", "-9_2", "10_2"],
};

const signalStates = {
  g: { color: "#66e4b1", label: "绿灯" },
  y: { color: "#f8cf75", label: "黄灯" },
  r: { color: "#ff979c", label: "红灯" },
  unknown: { color: "#a0b0bc", label: "无数据" },
};

const fullscreenIcon = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" stroke-linecap="round" stroke-width="1.6"/></svg>';
const restartIcon = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="M3 4v5h5M3 9a7 7 0 1 1 1 5" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"/></svg>';
const playIcon = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="m6 3 11 7-11 7z"/></svg>';
const pauseIcon = '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3h3v14H5zM12 3h3v14h-3z"/></svg>';

function clock(seconds) {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainder = String(Math.floor(seconds % 60)).padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function createRoadPath(points) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  return path;
}

function signalAt(code, index) {
  return signalStates[code?.[index]?.toLowerCase()] ?? signalStates.unknown;
}

export function mountReplay(root, { catalog, network, reportError }) {
  root.innerHTML = `
    <section class="replay-studio" aria-label="Town01 联动回放">
      <div class="replay-toolbar">
        <label class="replay-field"><span>展示场次</span><select data-replay-run></select></label>
        <span class="replay-recorded"><i aria-hidden="true"></i>实录回放</span>
        <span class="replay-run-rtf" data-replay-rtf title="正式录制窗口内的仿真时间 / 墙钟时间"></span>
        <button class="replay-tool replay-fullscreen" type="button">${fullscreenIcon}<span>双视图全屏</span></button>
      </div>
      <div class="replay-views">
        <section class="replay-camera" aria-label="CARLA 三维场景">
          <div class="replay-view-head"><h2>CARLA 三维实录</h2><span data-replay-resolution></span></div>
          <div class="replay-video-stage">
            <video data-replay-video preload="metadata" playsinline muted aria-label="CARLA 三维交通实录"></video>
            <p class="replay-message" role="status" hidden></p>
          </div>
        </section>
        <div class="replay-playback">
          <div class="replay-transport">
            <button type="button" class="replay-play" disabled>${playIcon}<span>播放</span></button>
            <button type="button" class="replay-tool replay-restart" aria-label="返回片段开头" title="返回片段开头" disabled>${restartIcon}</button>
            <div class="replay-seek">
              <span data-replay-clock>00:00</span>
              <input type="range" min="0" max="180" step="0.05" value="0" aria-label="回放进度" disabled>
              <span data-replay-duration>03:00</span>
            </div>
            <label class="replay-rate"><span>倍速</span><select data-replay-rate><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
          </div>
          <div class="replay-chapters" aria-label="镜头章节">
            <span class="replay-chapter-label">镜头章节</span>
            <div class="replay-chapter-list">
              ${cameraChapters.map(({ time, title }) => `
                <button type="button" class="replay-chapter" data-time="${time}" disabled>
                  <span>${clock(time)}</span>${title}
                </button>`).join("")}
            </div>
          </div>
        </div>
        <section class="replay-map" aria-label="SUMO 二维路网">
          <div class="replay-view-head"><h2>SUMO 同步路网</h2><span>1 Hz 轨迹</span></div>
          <div class="replay-map-stage">
            <canvas aria-hidden="true"></canvas>
            <div class="replay-markers" aria-label="选择路口"></div>
            <span class="replay-map-key">橙色车标 · 停驶</span>
          </div>
          <div class="replay-map-controls">
            <label class="replay-field"><span>信控路口</span><select data-replay-junction></select></label>
            <button class="replay-tool replay-focus" type="button" aria-pressed="false">聚焦</button>
          </div>
          <div class="replay-phase" aria-label="当前路口进口灯态"></div>
        </section>
      </div>
      <dl class="replay-metrics" aria-label="已录制的全网交通指标">
        <div><dt>全网在场</dt><dd><strong data-replay-active>—</strong><span> 辆</span></dd></div>
        <div><dt>平均速度</dt><dd><strong data-replay-speed>—</strong><span> m/s</span></dd></div>
        <div><dt>全网停驶 / 待发</dt><dd><strong data-replay-stopped>—</strong><span> 辆</span></dd></div>
        <div><dt>二维采样时刻</dt><dd><strong data-replay-sampled>—</strong><span> s</span></dd></div>
      </dl>
    </section>`;

  const get = selector => root.querySelector(selector);
  const studio = get(".replay-studio");
  const selectRun = get("[data-replay-run]");
  const selectJunction = get("[data-replay-junction]");
  const video = get("video");
  const canvas = get("canvas");
  const context = canvas.getContext("2d");
  const markerLayer = get(".replay-markers");
  const phasePanel = get(".replay-phase");
  const status = get(".replay-message");
  const play = get(".replay-play");
  const restart = get(".replay-restart");
  const seek = get('input[type="range"]');
  const zoom = get(".replay-focus");
  const fullscreen = get(".replay-fullscreen");
  const chapterButtons = [...root.querySelectorAll("[data-time]")];
  const roadPaths = network.roads.map(road => ({
    ...road,
    path: createRoadPath(road.points),
  }));
  const roadsById = new Map(roadPaths.map(road => [road.id, road]));
  const junctions = new Map(network.junctions.map(junction => [junction.id, junction]));
  const points = network.roads.flatMap(road => road.points);
  const minX = Math.min(...points.map(point => point[0]));
  const maxX = Math.max(...points.map(point => point[0]));
  const minY = Math.min(...points.map(point => point[1]));
  const maxY = Math.max(...points.map(point => point[1]));
  const markers = new Map();
  let selectedJunction = junctions.has("278") ? "278" : network.junctions[0].id;
  let focused = false;
  let track;
  let frame;
  let phases = {};
  let lastChapter = -1;
  let request;

  function showStatus(message = "") {
    status.textContent = message;
    status.hidden = !message;
  }

  function failure(error) {
    showStatus(error.message);
    reportError?.(error);
  }

  function coordinates() {
    const { width, height } = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (width < 1 || height < 1) return;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const junction = junctions.get(selectedJunction);
    const spanX = focused ? 150 : maxX - minX;
    const spanY = focused ? 150 : maxY - minY;
    const centerX = focused ? junction.x : (minX + maxX) / 2;
    const centerY = focused ? junction.y : (minY + maxY) / 2;
    const scale = Math.max(0.01, Math.min((width - 42) / spanX, (height - 42) / spanY));
    return {
      width, height, dpr, scale,
      x: width / 2 - centerX * scale,
      y: height / 2 - centerY * scale,
    };
  }

  function draw() {
    const dimensions = coordinates();
    if (!dimensions) return;
    const { width, height, dpr, scale, x, y } = dimensions;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.translate(x, y);
    context.scale(scale, scale);
    context.lineCap = "round";
    context.lineJoin = "round";

    for (const road of roadPaths) {
      context.strokeStyle = road.internal ? "#475b61" : "#546b70";
      context.lineWidth = (road.internal ? 1.6 : 3) / scale;
      context.stroke(road.path);
    }
    const code = phases[selectedJunction];
    incomingLanes[selectedJunction]?.forEach((lane, index) => {
      const road = roadsById.get(lane);
      if (!road) return;
      context.save();
      context.globalAlpha = 0.82;
      context.strokeStyle = signalAt(code, index * 2).color;
      context.lineWidth = 3.5 / scale;
      context.stroke(road.path);
      context.restore();
    });

    for (const vehicle of frame?.vehicles ?? []) {
      const [, vehicleX, vehicleY, heading, speed, paletteIndex] = vehicle;
      const stopped = speed < 0.1;
      const length = Math.max(4.4, 3.9 / scale);
      const weight = Math.max(2, 2.25 / scale);
      const tint = track.palette[paletteIndex] || [175, 215, 219];
      context.save();
      context.translate(vehicleX, vehicleY);
      context.rotate(heading * Math.PI / 180);
      context.fillStyle = stopped ? "#ffca7e" : `rgb(${tint.join(",")})`;
      context.strokeStyle = stopped ? "#7c542c" : "#172629";
      context.lineWidth = Math.max(0.45, 0.7 / scale);
      context.fillRect(-length / 2, -weight / 2, length, weight);
      context.strokeRect(-length / 2, -weight / 2, length, weight);
      context.restore();
    }

    for (const [id, marker] of markers) {
      const junction = junctions.get(id);
      const left = x + junction.x * scale;
      const top = y + junction.y * scale;
      marker.hidden = left < 8 || top < 8 || left > width - 8 || top > height - 8;
      marker.style.left = `${left}px`;
      marker.style.top = `${top}px`;
    }
  }

  function showSample() {
    for (const [key, value] of Object.entries({
      active: frame?.active,
      speed: frame?.speed.toFixed(2),
      stopped: frame && `${frame.queue} / ${frame.pending}`,
      sampled: frame?.t.toFixed(2),
    })) {
      get(`[data-replay-${key}]`).textContent = value ?? "—";
    }
    const code = phases[selectedJunction];
    const groups = incomingLanes[selectedJunction] ?? [];
    phasePanel.replaceChildren(...groups.map((lane, index) => {
      const signal = signalAt(code, index * 2);
      const chip = document.createElement("span");
      chip.className = "replay-signal";
      chip.style.setProperty("--phase-color", signal.color);
      chip.textContent = `边 ${lane.split("_")[0]} · ${signal.label}`;
      return chip;
    }));
    draw();
  }

  function update() {
    const current = video.currentTime;
    seek.value = current;
    get("[data-replay-clock]").textContent = clock(current);
    const chapter = cameraChapters.findLastIndex(item => item.time <= current);
    if (chapter !== lastChapter) {
      lastChapter = chapter;
      chapterButtons.forEach((button, index) => {
        if (index === chapter) button.setAttribute("aria-current", "true");
        else button.removeAttribute("aria-current");
      });
    }
    if (!track) return;
    // Preserve recorded samples. Each 1 Hz state applies until its next sample.
    const index = Math.min(track.frames.length - 1, Math.floor((current + 1e-6) * track.sample_hz));
    const nextFrame = track.frames[index];
    if (frame === nextFrame) return;
    frame = nextFrame;
    phases = Object.fromEntries(frame.phase.split(";").map(record => record.split(":")));
    showSample();
  }

  function goTo(seconds) {
    try {
      video.currentTime = Math.min(Number(seek.max), Math.max(0, seconds));
      update();
    } catch (error) {
      failure(error);
    }
  }

  function setReady(ready) {
    for (const button of [play, restart, seek, ...chapterButtons]) button.disabled = !ready;
  }

  async function loadRun() {
    request?.abort();
    const pending = new AbortController();
    request = pending;
    const run = catalog.runs.find(item => item.name === selectRun.value);
    track = frame = undefined;
    phases = {};
    setReady(false);
    showSample();
    showStatus("正在读取录制场次…");
    video.pause();
    video.poster = run.poster;
    video.src = run.video;
    video.load();
    video.playbackRate = Number(get("[data-replay-rate]").value);
    get("[data-replay-resolution]").textContent = `${run.width} × ${run.height} · 20 fps`;
    get("[data-replay-rtf]").textContent = `录制 RTF ${run.rtf.toFixed(2)}`;
    seek.max = run.duration;
    get("[data-replay-duration]").textContent = clock(run.duration);
    update();
    try {
      const response = await fetch(run.trajectory, { signal: pending.signal });
      if (!response.ok) throw new Error("该场次的二维轨迹无法读取。");
      const data = await response.json();
      if (pending.signal.aborted) return;
      if (!data.frames?.length || !data.sample_hz) throw new Error("该场次没有可播放的二维轨迹。");
      track = data;
      setReady(!video.error);
      if (!video.error) showStatus();
      update();
    } catch (error) {
      if (!pending.signal.aborted) failure(error);
    }
  }

  function chooseJunction(id) {
    selectedJunction = id;
    selectJunction.value = id;
    for (const [key, marker] of markers) marker.setAttribute("aria-pressed", String(key === id));
    showSample();
  }

  for (const run of catalog.runs) selectRun.add(new Option(run.title, run.name));
  for (const junction of [...network.junctions].sort((a, b) => Number(a.id) - Number(b.id))) {
    selectJunction.add(new Option(junction.id, junction.id));
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "replay-marker";
    marker.textContent = junction.id;
    marker.setAttribute("aria-label", `路口 ${junction.id}`);
    marker.addEventListener("click", () => chooseJunction(junction.id));
    markerLayer.append(marker);
    markers.set(junction.id, marker);
  }

  chooseJunction(selectedJunction);
  selectRun.addEventListener("change", loadRun);
  selectJunction.addEventListener("change", () => chooseJunction(selectJunction.value));
  zoom.addEventListener("click", () => {
    focused = !focused;
    zoom.textContent = focused ? "全网" : "聚焦";
    zoom.setAttribute("aria-pressed", String(focused));
    draw();
  });
  play.addEventListener("click", () => {
    if (video.paused) video.play().catch(error => {
      if (error.name !== "AbortError") failure(error);
    });
    else video.pause();
  });
  restart.addEventListener("click", () => goTo(0));
  seek.addEventListener("input", () => goTo(Number(seek.value)));
  get("[data-replay-rate]").addEventListener("change", event => {
    video.playbackRate = Number(event.currentTarget.value);
  });
  for (const button of chapterButtons) {
    button.addEventListener("click", () => goTo(Number(button.dataset.time)));
  }
  video.addEventListener("play", () => { play.innerHTML = `${pauseIcon}<span>暂停</span>`; });
  video.addEventListener("pause", () => { play.innerHTML = `${playIcon}<span>播放</span>`; });
  video.addEventListener("timeupdate", update);
  video.addEventListener("seeked", update);
  video.addEventListener("error", () => {
    setReady(false);
    failure(new Error("CARLA 实录未能加载，请检查本地视频资源。"));
  });

  const background = [];
  const fullscreenLabel = fullscreen.querySelector("span");
  function setExpanded(expanded) {
    studio.classList.toggle("replay-expanded", expanded);
    fullscreenLabel.textContent = expanded ? "退出放大" : "双视图全屏";
    if (expanded) {
      studio.setAttribute("role", "dialog");
      studio.setAttribute("aria-modal", "true");
      for (let section = studio; section !== document.body; section = section.parentElement) {
        for (const sibling of section.parentElement.children) {
          if (sibling === section || sibling.inert) continue;
          sibling.inert = true;
          background.push(sibling);
        }
      }
      fullscreen.focus({preventScroll: true});
    } else {
      studio.removeAttribute("role");
      studio.removeAttribute("aria-modal");
      for (const sibling of background.splice(0)) sibling.inert = false;
    }
    draw();
  }

  fullscreen.addEventListener("click", async () => {
    if (studio.classList.contains("replay-expanded")) {
      setExpanded(false);
      return;
    }
    try {
      if (document.fullscreenElement === studio) await document.exitFullscreen();
      else await studio.requestFullscreen();
    } catch {
      if (document.fullscreenElement !== studio && !root.closest("[hidden]")) setExpanded(true);
    }
  });
  document.addEventListener("fullscreenchange", () => {
    if (!studio.classList.contains("replay-expanded")) {
      fullscreenLabel.textContent = document.fullscreenElement === studio ? "退出全屏" : "双视图全屏";
    }
    draw();
  });
  studio.addEventListener("keydown", event => {
    if (event.key === "Escape" && studio.classList.contains("replay-expanded")) {
      setExpanded(false);
      fullscreen.focus();
    }
  });
  new ResizeObserver(draw).observe(canvas);
  loadRun();

  return {
    pause() {
      video.pause();
      if (studio.classList.contains("replay-expanded")) setExpanded(false);
    },
    refresh: draw,
  };
}
