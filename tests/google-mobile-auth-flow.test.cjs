"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const authSource = fs.readFileSync(path.join(root, "auth-support.js"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

test("Google login on mobile uses popup credentials rather than third-party redirect storage", () => {
  assert.match(authSource, /const result = await cloudAuth\.signInWithPopup\(provider\);[\s\S]*?if \(!result\?\.user\)[\s\S]*?completeProviderSession\(result\.user\)/);
  assert.doesNotMatch(authSource, /cloudAuth\.signInWithRedirect\(provider\)/);
  assert.doesNotMatch(authSource, /const isMobile = root\.matchMedia/);
});

test("blocked Google popups provide a usable recovery message", () => {
  assert.match(authSource, /auth\/popup-blocked/);
  assert.match(authSource, /منع المتصفح نافذة Google المنبثقة/);
  assert.match(authSource, /auth\/operation-not-supported-in-this-environment/);
  assert.match(authSource, /auth\/no-user-credential/);
});

test("mobile Google authentication fix is included in a new PWA cache generation", () => {
  assert.match(sw, /const CACHE_NAME = CACHE_PREFIX \+ "v3\.2\.4-account-deletion-data-safety"/);
  assert.match(html, /auth-support\.js\?v=3\.2\.4-account-deletion/);
});
