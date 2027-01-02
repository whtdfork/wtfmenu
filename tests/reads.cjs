const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
(async () => {
  const nodes = {},
    requests = [],
    reads = [];
  const document = {
    getElementById: (id) =>
      (nodes[id] ??= {
        style: { display: "none" },
        addEventListener(type, fn) {
          this[type] = fn;
        },
      }),
    addEventListener() {},
  };
  const context = vm.createContext({
    document,
    window: { addEventListener() {} },
    db: {},
    doc: (_, name) => name,
    collection: (_, name) => name,
    where() {},
    query: (...args) => args,
    limit: (n) => n,
    orderBy: () => null,
    startAfter: (r) => r.id,
    getDoc: async (path) => {
      reads.push(path);
      return { exists: () => false };
    },
    getDocs: async ([path, ...params]) => {
      if (path === "moments") return { size: 0 };
      requests.push(params);
      const size = requests.length === 1 ? 100 : 5;
      return {
        size,
        docs: Array.from({ length: size }, (_, id) => ({
          id,
          data: () => ({ eventType: "MENU_OPEN" }),
        })),
      };
    },
    renderDashboard() {},
    currentSiteSettings: {},
    Timestamp: { fromDate: (d) => ({ toDate: () => d }) },
  });
  const js = fs.readFileSync("js/admin.js", "utf8");
  vm.runInContext(
    js.slice(
      js.indexOf("function analyticsText"),
      js.indexOf("function clearElement"),
    ) + "\nasync function loadCustomerEventsStats(){}",
    context,
  );
  assert.equal(context.analyticsText("<b>&"), "&lt;b&gt;&amp;");
  await context.refreshDashboard();
  assert.deepEqual(requests, []);
  const load = nodes.loadEvents;
  await Promise.all([load.onclick(), load.onclick()]);
  assert.equal(requests.length, 1);
  assert.match(nodes.eventProgress.textContent, /partial/);
  await nodes.showDetailedBtn.click();
  await nodes.showDetailedBtn.click();
  assert.equal(requests.length, 1);
  await load.onclick();
  assert.deepEqual(requests, [
    [null, 100],
    [null, 99, 100],
  ]);
  assert.equal(load.hidden, true);
  const src = fs.readFileSync("js/menu-loader.js", "utf8");
  context.menuContainer = {};
  context.onSnapshot = (path) => reads.push(path);
  vm.runInContext(
    src.slice(
      src.indexOf("async function syncOfferBanner"),
      src.indexOf("function applyZoom"),
    ) +
      src.slice(
        src.indexOf("function listenForMenuUpdates"),
        src.indexOf("const fallbackTimer"),
      ),
    context,
  );
  await context.syncOfferBanner();
  context.listenForMenuUpdates();
  assert.deepEqual(reads, ["menu", "settings", "menu"]);
  console.log(
    "Dashboard event queries 0 on open, 1 per page, 0 extra for details. Menu settings read and menu subscription checked.",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
