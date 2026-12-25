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
  assert.match(body, /applyProviderProfile\(profile\)/);
  assert.match(body, /writeStorage\(root,\s*"dalilna-firebase-profile-v1",\s*profile\)/);
});

test("the welcome screen contains one guest action instead of two competing buttons", () => {
  assert.equal((html.match(/id="welcomeGuestTopButton"/g) || []).length, 1);
  assert.equal((html.match(/id="welcomeGuestButton"/g) || []).length, 0);
  assert.equal((authSource.match(/#welcomeGuestTopButton/g) || []).length, 1);
  assert.doesNotMatch(authSource, /#welcomeGuestButton/);
});

test("the family-order shortcut lives in the quick-jump bar below discovery controls", () => {
  const home = html.indexOf('<section id="vHome"');
  const search = html.indexOf('id="q"');
  const quickJumps = html.indexOf('id="quickJumpBar"');
  const quickBarEnd = html.indexOf("</nav>", quickJumps);
  const quickBar = quickBarEnd > quickJumps ? html.slice(quickJumps, quickBarEnd) : "";
  assert.ok(home >= 0 && search >= 0 && quickJumps > search && home > quickJumps);
  assert.match(quickBar, /id="quickJumpExpatOrder"/);
  assert.doesNotMatch(html, /id="expatPortalBanner"/);
});

test("profile content is grouped into identity, account actions, shortcuts and settings", () => {
  assert.match(html, /class="profile-account-section"/);
  assert.match(html, /class="profile-identity-card"/);
  assert.match(html, /class="profile-account-actions"/);
  assert.match(html, /class="profile-shortcuts-grid"/);
  assert.match(html, /class="profile-settings-section"/);
  assert.match(html, /<form id="profileEditForm"[^>]*hidden>/);
  assert.match(html, /<dialog id="accountDlg" class="profile-dialog">/);
});

test("assistant launchers use the Dalilna robot mark and motion states", () => {
  assert.match(html, /class="assistant-fab"[^>]*aria-label="فتح المساعد الذكي"/);
  assert.match(html, /class="assistant-robot-mark"/);
  assert.match(html, /id="assistantRobotAvatar"/);
  assert.match(html, /@keyframes dalilna-assistant-bob/);
  assert.match(html, /@keyframes dalilna-assistant-orbit/);
});
