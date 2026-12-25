"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const authSource = fs.readFileSync(path.join(root, "auth-support.js"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const {
  startGoogleAuthentication
} = require(path.join(root, "auth-support.js"));

test("3.2.4 Android WebView without a native Google bridge blocks popup and preserves email fields", async () => {
  const messages = [];
  let popupCalls = 0;
  const emailFields = {
    identity: { disabled: false },
    password: { disabled: false }
  };
  const browserRoot = {
    DalilnaNative: {},
    document: {
      querySelector(selector) {
        if (selector === "#authIdentity") return emailFields.identity;
        if (selector === "#authPassword") return emailFields.password;
        return null;
      }
    }
  };
  const cloudAuth = {
    async signInWithPopup() {
      popupCalls += 1;
      return { user: { uid: "unexpected-popup-user" } };
    }
  };

  const result = await startGoogleAuthentication(
    browserRoot,
    cloudAuth,
    {},
    message => messages.push(message)
  );

  assert.deepEqual(result, { mode: "native-unavailable" });
  assert.equal(popupCalls, 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /تسجيل الدخول عبر Google داخل التطبيق يتطلب تحديث التطبيق القادم/);
  assert.match(messages[0], /الدخول أو إنشاء حساب بالبريد الإلكتروني وكلمة المرور/);
  assert.equal(emailFields.identity.disabled, false);
  assert.equal(emailFields.password.disabled, false);
  assert.match(authSource, /cloudAuth\.signInWithEmailAndPassword\(identity, password\)/);
  assert.match(authSource, /cloudAuth\.createUserWithEmailAndPassword\(identity, password\)/);
});

test("future Android WebView delegates Google sign-in to the native bridge instead of using a popup", async () => {
  let nativeCalls = 0;
  let popupCalls = 0;
  const browserRoot = {
    DalilnaNative: {
      async startGoogleSignIn() {
        nativeCalls += 1;
      }
    }
  };
  const cloudAuth = {
    async signInWithPopup() {
      popupCalls += 1;
      return { user: { uid: "unexpected-popup-user" } };
    }
  };

  const result = await startGoogleAuthentication(browserRoot, cloudAuth, {});

  assert.deepEqual(result, { mode: "native" });
  assert.equal(nativeCalls, 1);
  assert.equal(popupCalls, 0);
});

test("ordinary browsers without the Android bridge continue using Firebase popup sign-in", async () => {
  let popupCalls = 0;
  const user = { uid: "web-user" };
  const cloudAuth = {
    async signInWithPopup() {
      popupCalls += 1;
      return { user };
    }
  };

  const result = await startGoogleAuthentication({}, cloudAuth, { provider: "google" });

  assert.equal(result.mode, "web");
  assert.equal(result.user, user);
  assert.equal(popupCalls, 1);
});

test("Google popup is still the ordinary-browser path and the existing redirect-result listener remains intact", () => {
  assert.match(authSource, /cloudAuth\.signInWithPopup\(provider\)/);
  assert.match(authSource, /auth\.getRedirectResult\(\)/);
});

test("Google web-auth cache version is bumped for the quick WebView guard", () => {
  assert.match(sw, /const CACHE_NAME = CACHE_PREFIX \+ "v3\.2\.4-account-deletion-data-safety-google-webview-guard1"/);
  assert.match(sw, /auth-support\.js\?v=3\.2\.4-webview-google-guard1/);
  assert.match(html, /auth-support\.js\?v=3\.2\.4-webview-google-guard1/);
});
