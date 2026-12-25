const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const sw = read("sw.js");
const workflow = read(".github/workflows/deploy-pages.yml");
const staticBuild = read("scripts/build-static-site.cjs");
const html = read("index.html");
const manifest = JSON.parse(read("manifest.json"));

function arrayBlock(source, name) {
  const start = source.indexOf("const " + name + " = [");
  assert.notEqual(start, -1, name + " array must exist");
  const end = source.indexOf("];", start);
  assert.notEqual(end, -1, name + " array must close");
  return source.slice(start, end);
}

test("service worker uses the requested isolated cache generation", () => {
  assert.match(sw, /CACHE_NAME\s*=\s*CACHE_PREFIX\s*\+\s*["']v3\.2\.4-account-deletion-data-safety-google-webview-guard1["']/);
});

test("GitHub Pages workflow publishes every offline shell file that exists in the repository", () => {
  assert.match(workflow, /offline-data\.js/);
  assert.match(workflow, /category-mapping\.json/);
  assert.match(workflow, /mkdir.*fonts/);
  assert.match(workflow, /cp\s+fonts\/\*\s+_site\/fonts\//);
  assert.match(workflow, /test\s+-s\s+_site\/offline-data\.js/);
  assert.match(workflow, /test\s+-s\s+_site\/category-mapping\.json/);
  assert.match(workflow, /test\s+-s\s+_site\/fonts\/readex-pro-arabic\.woff2/);
  assert.match(workflow, /test\s+-s\s+_site\/fonts\/reem-kufi-arabic\.woff2/);
});

test("GitHub Pages injects and validates a configured Firebase Web app before publishing", () => {
  for (const name of ["DALILNA_FIREBASE_API_KEY", "DALILNA_FIREBASE_AUTH_DOMAIN", "DALILNA_FIREBASE_PROJECT_ID", "DALILNA_FIREBASE_APP_ID"]) {
    assert.match(workflow, new RegExp(name + ":\\s*\\$\\{\\{\\s*vars\\." + name + "\\s*\\}\\}"));
  }
  assert.ok(workflow.includes("Generate Firebase Web runtime config"));
  assert.ok(workflow.includes("firebase-config.js"));
  assert.ok(workflow.includes("DALILNA_FIREBASE_CONFIG"));
  assert.ok(workflow.includes("firebaseConfig.projectId"));
  assert.ok(workflow.includes("dalilna-yemen-app"));
  assert.ok(workflow.includes("test -s _site/firebase-config.js"));
});

test("GitHub Pages post-deploy smoke test validates the signed 3.2.4 / 4129902 release", () => {
  assert.ok(workflow.includes('version.webVersion !== "3.2.4"'));
  assert.ok(workflow.includes('version.version !== "3.2.4"'));
  assert.ok(workflow.includes('version.androidVersion !== "3.2.4"'));
  assert.ok(workflow.includes("Number(version.versionCode) !== 4129902"));
  assert.ok(workflow.includes("Number(version.androidVersionCode) !== 4129902"));
  assert.ok(workflow.includes('pwaManifest.version !== "3.2.4"'));
  assert.ok(workflow.includes('content="3.2.4"'));
  assert.ok(workflow.includes("v3.2.4-account-deletion-data-safety-google-webview-guard1"));
  assert.doesNotMatch(workflow, /version\.webVersion !== "3\.1\.0"|content="3\.1\.0"|v3\.1\.0-offline-first3/);
});

test("local static build keeps offline data, category mapping and WOFF2 font files", () => {
  assert.match(staticBuild, /"offline-data\.js"/);
  assert.match(staticBuild, /"category-mapping\.json"/);
  assert.match(staticBuild, /"fonts"/);
  assert.match(staticBuild, /"\.woff2"/);
  assert.match(staticBuild, /"\.txt"/);
});

test("service worker requires only the critical shell and treats secondary assets as optional", () => {
  const required = arrayBlock(sw, "REQUIRED_SHELL");
  assert.match(required, /index\.html/);
  assert.match(required, /manifest\.json/);
  assert.match(required, /regional-catalog\/manifest\.json/);
  assert.match(required, /search_index_light\.json/);
  assert.doesNotMatch(required, /category-mapping\.json|fonts\/|OFL-/);
  assert.match(sw, /Promise\.allSettled/);
  assert.match(sw, /skipWaiting/);
});

test("service worker resolves local API exclusions from its registered subpath", () => {
  assert.match(sw, /new URL\(["']\.\/api\/["'],\s*self\.registration\.scope\)/);
  assert.doesNotMatch(sw, /url\.pathname\.startsWith\(["']\/api\//);
});

test("service worker retries regional files and keeps activation independent of optional catalogue failures", () => {
  assert.match(sw, /MAX_FETCH_ATTEMPTS/);
  assert.match(sw, /warmOfflineCatalog/);
  assert.match(sw, /Promise\.allSettled/);
  assert.match(sw, /manifest\.governorates/);
  assert.match(sw, /DALILNA_OFFLINE_WARM_PROGRESS/);
});

test("Pages smoke checks verify all offline resources and the active cache generation", () => {
  assert.match(workflow, /offline-data\.js/);
  assert.match(workflow, /readex-pro-arabic\.woff2/);
  assert.match(workflow, /reem-kufi-arabic\.woff2/);
  assert.match(sw, /account-deletion-data-safety/);
});

test("PWA document and manifest keep all install paths relative to the GitHub Pages subpath", () => {
  assert.match(html, /serviceWorker\.register\(["']\.\/sw\.js["']/);
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.start_url, "./index.html");
  assert.ok(manifest.icons.every((icon) => icon.src.startsWith("./")));
  assert.doesNotMatch(html, /(?:src|href)=["']\/(?:offline-data|fonts|icons|app-|regions-|regional-|market-)/);
});
