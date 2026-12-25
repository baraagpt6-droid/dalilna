const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const offline = require("../offline-data");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const features = fs.readFileSync(path.join(root, "features-2.1.js"), "utf8");
const savedHub = fs.readFileSync(path.join(root, "v3.0.0.js"), "utf8");
const packageJson = require("../package.json");
const catalogManifest = require("../regional-catalog/manifest.json");

test("offline cache policy includes public read-only directory, marketplace and exchange data only", () => {
  const allowed = [
    ["https://dalilna-live.onrender.com/api/places/search?q=صيدلية", "GET"],
    ["https://dalilna-live.onrender.com/api/places/photos?q=صيدلية", "GET"],
    ["https://dalilna-live.onrender.com/api/marketplace/listings?limit=24", "GET"],
    ["https://dalilna-live.onrender.com/api/marketplace/counts", "GET"],
    ["https://dalilna-live.onrender.com/api/marketplace/status", "GET"],
    ["https://dalilna-live.onrender.com/api/jobs?country=YE&limit=60", "GET"],
    ["https://dalilna-live.onrender.com/api/jobs/candidates?country=Yemen", "GET"],
    ["https://ye-rial.com/api/v1/current/", "GET"]
  ];
  for (const [url, method] of allowed) {
    assert.ok(offline.cachePolicyForRequest(url, method, {}), url);
  }
  assert.equal(offline.cachePolicyForRequest("https://dalilna-live.onrender.com/api/marketplace/listings", "POST", {}), null);
  assert.equal(offline.cachePolicyForRequest("https://dalilna-live.onrender.com/api/admin/review", "GET", {}), null);
  assert.equal(offline.cachePolicyForRequest("https://dalilna-live.onrender.com/api/marketplace/listings", "GET", {"X-Admin-Token":"secret"}), null);
  assert.equal(offline.cachePolicyForRequest("https://dalilna-live.onrender.com/api/marketplace/listings", "GET", {}, "include"), null);
  assert.equal(offline.cachePolicyForRequest("https://dalilna-live.onrender.com/api/account/profile", "GET", {}), null);
  assert.equal(offline.cachePolicyForRequest("https://example.com/api/places/search", "GET", {}), null);
});

test("public jobs GET requests use the offline cache while write requests stay network-only", () => {
  assert.match(features, /method===\"GET\"&&window\.DalilnaOffline\?\.fetchWithCache/);
  assert.match(features, /:fetch\(apiUrl,apiOptions\)/);
  assert.equal(offline.cachePolicyForRequest("https://dalilna-live.onrender.com/api/jobs/candidates", "POST", {}), null);
});

test("saved public marketplace records use the offline cache when restored from favourites", () => {
  assert.match(savedHub, /window\.DalilnaOffline\?\.fetchWithCache/);
  assert.match(savedHub, /:fetch\(url,options\)/);
  assert.ok(sw.includes("./v3.0.0.js?v=3.1.0-profile-identity1"));
});

test("offline GET misses return local empty snapshots without trying the network", async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: false } });
  globalThis.fetch = async () => { networkCalls++; throw new Error("Network must not be called while offline"); };
  try {
    const response = await offline.fetchWithCache("https://dalilna-live.onrender.com/api/jobs?country=YE&limit=60", { method: "GET" });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("X-Dalilna-Offline-Cache"), "miss");
    assert.deepEqual(await response.json(), { ok: true, offline: true, items: [], count: 0 });
    assert.equal(networkCalls, 0);
    assert.deepEqual(offline.offlineFallbackForUrl("https://dalilna-live.onrender.com/api/marketplace/counts"), { ok: true, offline: true, counts: {} });
    assert.deepEqual(offline.offlineFallbackForUrl("https://ye-rial.com/api/v1/current/"), { status: "offline", offline: true, data: null });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
});

test("offline fetch response clearly marks cached snapshots and preserves their JSON body", async () => {
  const response = offline.createOfflineResponse({
    data: { items: [{ name: "صيدلية" }] },
    savedAt: Date.parse("2026-12-01T00:00:00Z")
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-Dalilna-Offline-Cache"), "hit");
  assert.deepEqual(await response.json(), { items: [{ name: "صيدلية" }] });
});

test("service worker precaches every application script and stylesheet including offline data support", () => {
  for (const asset of [
    "./index.html",
    "./manifest.json",
    "./offline-data.js?v=3.1.0-offline2",
    "./app-native-bridge.js",
    "./regions-yemen.js",
    "./regions-profiles.js",
    "./regional-catalog-runtime.js",
    "./marketplace-client.js",
    "./market-price-guide.js",
    "./app-update.js",
    "./features-2.1.js",
    "./profile-manager.js",
    "./auth-support.css?v=3.2.4-account-deletion",
    "./auth-support.js?v=3.2.4-webview-google-guard1",
    "./firebase-config.js?v=3.2.0-auth2",
    "./data-deletion.html",
    "./v3.0.0.js",
    "./features-2.1.css",
    "./market-price-guide.css",
    "./v3.0.0.css",
    "./icons/icon.svg",
    "./regional-catalog/manifest.json",
    "./regional-catalog/search_index_light.json"
  ]) assert.ok(sw.includes(asset), "missing from offline shell: " + asset);
  assert.match(sw, /CACHE_NAME\s*=\s*CACHE_PREFIX\s*\+\s*["']v3\.2\.4-account-deletion-data-safety-google-webview-guard1["']/);
  assert.ok(sw.includes("./data-deletion.html"));
});

test("service worker installs shell entries independently and does not fail for one optional resource", () => {
  assert.match(sw, /Promise\.allSettled/);
  assert.match(sw, /cache\.put/);
  assert.doesNotMatch(sw, /await\s+cache\.addAll\(APP_SHELL\)/);
  assert.match(sw, /self\.skipWaiting\(\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
});

test("service worker can warm every governorate catalogue for offline browsing", () => {
  assert.match(sw, /DALILNA_WARM_OFFLINE_CATALOG/);
  assert.match(sw, /manifest\.governorates/);
  assert.match(sw, /regional-catalog/);
  assert.match(sw, /DALILNA_OFFLINE_WARM_PROGRESS/);
  assert.equal(catalogManifest.governorates.length, 22);
});

test("service worker does not cache API, account, session or authenticated requests", () => {
  assert.match(sw, /new URL\(["']\.\/api\/["'],\s*self\.registration\.scope\)/);
  assert.match(sw, /request\.method\s*!==\s*["']GET["']/);
  assert.match(sw, /url\.origin\s*!==\s*self\.location\.origin/);
});

test("PWA shows a compact RTL offline status banner and tracks connectivity changes", () => {
  assert.match(html, /id=["']offlineStatus["']/);
  assert.match(html, /وضع عدم الاتصال — يتم العرض من النسخة المحفوظة/);
  assert.match(html, /addEventListener\(["']offline["']/);
  assert.match(html, /addEventListener\(["']online["']/);
});

test("PWA requests background catalogue warming after the service worker is ready", () => {
  assert.match(html, /DALILNA_WARM_OFFLINE_CATALOG/);
  assert.match(html, /DALILNA_OFFLINE_WARM_PROGRESS/);
  assert.match(html, /navigator\.serviceWorker\.ready/);
});

test("national search index falls back to a persistent IndexedDB snapshot", () => {
  assert.match(html, /dalilna-search-index-v2/);
  assert.match(html, /saveSnapshot/);
  assert.match(html, /readSnapshot/);
});

test("regional catalogue cache writes finish before a load is considered ready", () => {
  assert.match(html, /await\s+writeRegionalCatalogCache/);
});

test("offline data support is loaded before the main application code", () => {
  const offlineIndex = html.indexOf("./offline-data.js");
  const firstAppScript = html.indexOf("./app-native-bridge.js");
  assert.ok(offlineIndex >= 0);
  assert.ok(firstAppScript >= 0);
  assert.ok(offlineIndex < firstAppScript);
  assert.equal(packageJson.version, "3.2.4");
});
