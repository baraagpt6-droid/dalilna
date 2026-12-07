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

test("a saved Firebase session prevents the welcome gate from reopening while auth restores", () => {
  assert.equal(auth.shouldShowWelcome({
    hasChoice: false,
    firebaseConfigured: true,
    online: true,
    authStateResolved: false
  }), false);
  assert.equal(auth.shouldShowWelcome({
    hasChoice: false,
    firebaseConfigured: true,
    online: true,
    authStateResolved: true
  }), true);
  assert.equal(auth.shouldShowWelcome({
    hasChoice: true,
    firebaseConfigured: true,
    online: true,
    authStateResolved: false
  }), false);
});

test("an existing Firebase user always closes the welcome screen, including silent auth restoration", () => {
  const start = authSource.indexOf("function completeProviderSession(user, options)");
  const end = authSource.indexOf("function createFirebaseAuth()", start);
  assert.ok(start >= 0 && end > start, "provider session handler exists");
  const body = authSource.slice(start, end);
  assert.match(body, /markWelcomeChoice\(["']firebase["']\)/);
  assert.match(body, /hideWelcome\(\)/);
  assert.match(body, /if\s*\(!options\?\.silent\)\s*\{[\s\S]*toast\(/);
  assert.match(body, /try\s*\{[\s\S]*root\.DALILNA_V3_BRIDGE\?\.saveProfile/);
});

test("the welcome screen contains one guest action instead of two competing buttons", () => {
  assert.equal((html.match(/id="welcomeGuestTopButton"/g) || []).length, 1);
  assert.equal((html.match(/id="welcomeGuestButton"/g) || []).length, 0);
  assert.equal((authSource.match(/#welcomeGuestTopButton/g) || []).length, 1);
  assert.doesNotMatch(authSource, /#welcomeGuestButton/);
});

test("the family-order shortcut lives in the home content after discovery controls", () => {
  const home = html.indexOf('<section id="vHome"');
  const banner = html.indexOf('id="expatPortalBanner"');
  const search = html.indexOf('id="q"');
  const quickJumps = html.indexOf('id="quickJumpBar"');
  assert.ok(home >= 0 && banner > home, "family order is part of the home view");
  assert.ok(search >= 0 && quickJumps > search && banner > quickJumps, "family order does not push search below the fold");
});

test("profile content is grouped into a compact identity, account, and preferences layout", () => {
  assert.match(html, /class="profile-identity-card"/);
  assert.match(html, /class="profile-account-actions"/);
  assert.match(html, /class="profile-preferences-grid"/);
  assert.match(html, /id="profileEditForm"[^>]*hidden/);
  assert.match(html, /id="accountDlg"[^>]*class="profile-dialog"/);
});

test("assistant launchers use the Dalilna robot mark and motion states", () => {
  assert.match(html, /class="assistant-fab"[^>]*aria-label="فتح المساعد الذكي"/);
  assert.match(html, /class="assistant-robot-mark"/);
  assert.match(html, /id="assistantRobotAvatar"/);
  assert.match(html, /@keyframes dalilna-assistant-bob/);
  assert.match(html, /@keyframes dalilna-assistant-orbit/);
});
