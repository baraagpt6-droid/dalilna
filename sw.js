const CACHE_PREFIX = "dalilna-pwa-";
const CACHE_NAME = CACHE_PREFIX + "v3.2.5-native-google-credential-manager1";
const MAX_FETCH_ATTEMPTS = 3;
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./offline-data.js?v=3.1.0-offline2",
  "./app-native-bridge.js?v=3.1.0",
  "./app-update.js?v=3.1.0-store-safe1",
  "./marketplace-client.js",
  "./market-price-guide.js?v=3.1.0",
  "./market-price-guide.css?v=3.1.0",
  "./regions-yemen.js",
  "./regions-profiles.js",
  "./regional-catalog-runtime.js",
  "./smart-upgrades.css?v=3.2.2-quick-jump",
  "./smart-upgrades.js?v=3.2.2-family-order-shortcut",
  "./auth-support.css?v=3.2.5-native-google-status1",
  "./auth-support.js?v=3.2.5-native-google-credential-manager1",
  "./firebase-config.js?v=3.2.0-auth2",
  "./data-deletion.html",
  "./promo-qr.html",
  "./promo-qr.js?v=3.2.0",
  "./profile-manager.js?v=3.2.2-auth-state-listener",
  "./features-2.1.js?v=3.1.0",
  "./features-2.1.css?v=3.1.0",
  "./v3.0.0.js?v=3.1.0-profile-identity1",
  "./v3.0.0.css?v=3.1.0-profile-polish1",
  "./jobs-feed.json",
  "./market_prices_yemen.json",
  "./market_items.json",
  "./category-mapping.json",
  "./version.json",
  "./regional-catalog/manifest.json?v=3.1.0",
  "./regional-catalog/search_index_light.json?v=3.1.0-pharmacy24",
  "./privacy.html",
  "./data-deletion.html",
  "./terms.html",
  "./icons/icon.svg",
  "./fonts/readex-pro-arabic.woff2",
  "./fonts/reem-kufi-arabic.woff2",
  "./fonts/OFL-readex-pro.txt",
  "./fonts/OFL-reem-kufi.txt",
  "./market-price-images/solar-panel.svg",
  "./market-price-images/solar-inverter.svg",
  "./market-price-images/solar-battery.svg",
  "./market-price-images/gel-battery.svg",
  "./market-price-images/phone-samsung.svg",
  "./market-price-images/phone-xiaomi.svg",
  "./market-price-images/phone-iphone.svg",
  "./market-price-images/vehicle-hilux.svg",
  "./market-price-images/property-apartment.svg",
  "./market-price-images/property-shop.svg",
  "./market-price-images/laptop.svg"
];

const REQUIRED_SHELL = [
  "./index.html",
  "./manifest.json",
  "./offline-data.js?v=3.1.0-offline2",
  "./app-native-bridge.js?v=3.1.0",
  "./regions-yemen.js",
  "./regions-profiles.js",
  "./regional-catalog-runtime.js",
  "./smart-upgrades.css?v=3.2.2-quick-jump",
  "./smart-upgrades.js?v=3.2.2-family-order-shortcut",
  "./auth-support.css?v=3.2.5-native-google-status1",
  "./auth-support.js?v=3.2.5-native-google-credential-manager1",
  "./firebase-config.js?v=3.2.0-auth2",
  "./data-deletion.html",
  "./promo-qr.html",
  "./promo-qr.js?v=3.2.0",
  "./regional-catalog/manifest.json?v=3.1.0",
  "./regional-catalog/search_index_light.json?v=3.1.0-pharmacy24"
];

async function cacheOne(cache, asset) {
  const url = new URL(asset, self.registration.scope);
  const request = new Request(url.href, {
    cache: "reload",
    credentials: "same-origin"
  });
  const response = await fetch(request);
  if (!response || !response.ok || response.type === "opaque") {
    throw new Error("Offline shell resource unavailable: " + asset);
  }
  await cache.put(request, response.clone());
  return asset;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const results = await Promise.allSettled(
      APP_SHELL.map(asset => cacheOne(cache, asset))
    );
    const failed = [];

    results.forEach((result, index) => {
      if (result.status !== "rejected") return;
      const asset = APP_SHELL[index];
      failed.push(asset);
      console.warn(
        "Dalilna offline cache skipped:",
        asset,
        result.reason?.message || result.reason
      );
    });

    const requiredFailures = failed.filter(asset => REQUIRED_SHELL.includes(asset));
    if (requiredFailures.length) {
      throw new Error(
        "Required Dalilna offline shell resources failed: " +
        requiredFailures.join(", ")
      );
    }

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

function sendWarmProgress(client, progress) {
  try {
    client?.postMessage({
      type: "DALILNA_OFFLINE_WARM_PROGRESS",
      ...progress
    });
  } catch (_) {}
}

function waitForRetry(attempt) {
  return new Promise(resolve => {
    setTimeout(resolve, 250 * attempt);
  });
}

async function fetchAndCacheWithRetry(cache, request, label) {
  let lastError = null;

  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt++) {
    try {
      const existing = await cache.match(request);
      if (existing) return existing;

      const response = await fetch(request, { cache: "reload" });
      if (!response || !response.ok || response.type === "opaque") {
        throw new Error("HTTP " + (response?.status || 0));
      }

      await cache.put(request, response.clone());
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_FETCH_ATTEMPTS) {
        await waitForRetry(attempt);
      }
    }
  }

  throw new Error(
    "Unable to cache " + label + " after " + MAX_FETCH_ATTEMPTS +
    " attempts: " + (lastError?.message || lastError || "unknown error")
  );
}

async function warmOfflineCatalog(client) {
  const cache = await caches.open(CACHE_NAME);
  const manifestRequest = new Request(
    new URL("./regional-catalog/manifest.json?v=3.1.0", self.registration.scope).href
  );
  const manifestResponse = await fetchAndCacheWithRetry(
    cache,
    manifestRequest,
    "regional catalogue manifest"
  );
  const manifest = await manifestResponse.json();
  const regions = Array.isArray(manifest?.governorates)
    ? manifest.governorates
    : [];

  if (regions.length !== 22) {
    throw new Error(
      "Expected 22 governorate files but the manifest contains " + regions.length
    );
  }

  let completed = 0;
  let failed = 0;
  let next = 0;
  const total = regions.length;
  const snapshot = String(manifest.snapshotDate || "3.1.0");

  sendWarmProgress(client, {
    completed,
    total,
    failed,
    done: false,
    percent: 0
  });

  async function worker() {
    while (next < total) {
      const index = next++;
      const region = regions[index];
      const file = String(region?.file || "");

      if (!/^[A-Za-z0-9._-]+\.json$/.test(file)) {
        failed++;
        completed++;
        sendWarmProgress(client, {
          completed,
          total,
          failed,
          done: false,
          percent: Math.round(completed / total * 100),
          region: region?.name || ""
        });
        continue;
      }

      const requestUrl = new URL(
        "./regional-catalog/" + encodeURIComponent(file) +
        "?v=" + encodeURIComponent(snapshot),
        self.registration.scope
      );
      const request = new Request(requestUrl.href);

      try {
        await fetchAndCacheWithRetry(cache, request, file);
      } catch (error) {
        failed++;
        console.info(
          "Dalilna offline catalogue file could not be cached:",
          file,
          error?.message || error
        );
      } finally {
        completed++;
        sendWarmProgress(client, {
          completed,
          total,
          failed,
          done: completed === total,
          percent: Math.round(completed / total * 100),
          region: region?.name || ""
        });
      }
    }
  }

  await Promise.all([worker(), worker(), worker()]);
  const result = {
    completed,
    total,
    failed,
    snapshotDate: snapshot
  };

  sendWarmProgress(client, {
    ...result,
    done: true,
    percent: 100
  });
  return result;
}

self.addEventListener("message", event => {
  const message = event.data || {};
  if (message.type !== "DALILNA_WARM_OFFLINE_CATALOG") return;

  event.waitUntil(warmOfflineCatalog(event.source).catch(error => {
    sendWarmProgress(event.source, {
      completed: 0,
      total: 22,
      failed: 1,
      done: true,
      percent: 0,
      error: error?.message || "warmup_failed"
    });
  }));
});

async function networkUpdate(request, cache) {
  const response = await fetch(request, { cache: "no-store" });
  if (response && response.ok && response.type !== "opaque") {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const apiPrefix = new URL("./api/", self.registration.scope).pathname;
  if (url.pathname.startsWith(apiPrefix)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(
            new Request(new URL("./index.html", self.registration.scope).href),
            response.clone()
          );
        }
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        const cached =
          await cache.match(request) ||
          await cache.match(new URL("./index.html", self.registration.scope).href) ||
          await cache.match(new URL("./", self.registration.scope).href);

        return cached || new Response(
          "دليلنا غير متاح في هذه اللحظة. افتح التطبيق مرة أخرى بعد الاتصال بالإنترنت.",
          {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          }
        );
      }
    })());
    return;
  }

  const isRegionalData = url.pathname.includes("/regional-catalog/");
  const isFreshnessSensitive = isRegionalData
    || url.pathname.endsWith("/version.json")
    || url.pathname.endsWith("/jobs-feed.json")
    || url.pathname.endsWith("/market_prices_yemen.json")
    || url.pathname.endsWith("/market_items.json")
    || url.pathname.endsWith("/app-update.js")
    || url.pathname.endsWith("/profile-manager.js");

  if (isFreshnessSensitive) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);

      if (cached) {
        event.waitUntil(networkUpdate(request, cache).catch(() => {}));
        return cached;
      }

      try {
        return await networkUpdate(request, cache);
      } catch (_) {
        return Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response && response.ok && response.type !== "opaque") {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      return Response.error();
    }
  })());
});
