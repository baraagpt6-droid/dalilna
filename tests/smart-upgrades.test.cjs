"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const smart = require(path.join(root, "smart-upgrades.js"));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const serviceWorker = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "smart-upgrades.css"), "utf8");

test("opening status understands Yemen 24-hour flags and Arabic split shifts", () => {
  const morning = new Date("2026-12-07T06:00:00.000Z"); // 09:00 in Asia/Aden
  const afternoon = new Date("2026-12-07T13:00:00.000Z"); // 16:00 in Asia/Aden
  const lateNight = new Date("2026-12-07T20:30:00.000Z"); // 23:30 in Asia/Aden
  assert.equal(smart.resolveOpeningStatus({ is_24_hours: true }, morning), "open_24");
  assert.equal(smart.resolveOpeningStatus({ is_24_hours: 1 }, morning), "open_24");
  assert.equal(smart.resolveOpeningStatus({ is_24_hours: "true" }, morning), "open_24");
  assert.equal(smart.resolveOpeningStatus({ work_hours: "8 ص - 12 م / 4 م - 10 م" }, morning), "open");
  assert.equal(smart.resolveOpeningStatus({ work_hours: "8 ص - 12 م / 4 م - 10 م" }, afternoon), "open");
  assert.equal(smart.resolveOpeningStatus({ work_hours: "8 ص - 12 م / 4 م - 10 م" }, lateNight), "closed");
  assert.equal(smart.resolveOpeningStatus({ work_hours: "8 ص - 12 م" }, lateNight), "closed");
});

test("missing or unparseable opening hours stay contactable rather than being marked closed", () => {
  const now = new Date("2026-12-07T06:00:00.000Z");
  assert.equal(smart.resolveOpeningStatus({}, now), "contact");
  assert.equal(smart.resolveOpeningStatus({ work_hours: "حسب توفر الموظف" }, now), "contact");
});

test("expat filter requires an explicit expat service marker or matching service metadata", () => {
  assert.equal(smart.isExpatService({ expat_service: true }), true);
  assert.equal(smart.isExpatService({ tags: ["خدمات المغتربين"] }), true);
  assert.equal(smart.isExpatService({ daily_offer: "خصم نهاية الأسبوع" }), false);
  assert.equal(smart.isExpatService({ name: "بقالة الحي" }), false);
});

test("WhatsApp links encode a prepared message without inventing a recipient number", () => {
  const url = smart.buildWhatsAppUrl("طلب من دليلنا");
  assert.ok(url.startsWith("https://wa.me/60183762776?text="));
  assert.equal(decodeURIComponent(url.split("?text=")[1]), "طلب من دليلنا");
});

test("expat order message includes the recipient, real region and request details", () => {
  const message = smart.buildExpatOrderMessage({
    expatName: "بَرَاء",
    requestType: "سلة غذائية ومقاضي منزلية",
    governorate: "إب",
    district: "حبيش",
    recipientName: "أحمد",
    recipientPhone: "777123456",
    details: "سلة غذائية للأسبوع"
  });
  for (const value of ["بَرَاء", "سلة غذائية", "إب", "حبيش", "أحمد", "777123456", "سلة غذائية للأسبوع"]) {
    assert.ok(message.includes(value), value);
  }
});

test("PWA wires the expat portal, five quick filters, report modal and legal dialog", () => {
  for (const token of [
    'id="quickJumpExpatOrder"',
    'id="expatOrderDlg"',
    'id="smartQuickFilters"',
    'data-smart-filter="all"',
    'data-smart-filter="favorites"',
    'data-smart-filter="open"',
    'data-smart-filter="open24"',
    'data-smart-filter="expat"',
    'id="reportDataDlg"',
    'id="legalDialog"',
    'id="openLegalModal"',
    'data-report-listing='
  ]) assert.ok(html.includes(token), token);
  assert.ok(html.includes("window.DALILNA_YEMEN_DISTRICTS"));
  assert.equal((html.match(/id="expatPortalBanner"/g) || []).length, 0);
  assert.ok(html.includes("data-report-listing"));
  assert.ok(html.includes("daily_offer"));
  assert.ok(html.includes("work_hours"));
});

test("smart upgrade assets stay in the offline-first app shell without replacing the catalogue", () => {
  assert.ok(html.includes("./smart-upgrades.js"));
  assert.ok(html.includes("./smart-upgrades.css"));
  assert.ok(serviceWorker.includes("./smart-upgrades.js"));
  assert.ok(serviceWorker.includes("./smart-upgrades.css"));
  assert.match(serviceWorker, /CACHE_NAME = CACHE_PREFIX \+ "v3\.2\.2-offline-first5-auth-session-profile-assistant-bidi-family2"/);
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.ok(styles.includes("expat"));
});
