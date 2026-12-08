const pages = {
  replay: {title: "联动演示", load: () => import("./replay.js").then(module => module.mountReplay)},
  routes: {title: "路线与车流", load: () => import("./results.js").then(module => module.mountRoutes)},
  timing: {title: "配时与绿波", load: () => import("./timing.js").then(module => module.mountTiming)},
  results: {title: "方案对比", load: () => import("./results.js").then(module => module.mountResults)},
  evidence: {title: "报告与数据", load: () => import("./evidence.js").then(module => module.mountEvidence)}
};

const pageLinks = document.querySelectorAll("[data-view-link]");
const errorMessage = document.getElementById("app-error");
const mounts = new Map();
let dataRequest;
let currentPage;
let navigation = 0;

async function readJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`无法读取 ${path}（HTTP ${response.status}）`);
  return response.json();
}

function reportError(error) {
  errorMessage.textContent = error instanceof Error ? error.message : String(error);
  errorMessage.hidden = false;
}

function dashboardData() {
  if (!dataRequest) {
    dataRequest = Promise.all([readJSON("data/catalog.json"), readJSON("data/network.json")])
      .then(([catalog, network]) => ({catalog, network, reportError}))
      .catch(error => {
        dataRequest = undefined;
        throw error;
      });
  }
  return dataRequest;
}

function mount(name) {
  if (!mounts.has(name)) {
    const root = document.getElementById(`${name}-root`);
    const pending = Promise.all([pages[name].load(), dashboardData()])
      .then(([render, data]) => render(root, data))
      .catch(error => {
        mounts.delete(name);
        root.querySelector(".load-note")?.remove();
        throw error;
      });
    mounts.set(name, pending);
  }
  return mounts.get(name);
}

async function navigate() {
  const fragment = location.hash.slice(1);
  if (fragment === "main") return;
  const name = fragment === "green-wave" ? "timing" :
    Object.hasOwn(pages, fragment) ? fragment : "replay";
  const revision = ++navigation;
  const previous = currentPage;
  currentPage = name;
  errorMessage.hidden = true;
  if (previous === "replay" && name !== previous) {
    mounts.get(previous)?.then(view => {
      if (currentPage !== "replay") view?.pause?.();
    }).catch(() => {});
  }
  for (const pageName of Object.keys(pages)) {
    document.getElementById(pageName).hidden = name !== pageName;
  }
  for (const link of pageLinks) {
    if (link.dataset.viewLink === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.title = `${pages[name].title} · Town01 交通实验台`;
  if (fragment !== "green-wave") {
    window.scrollTo(0, 0);
    if (previous) document.getElementById(`${name}-title`).focus({preventScroll: true});
  }

  try {
    const view = await mount(name);
    if (revision !== navigation) return;
    view?.refresh?.();
    if (fragment === "green-wave") {
      document.getElementById("green-wave")?.scrollIntoView({block: "start"});
    }
  } catch (error) {
    if (revision === navigation) reportError(error);
  }
}

window.addEventListener("hashchange", navigate);
void navigate();
