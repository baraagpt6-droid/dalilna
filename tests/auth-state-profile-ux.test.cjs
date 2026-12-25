"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const auth = require("../auth-support.js");
const html = read("index.html");
const authSource = read("auth-support.js");
const smartSource = read("smart-upgrades.js");
const sw = read("sw.js");

test("Firebase account identity wins over an older local profile", () => {
  assert.deepEqual(auth.resolveAccountIdentity({
    uid: "firebase-user-9",
    displayName: "Baraa Account",
    email: "baraagpt6@gmail.com"
  }, "connected", { customerName: "براء", phone: "777000000" }), {
    state: "connected",
    displayName: "Baraa Account",
    email: "baraagpt6@gmail.com",
    isConnected: true
  });
});

test("explicit Firebase guest state never falls back to a stale local name", () => {
  assert.deepEqual(auth.resolveAccountIdentity(null, "guest", {
    customerName: "براء",
    phone: "777000000"
  }), {
    state: "guest",
    displayName: "زائر",
    email: "",
    isConnected: false
  });
});

test("Firebase restoration shows a checking state instead of the previous local identity", () => {
  assert.deepEqual(auth.resolveAccountIdentity(null, "checking", {
    customerName: "براء",
    phone: "777000000"
  }), {
    state: "checking",
    displayName: "جارٍ التحقق من الحساب",
    email: "",
    isConnected: false
  });
  assert.match(html, /authState==="checking"\?"جارٍ التحقق من الحساب"/);
  assert.match(html, /loginButton\.hidden=isCloudConnected\|\|authState==="local"\|\|authState==="checking"/);
});

test("sign-out clears every active session key but keeps saved local account data", () => {
  const values = new Map([
    ["dalilna-firebase-profile-v1", JSON.stringify({uid:"firebase-user-9"})],
    ["dalilna-local-auth-session-v1", JSON.stringify({mode:"local",displayName:"براء"})],
    ["dalilna-local-auth-v1", JSON.stringify({accounts:[{identity:"local@example.test"}]})],
    ["dalilna-local-account-data-v1", JSON.stringify({customerName:"براء"})]
  ]);
  const store = {
    getItem:key => values.has(key) ? values.get(key) : null,
    setItem:(key,value) => values.set(key,String(value)),
    removeItem:key => values.delete(key)
  };
  const browser = {localStorage:store,DALILNA_AUTH_PROFILE:{uid:"firebase-user-9"},DALILNA_AUTH_STATE:"connected"};
  auth.clearProviderSessionStorage(browser);
  assert.equal(values.has("dalilna-firebase-profile-v1"), false);
  assert.equal(values.has("dalilna-local-auth-session-v1"), false);
  assert.equal(values.has("dalilna-local-auth-v1"), true);
  assert.equal(values.has("dalilna-local-account-data-v1"), true);
  assert.equal(browser.DALILNA_AUTH_PROFILE, null);
  assert.equal(browser.DALILNA_AUTH_STATE, "guest");
});

test("Firebase state listener handles both a user and a null user", () => {
  assert.match(authSource, /auth\.onAuthStateChanged\(user\s*=>\s*\{[\s\S]*?if\s*\(user\)[\s\S]*?completeProviderSession\(user[\s\S]*?else\s*\{[\s\S]*?clearProviderSessionStorage\(root\)[\s\S]*?applyProviderProfile\(null\)/);
  assert.match(authSource, /function signOutProvider\(\)[\s\S]*?getFirebaseAuth\(\)[\s\S]*?auth\.signOut\(\)/);
});

test("profile rendering uses Firebase display identity and exposes mutually exclusive sign-in and sign-out actions", () => {
  assert.match(html, /id="profileEmail"/);
  assert.match(html, /id="profileBadge"/);
  assert.match(html, /id="accountEmailLbl"[^>]*hidden/);
  assert.match(html, /id="accountConnectedBadge"[^>]*hidden/);
  assert.match(authSource, /accountEmail\.textContent = identity\.isConnected \? identity\.email/);
  assert.match(authSource, /accountConnectedBadge\.hidden = !identity\.isConnected/);
  assert.match(html, /id="profileLogoutBtn"[^>]*hidden/);
  assert.match(html, /id="openLocalAuth"[^>]*>تسجيل الدخول</);
  assert.match(html, /window\.DALILNA_AUTH_STATE/);
  assert.match(read("profile-manager.js"), /dalilna:auth-profile/);
});

test("profile has four grouped sections and puts secondary actions inside an accordion", () => {
  assert.match(html, /class="profile-account-section"/);
  assert.match(html, /class="profile-shortcuts-grid"/);
  assert.match(html, /class="profile-settings-section"/);
  assert.match(html, /<details[^>]*class="profile-advanced"/);
  assert.match(html, /id="profileAdsShortcut"/);
  assert.match(html, /id="profileSavedHub"/);
  assert.match(html, /id="profileSupportButton"/);
  const advanced = html.match(/<details[^>]*class="profile-advanced"[\s\S]*?<\/details>/)?.[0] || "";
  for (const token of ["sharedMigrateLocalButton","profileStoreUpdateLink","profilePrivacyLink","roleAdminBtn"]) {
    assert.ok(advanced.includes('id="' + token + '"'), token);
  }
});

test("family-order entry is a fourth quick shortcut rather than a large home banner", () => {
  const quick = html.match(/<nav class="quick-jump-bar"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || "";
  assert.equal((quick.match(/class="quick-jump-btn"/g) || []).length, 4);
  assert.match(quick, /id="quickJumpExpatOrder"/);
  assert.doesNotMatch(html, /id="expatPortalBanner"/);
  assert.match(smartSource, /quickJumpExpatOrder[\s\S]*?openDialog\(orderModal\)/);
});

test("live currency assistant answer is Arabic, isolates values and formats the Yemen update time", () => {
  assert.match(html, /الدولار \(شراء: /);
  assert.match(html, /الريال السعودي \(شراء: /);
  assert.match(html, /Intl\.DateTimeFormat\([\s\S]*?Asia\/Aden/);
  assert.doesNotMatch(html, /USD buy|SAR buy|USD sell|SAR sell/);
  assert.match(html, /answer\.dir=result\?\.mode===["']live-rates["']\?["']rtl["']/);
  assert.match(html, /assistant-answer-footer/);
  assert.match(html, /assistant-report-response/);
});

test("assistant is compact and fades out during scroll, and PWA cache generation is advanced", () => {
  assert.match(html, /\.assistant-fab\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/s);
  assert.match(html, /body\.is-scrolling\s+\.assistant-fab\s*\{[^}]*opacity:\s*0/);
  assert.match(sw, /const CACHE_NAME = CACHE_PREFIX \+ "v3\.2\.4-account-deletion-data-safety-google-webview-guard1"/);
});
