"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const auth = require(path.join(root, "auth-support.js"));
const qr = require(path.join(root, "promo-qr.js"));
const smart = require(path.join(root, "smart-upgrades.js"));
const html = read("index.html");
const sw = read("sw.js");
const legacyDemoNumbers = [["967", "777", "000000"].join(""), ["967", "770", "000000"].join("")];
const legacyDemoPattern = new RegExp(legacyDemoNumbers.join("|"));

test("Firebase account deletion removes the user record without asking for reauthentication when Firebase permits it", async () => {
  let deletions = 0;
  const user = { delete: async () => { deletions++; } };
  assert.equal(await auth.deleteFirebaseAccount(user), true);
  assert.equal(deletions, 1);
});

test("Firebase account deletion reauthenticates once when the session is too old", async () => {
  let deletions = 0;
  let reauthentications = 0;
  const user = {
    delete: async () => {
      deletions++;
      if (deletions === 1) throw Object.assign(new Error("recent login required"), { code: "auth/requires-recent-login" });
    }
  };
  const result = await auth.deleteFirebaseAccount(user, async current => {
    assert.equal(current, user);
    reauthentications++;
  });
  assert.equal(result, true);
  assert.equal(deletions, 2);
  assert.equal(reauthentications, 1);
});

test("Firebase account deletion does not retry on unrelated permission or network errors", async () => {
  let deletions = 0;
  let reauthentications = 0;
  const user = { delete: async () => {
    deletions++;
    throw Object.assign(new Error("permission denied"), { code: "auth/operation-not-allowed" });
  }};
  await assert.rejects(
    () => auth.deleteFirebaseAccount(user, async () => { reauthentications++; }),
    { code: "auth/operation-not-allowed" }
  );
  assert.equal(deletions, 1);
  assert.equal(reauthentications, 0);
});

test("Firebase account deletion requires an authenticated Firebase user", async () => {
  await assert.rejects(() => auth.deleteFirebaseAccount(null), { message: "firebase-account-not-found" });
});

test("local account deletion removes only the signed-in local credential and its saved context", () => {
  const values = new Map([
    [auth.SESSION_KEY, JSON.stringify({ mode: "local", identity: "local@example.test" })],
    [auth.AUTH_KEY, JSON.stringify({ identity: "local@example.test", displayName: "Local user", hash: "stored-hash" })],
    ["dalilna-local-account-data-v1", JSON.stringify({
      "local@example.test": { favorites: ["place-1"], expatOrderDraft: { district: "Ibb" } },
      "other@example.test": { favorites: ["place-2"] }
    })],
    ["dalilna-marketplace-favs-v1", JSON.stringify(["market-1"])],
    ["dalilna-job-favs-v1", JSON.stringify(["job-1"])]
  ]);
  const removedProfile = [];
  const removedFavorites = [];
  const storage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
  const browser = {
    localStorage: storage,
    DALILNA_V3_BRIDGE: {
      saveProfile: value => removedProfile.push(value),
      restoreDirectoryFavorites: value => removedFavorites.push(value)
    }
  };
  assert.equal(auth.deleteLocalAccount(browser, "local@example.test"), true);
  assert.equal(values.has(auth.SESSION_KEY), false);
  assert.equal(values.has(auth.AUTH_KEY), false);
  assert.equal(values.has("dalilna-marketplace-favs-v1"), false);
  assert.equal(values.has("dalilna-job-favs-v1"), false);
  const saved = JSON.parse(values.get("dalilna-local-account-data-v1"));
  assert.equal(Object.hasOwn(saved, "local@example.test"), false);
  assert.deepEqual(saved["other@example.test"], { favorites: ["place-2"] });
  assert.deepEqual(removedProfile, [{
    customerName: "",
    customerCity: "",
    storeName: "",
    storeCategory: "",
    storeCity: "",
    storeArea: "",
    merchantCreatedAt: 0,
    phone: "",
    activeRole: "customer"
  }]);
  assert.deepEqual(removedFavorites, [[]]);
});

test("local account deletion refuses to remove a different or inactive account", () => {
  const values = new Map([
    [auth.SESSION_KEY, JSON.stringify({ mode: "local", identity: "owner@example.test" })],
    [auth.AUTH_KEY, JSON.stringify({ identity: "owner@example.test", hash: "stored-hash" })]
  ]);
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
  const browser = { localStorage: storage };
  assert.throws(
    () => auth.deleteLocalAccount(browser, "other@example.test"),
    { message: "local-account-not-found" }
  );
  assert.equal(values.has(auth.AUTH_KEY), true);
  values.delete(auth.SESSION_KEY);
  assert.throws(
    () => auth.deleteLocalAccount(browser, "owner@example.test"),
    { message: "local-account-not-found" }
  );
  assert.equal(values.has(auth.AUTH_KEY), true);
});

test("official support channels expose the two approved routes only", () => {
  assert.deepEqual(
    auth.SUPPORT_CHANNELS.map(({ key, phoneDigits, phoneDisplay }) => ({ key, phoneDigits, phoneDisplay })),
    [
      { key: "asia", phoneDigits: "60183762776", phoneDisplay: "+60 18-376 2776" },
      { key: "middleEast", phoneDigits: "905365648731", phoneDisplay: "+90 536 564 87 31" }
    ]
  );
  assert.equal(auth.buildSupportWhatsAppUrl("asia", "مرحبا"), "https://wa.me/60183762776?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7");
  assert.equal(auth.buildSupportWhatsAppUrl("middleEast", "مرحبا"), "https://wa.me/905365648731?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7");
});

test("legacy test WhatsApp numbers are recognized and replaced by the official default", () => {
  assert.equal(auth.isLegacyDemoPhone(legacyDemoNumbers[0]), true);
  assert.equal(auth.isLegacyDemoPhone(legacyDemoNumbers[1]), true);
  assert.equal(auth.isLegacyDemoPhone("60183762776"), false);
  assert.equal(auth.resolveSupportNumber(legacyDemoNumbers[0]), "60183762776");
});

test("direct expatriate referral message includes the published benefit without inventing a discount", () => {
  const message = auth.buildReferralMessage({
    businessName: "نشاط تجريبي",
    expatPerk: "توصيل مجاني للطلبات",
    source: "دليلنا"
  });
  assert.match(message, /دليلنا/);
  assert.match(message, /توصيل مجاني للطلبات/);
  assert.match(message, /الاستفادة من الميزة المعلنة/);
  assert.doesNotMatch(message, /خصم 10%|نسبة خصم ثابتة/);
  assert.equal(auth.isEnabledFlag("yes"), true);
  assert.equal(auth.isEnabledFlag(1), true);
  assert.equal(auth.isEnabledFlag(false), false);
});

test("support-aware WhatsApp builder targets the selected recipient number", () => {
  assert.equal(typeof smart.initializeSmartUpgradeUI, "function");
  assert.equal(
    smart.buildWhatsAppUrl("طلب دليلنا", "905365648731"),
    "https://wa.me/905365648731?text=%D8%B7%D9%84%D8%A8%20%D8%AF%D9%84%D9%8A%D9%84%D9%86%D8%A7"
  );
});

test("welcome and local account interface exposes guest, login, register, reset and Google disclosure controls", () => {
  for (const token of [
    'id="dalilnaWelcomeScreen"',
    'id="welcomeGuestTopButton"',
    'id="authLoginTab"',
    'id="authRegisterTab"',
    'id="localAuthForm"',
    'id="authDisplayName"',
    'id="authIdentity"',
    'id="authPassword"',
    'id="authPasswordToggle"',
    'id="authForgotPassword"',
    'id="authGoogleButton"',
    'id="authPrivacyLink"',
    'id="openLocalAuth"',
    'id="profileDeleteAccountBtn"',
    'دليلك التجاري والخدمي الشامل في كل محافظات اليمن'
  ]) assert.ok(html.includes(token), token);
});

test("support center is available in the header, footer and welcome screen without a floating overlay", () => {
  for (const token of [
    'id="openSupportCenter"',
    'id="footerSupportCenter"',
    'id="welcomeSupportButton"',
    'id="profileSupportButton"',
    'id="supportCenterDialog"',
    'data-support-channel="asia"',
    'data-support-channel="middleEast"',
    'href="tel:+60183762776"',
    'href="tel:+905365648731"',
    'href="https://wa.me/60183762776?text=',
    'href="https://wa.me/905365648731?text=',
    "فريق دعم دليلنا — خدمة العملاء"
  ]) assert.ok(html.includes(token), token);
  assert.doesNotMatch(html, /id="floatingSupportCenter"/);
  assert.doesNotMatch(read("auth-support.css"), /floating-support-trigger/);
});

test("floating assistant button opens the assistant view and fades during scrolling", () => {
  assert.match(html, /id="assistantFloatingButton"[^>]*class="assistant-fab"[^>]*data-go="fb"/);
  assert.match(html, /aria-label="فتح المساعد الذكي"/);
  assert.match(html, /\.assistant-fab\s*\{/);
  assert.match(html, /body\.is-scrolling \.assistant-fab/);
  assert.match(html, /window\.addEventListener\("scroll"/);
});

test("account deletion action is visible only for a signed-in account and has an in-app handler", () => {
  const source = read("auth-support.js");
  assert.match(html, /id="profileDeleteAccountBtn"[^>]*hidden/);
  assert.match(source, /deleteAccountButton\.hidden = !identity\.isConnected && identity\.state !== "local"/);
  assert.match(source, /\$\("#profileDeleteAccountBtn"\)\?\.addEventListener\("click"/);
  assert.match(source, /deleteFirebaseAccount\(user, reauthenticateFirebaseUser\)/);
  assert.match(source, /deleteLocalAccount\(root, session\.identity\)/);
});

test("profile support card opens the official support channels", () => {
  assert.match(html, /class="profile-support-card"/);
  assert.match(html, /id="profileSupportButton" data-open-support/);
  assert.match(html, /href="tel:\+60183762776"/);
  assert.match(html, /href="tel:\+905365648731"/);
});

test("expatriate and listing reports can select either official support destination", () => {
  assert.match(html, /name="supportChannel"[^>]*id="expatSupportChannel"/);
  assert.match(html, /name="supportChannel"[^>]*id="reportSupportChannel"/);
  assert.match(html, /id="listingSupportChannel"[^>]*name="supportChannel"/);
  assert.match(html, /id="sendListingSupportWhatsApp"/);
  assert.match(read("auth-support.js"), /persistLocalAccountContext/);
  assert.match(read("auth-support.js"), /restoreLocalAccountContext/);
  assert.match(html, /restoreDirectoryFavorites/);
  assert.match(html, /60183762776/);
  assert.match(html, /905365648731/);
});

test("cards retain expatriate benefits and direct referral flags", () => {
  assert.match(html, /expat_perk/);
  assert.match(html, /direct_referral_enabled/);
  assert.match(html, /data-direct-referral/);
});

test("A5 QR poster generates its QR locally and prints the official Play listing", () => {
  const page = read("promo-qr.html");
  assert.match(page, /@page\s*\{\s*size:\s*A5 portrait;\s*margin:\s*0;/);
  assert.match(page, /rel="icon"[^>]*icons\/icon\.svg/);
  assert.match(page, /148mm/);
  assert.match(page, /210mm/);
  assert.match(page, /id="promoQrCode"/);
  assert.match(page, /id="promoShopName"/);
  assert.match(read("promo-qr.js"), /window\.print/);
  assert.equal(qr.APP_URL, "https://play.google.com/store/apps/details?id=ye.dalilna.app");
  assert.match(page, /promo-qr\.js/);
  assert.ok(html.includes('href="./promo-qr.html"'));
  assert.equal(qr.APP_URL, "https://play.google.com/store/apps/details?id=ye.dalilna.app");
  const result = qr.encode(qr.APP_URL);
  assert.equal(result.version, 5);
  assert.equal(result.size, 37);
  assert.equal(result.matrix.length, 37);
  assert.ok(result.matrix.every(row => row.length === 37));
  assert.ok(result.matrix.flat().every(cell => typeof cell === "boolean"));
  assert.match(qr.toSvg(result), /<svg/);
  assert.match(qr.toSvg(result), /<path/);
});

test("service worker and deployment builds include every new local offline asset", () => {
  for (const asset of ["./auth-support.js", "./auth-support.css", "./promo-qr.html", "./promo-qr.js"]) {
    assert.ok(sw.includes(asset), asset);
  }
  assert.match(sw, /await cache\.match\(request\)\s*\|\|/);
  assert.ok(read("scripts/build-static-site.cjs").includes('"auth-support.js"'));
  assert.ok(read("scripts/build-static-site.cjs").includes('"promo-qr.html"'));
  assert.ok(read("scripts/build-static-site.cjs").includes('"profile-manager.js"'));
  const workflow = read(".github/workflows/deploy-pages.yml");
  assert.match(workflow, /auth-support\.js/);
  assert.match(workflow, /promo-qr\.html/);
});

test("the PWA keeps subpath-safe local paths and removes legacy placeholder WhatsApp destinations", () => {
  for (const file of ["index.html", "smart-upgrades.js", "auth-support.js", "sw.js", "auth-support.css"]) {
    assert.doesNotMatch(read(file), legacyDemoPattern);
  }
  assert.doesNotMatch(html, /(?:src|href)=["']\/(?:auth-support|promo-qr|offline-data|fonts|icons|app-|regions-|regional-|market-)/);
  assert.match(sw, /new URL\("\.\/index\.html",\s*self\.registration\.scope\)/);
});


test("local password reset changes only the matching device account and keeps the old password invalid", async () => {
  const root = { crypto: require("node:crypto").webcrypto, localStorage: new (class {
    constructor(){ this.items = new Map(); }
    getItem(key){ return this.items.get(key) ?? null; }
    setItem(key,value){ this.items.set(key,String(value)); }
  })() };
  await auth.registerLocalAccount(root, {
    displayName: "Local tester",
    identity: "local@example.test",
    password: "Original-Pass-123"
  });
  await assert.rejects(
    () => auth.resetLocalAccountPassword(root, "other@example.test", "Changed-Pass-456"),
    { message: "account-not-found" }
  );
  await assert.rejects(
    () => auth.resetLocalAccountPassword(root, "local@example.test", "123"),
    { message: "password-too-short" }
  );
  const reset = await auth.resetLocalAccountPassword(root, "LOCAL@example.test", "Changed-Pass-456");
  assert.equal(reset.identity, "local@example.test");
  assert.equal(await auth.verifyLocalAccount(root, "local@example.test", "Original-Pass-123"), null);
  assert.equal((await auth.verifyLocalAccount(root, "local@example.test", "Changed-Pass-456")).displayName, "Local tester");
});

test("Firebase configuration is accepted only when every required web-app field is present", () => {
  assert.equal(auth.isFirebaseConfigReady(null), false);
  assert.equal(auth.isFirebaseConfigReady({ apiKey: "public-key", authDomain: "dalilna.firebaseapp.com" }), false);
  assert.equal(auth.isFirebaseConfigReady({
    apiKey: "public-key",
    authDomain: "dalilna.firebaseapp.com",
    projectId: "dalilna",
    appId: "1:123:web:abc"
  }), true);
});

test("Google provider profile keeps the real name, email, avatar and stable Firebase UID", () => {
  assert.deepEqual(auth.buildProviderProfile({
    uid: "firebase-uid-1",
    email: "person@example.test",
    displayName: "Account Holder",
    photoURL: "https://images.example.test/avatar.png",
    providerData: [{ providerId: "google.com" }]
  }), {
    uid: "firebase-uid-1",
    email: "person@example.test",
    displayName: "Account Holder",
    photoURL: "https://images.example.test/avatar.png",
    provider: "google.com"
  });
});

test("Firebase SDK is loaded on demand so an unconfigured or offline PWA does not depend on external scripts", () => {
  assert.doesNotMatch(html, /<script[^>]+firebase-(?:app|auth)-compat/);
  assert.match(read("auth-support.js"), /function loadFirebaseScript/);
  assert.match(read("auth-support.js"), /firebase-app-compat\.js/);
  assert.match(read("auth-support.js"), /firebase-auth-compat\.js/);
  assert.match(read("auth-support.js"), /root\.navigator\.onLine === false/);
  assert.match(read("scripts/build-static-site.cjs"), /DALILNA_FIREBASE_API_KEY/);
  assert.match(read("scripts/build-static-site.cjs"), /DALILNA_FIREBASE_AUTH_DOMAIN/);
  assert.match(read("scripts/build-static-site.cjs"), /DALILNA_FIREBASE_PROJECT_ID/);
  assert.match(read("scripts/build-static-site.cjs"), /DALILNA_FIREBASE_APP_ID/);
});

test("welcome screen offers a top guest action and a working recovery form", () => {
  for (const token of [
    'id="welcomeGuestTopButton"',
    'id="authRecoveryEmail"',
    'id="authRecoveryPassword"',
    'id="authRecoveryPasswordConfirm"',
    'id="authRecoverySubmit"',
    'id="authRecoveryEmailSubmit"',
    'id="authGoogleDisclosure"'
  ]) assert.ok(html.includes(token), token);
  const bodyStart = html.indexOf("<body>");
  const welcomeGate = html.indexOf("__DALILNA_WELCOME_PENDING", bodyStart);
  const welcomeScreen = html.indexOf('id="dalilnaWelcomeScreen"', bodyStart);
  assert.ok(welcomeGate > bodyStart && welcomeScreen > welcomeGate);
  assert.equal((html.match(/id="welcomeGuestTopButton"/g) || []).length, 1);
  assert.equal((html.match(/id="welcomeGuestButton"/g) || []).length, 0);
  assert.doesNotMatch(html, /غير مفعّل في هذه النسخة/);
  assert.doesNotMatch(html, /id="floatingSupportCenter"/);
});

test("only the compact app header is sticky; discovery controls remain in the scrollable page", () => {
  assert.match(html, /\.app\s*\{[^}]*position:\s*sticky/s);
  const appHeaderStart = html.indexOf('<header class="app">');
  const appHeaderEnd = html.indexOf("</header>", appHeaderStart);
  const pageToolsStart = html.indexOf('<div class="page-tools">');
  assert.ok(appHeaderStart >= 0 && appHeaderEnd > appHeaderStart && pageToolsStart > appHeaderEnd);
  assert.doesNotMatch(html, /\.brand\s*\{[^}]*padding-inline-end:\s*390px/s);
  assert.match(html, /id="themeBtn"[^>]*hidden/);
  assert.ok(html.includes('id="profileThemeBtn"'));
  assert.ok(html.includes('appSub:"دليلك لكل اليمن"'));
  assert.match(read("auth-support.css"), /box-sizing:\s*border-box/);
  assert.match(read("auth-support.css"), /\.account-avatar/);
});


test("mobile assistant has one floating launcher and profile exposes the support center", () => {
  const floating = html.indexOf('id="assistantFloatingButton"');
  const profilePanel = html.indexOf('id="profilePanel"');
  const profileSupport = html.indexOf('class="profile-support-card"');
  const profileButton = html.indexOf('id="profileSupportButton"');
  assert.ok(floating >= 0, "assistant floating launcher");
  assert.ok(html.includes('class="assistant-fab"'));
  assert.ok(html.includes('data-go="fb"'));
  assert.ok(html.includes('aria-label="فتح المساعد الذكي"'));
  assert.ok(profilePanel >= 0 && profileSupport > profilePanel, "support card inside profile");
  assert.ok(profileButton > profileSupport);
  assert.match(html.slice(profileSupport, profileButton + 300), /data-open-support/);
  assert.match(html, /\.assistant-fab\s*\{[^}]*position:\s*fixed/s);
  assert.match(html, /\.assistant-fab\s*\{[^}]*border-radius:\s*50%/s);
  assert.match(html, /body\.is-scrolling\s+\.assistant-fab\s*\{[^}]*opacity:\s*0[^}]*visibility:\s*hidden/);
  assert.match(html, /assistantLauncher\.hidden\s*=\s*v===["']fb["']/);
  assert.doesNotMatch(html, /id="floatingSupportCenter"/);
});
