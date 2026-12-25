"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { test } = require("node:test");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

function createStaticServer() {
  return http.createServer((request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const decoded = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      const file = path.resolve(ROOT, "." + decoded);
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        response.writeHead(404).end("Not found");
        return;
      }
      response.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
      fs.createReadStream(file).pipe(response);
    } catch {
      response.writeHead(400).end("Bad request");
    }
  });
}

test("customer and merchant identities stay separate; Add hub and shop journey work in a real browser", {
  timeout: 90000
}, async () => {
  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const origin = "http://127.0.0.1:" + address.port;

  let browser;
  let marketplacePayload = null;
  let resolveMarketplacePayload;
  const marketplacePayloadPromise = new Promise(resolve => {
    resolveMarketplacePayload = resolve;
  });
  const pageErrors = [];

  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    page.on("pageerror", error => pageErrors.push(error.message));

    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      if (url.pathname === "/api/marketplace/listings" && request.method() === "OPTIONS") {
        return route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": origin,
            "access-control-allow-methods": "POST, OPTIONS",
            "access-control-allow-headers": "content-type",
            "access-control-max-age": "86400"
          }
        });
      }
      if (url.pathname === "/api/marketplace/listings" && request.method() === "POST") {
        marketplacePayload = request.postDataJSON();
        resolveMarketplacePayload(marketplacePayload);
        return route.fulfill({
          status: 201,
          headers: { "access-control-allow-origin": origin },
          contentType: "application/json",
          body: JSON.stringify({ id: "e2e-shared-listing-1", status: "pending" })
        });
      }
      return route.abort();
    });

    await page.goto(origin + "/index.html", { waitUntil: "domcontentloaded" });
    await page.locator("#welcomeGuestTopButton").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#welcomeGuestTopButton").click();
    await page.locator("#dalilnaWelcomeScreen").waitFor({ state: "hidden" });
    await page.locator("#accountBtn").click();
    await page.locator("#accountDlg").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#profileEditToggle").click();
    await page.locator("#profileEditForm").waitFor({ state: "visible" });
    const profileTitleMetrics = await page.locator("#accountDlg .profile-dialog-head h2").evaluate(el => {
      const style = getComputedStyle(el);
      return { lineHeight: parseFloat(style.lineHeight), fontSize: parseFloat(style.fontSize), overflow: style.overflow };
    });
    const identityTitleMetrics = await page.locator("#accountDlg #profileHeading").evaluate(el => {
      const style = getComputedStyle(el);
      return { lineHeight: parseFloat(style.lineHeight), fontSize: parseFloat(style.fontSize), overflow: style.overflow };
    });
    for (const metrics of [profileTitleMetrics, identityTitleMetrics]) {
      assert.ok(metrics.lineHeight >= metrics.fontSize * 1.25, "Arabic profile headings should reserve line space for descenders.");
      assert.equal(metrics.overflow, "visible", "Arabic glyph descenders must not be clipped.");
    }

    const customerName = "براء اختبار العميل";
    const merchantName = "محلات الناهي للاختبار";
    const sharedPhone = "771234567";

    // First registration writes only the personal name and shared phone.
    await page.locator("#profileCustomerNameInput").fill(customerName);
    await page.locator("#profilePhoneInput").fill(sharedPhone);
    await page.locator("#profileEditSave").click();
    await page.locator("#accountDlg").waitFor({ state: "hidden" });

    let profile = await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}").profile);
    assert.deepEqual({
      customerName: profile.customerName,
      storeName: profile.storeName,
      phone: profile.phone,
      activeRole: profile.activeRole
    }, {
      customerName,
      storeName: "",
      phone: sharedPhone,
      activeRole: "customer"
    });

    // Switching the top role control closes an open edit form immediately.
    await page.locator("#accountBtn").click();
    await page.locator("#profileEditToggle").click();
    await page.locator("#profileEditForm").waitFor({ state: "visible" });
    await page.locator('#v3RoleSwitcher [data-profile-role="customer"]').click();
    await page.locator("#profileEditForm").waitFor({ state: "hidden" });

    // Switching to seller keeps the customer name hidden, preserves the shared phone, and requires the store name, category and governorate.
    await page.locator('#v3RoleSwitcher [data-profile-role="merchant"]').click();
    await page.locator("#profileEditForm").waitFor({ state: "visible" });
    await page.locator("#profileStoreNameRow").waitFor({ state: "visible" });
    assert.equal(await page.locator("#profileCustomerNameRow").isVisible(), false);
    assert.equal(await page.locator("#profilePhoneRow").isVisible(), true);
    assert.equal(await page.locator("#profilePhoneInput").inputValue(), sharedPhone);
    await page.locator("#profileStoreNameInput").fill(merchantName);
    await page.locator("#profileStoreCategoryInputButton").click();
    await page.locator('#pickerList [data-pval="services"]').click();
    await page.locator("#profileStoreCityInputButton").click();
    await page.locator('#pickerList [data-pval="إب"]').click();
    await page.locator("#profileEditSave").click();
    await page.locator("#accountDlg").waitFor({ state: "hidden" });

    profile = await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}").profile);
    assert.deepEqual({
      customerName: profile.customerName,
      storeName: profile.storeName,
      phone: profile.phone,
      activeRole: profile.activeRole
    }, {
      customerName,
      storeName: merchantName,
      phone: sharedPhone,
      activeRole: "merchant"
    });

    // The plus tab is its own hub. Jobs opens a separate view; merchant tools remain on Add only.
    await page.locator("#navAdd").evaluate(button => button.click());
    await page.locator("#vAdd").waitFor({ state: "visible" });
    await page.locator("#merchantToolsPanel").waitFor({ state: "visible" });
    await page.locator("#addJobPortalCard").click();
    await page.locator("#vJobs").waitFor({ state: "visible" });
    assert.equal(await page.locator("#merchantToolsPanel").isVisible(), false);
    await page.locator("#navAdd").evaluate(button => button.click());
    await page.locator("#merchantToolsPanel").waitFor({ state: "visible" });

    // Add a shop using the same unified phone number.
    const shopName = "Dalilna E2E Shop";
    await page.locator("#merchantAddBtn").click();
    await page.locator("#dlg").waitFor({ state: "visible" });
    await page.locator("#fgovBtn").click();
    await page.locator('#pickerList [data-pval="إب"]').click();
    await page.locator("#fdistBtn").click();
    await page.locator("#pickerSearch").fill("حبيش");
    await page.locator('#pickerList [data-pval="حبيش"]').click();
    await page.locator('#f input[name="name"]').fill(shopName);
    await page.locator('#f input[name="phone"]').fill(sharedPhone);
    await page.locator("#ugcTermsAccept").check();
    await page.locator("#save").click();

    await page.waitForFunction(name => {
      const state = JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}");
      return Array.isArray(state.items) && state.items.some(item => item.name === name);
    }, shopName, { timeout: 15000 }).catch(async error => {
      const diagnostics = await page.evaluate(() => ({
        toast: document.querySelector("#toast")?.textContent || "",
        formError: document.querySelector("#ferr")?.textContent || "",
        addDialogOpen: document.querySelector("#dlg")?.open || false,
        savedItems: (JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}").items || []).map(item => item.name),
        governorate: document.querySelector("#fgov")?.value || "",
        district: document.querySelector("#fdist")?.value || "",
        phone: document.querySelector('#f input[name="phone"]')?.value || ""
      }));
      throw new Error("Shop did not persist after submit. " + JSON.stringify(diagnostics) + ". " + error.message);
    });

    await Promise.race([
      marketplacePayloadPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Marketplace POST was not observed after the local shop save.")), 10000))
    ]);

    await page.locator("#logoHome").click();
    await page.locator("#q").fill("");
    await page.locator("#scopeBtn").click();
    await page.locator('#pickerList [data-pval=""]').click();

    const savedShop = await page.evaluate(name => {
      const state = JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}");
      return (state.items || []).find(item => item.name === name) || null;
    }, shopName);
    const shopId = savedShop?.id;
    assert.ok(shopId, "The submitted shop should have a local listing identifier.");

    const shopCard = page.locator('#list .card[data-open="' + shopId + '"]').first();
    await shopCard.waitFor({ state: "visible", timeout: 15000 });
    await shopCard.locator("[data-fav]").click();
    let state = await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}"));
    assert.ok(state.items.some(item => item.id === shopId && item.name === shopName), "The new shop should be stored locally.");
    assert.ok(state.favs.includes(shopId), "The shop should be stored in directory favourites.");
    assert.equal(marketplacePayload?.title, shopName, "The shared marketplace API should receive the shop title.");
    assert.equal(marketplacePayload?.phone, sharedPhone, "The shared marketplace API should receive the shared contact number.");

    await page.reload({ waitUntil: "domcontentloaded" });
    state = await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}"));
    assert.ok(state.items.some(item => item.id === shopId), "The shop should survive an app reload.");
    assert.ok(state.favs.includes(shopId), "The favourite should survive an app reload.");
    assert.deepEqual({
      customerName: state.profile.customerName,
      storeName: state.profile.storeName,
      phone: state.profile.phone,
      activeRole: state.profile.activeRole
    }, {
      customerName,
      storeName: merchantName,
      phone: sharedPhone,
      activeRole: "merchant"
    });

    await page.locator("#accountBtn").click();
    await page.locator("#accountDlg").waitFor({ state: "visible" });
    assert.equal(await page.locator("#profileHeading").textContent(), "\u0645\u0644\u0641 \u0627\u0644\u0645\u062a\u062c\u0631");
    assert.equal(await page.locator("#profileName").textContent(), "\u0632\u0627\u0626\u0631");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}").profile.storeName), merchantName);
    await page.locator('#v3RoleSwitcher [data-profile-role="customer"]').click();
    assert.equal(await page.locator("#profileHeading").textContent(), "\u0645\u0644\u0641\u064a \u0627\u0644\u0634\u062e\u0635\u064a");
    assert.equal(await page.locator("#profileName").textContent(), "\u0632\u0627\u0626\u0631");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}").profile.customerName), customerName);
    await page.locator("#accClose").click();

    await page.locator("#navAdd").evaluate(button => button.click());
    assert.equal(await page.locator("#merchantToolsPanel").isVisible(), false);

    await page.locator("#accountBtn").click();
    await page.locator('#v3RoleSwitcher [data-profile-role="merchant"]').click();
    assert.equal(await page.locator("#profileHeading").textContent(), "\u0645\u0644\u0641 \u0627\u0644\u0645\u062a\u062c\u0631");
    assert.equal(await page.locator("#profileName").textContent(), "\u0632\u0627\u0626\u0631");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("dalilna_app_v6") || "{}").profile.storeName), merchantName);
    await page.locator("#accClose").click();
    await page.locator("#navAdd").evaluate(button => button.click());
    await page.locator("#merchantToolsPanel").waitFor({ state: "visible" });

    assert.deepEqual(pageErrors, [], "The tested browser journey should not produce uncaught JavaScript errors.");
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
