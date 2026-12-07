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
    'id="welcomeGuestButton"',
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
    'دليلك التجاري والخدمي الشامل في كل محافظات اليمن'
  ]) assert.ok(html.includes(token), token);
});

test("support center is available in the header, footer, floating control and welcome screen", () => {
  for (const token of [
    'id="openSupportCenter"',
    'id="footerSupportCenter"',
    'id="floatingSupportCenter"',
    'id="welcomeSupportButton"',
    'id="supportCenterDialog"',
    'data-support-channel="asia"',
    'data-support-channel="middleEast"',
    'href="tel:+60183762776"',
    'href="tel:+905365648731"',
    'href="https://wa.me/60183762776?text=',
    'href="https://wa.me/905365648731?text=',
    "فريق دعم دليلنا — خدمة العملاء"
  ]) assert.ok(html.includes(token), token);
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
