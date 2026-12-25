"use strict";
(function (root) {
  const DB_NAME = "dalilna-offline-data-v1";
  const DB_VERSION = 1;
  const STORE_NAME = "snapshots";
  const DEFAULT_TTL = 7 * 24 * 60 * 60 * 1000;
  const policies = [
    { host: "dalilna-live.onrender.com", path: "/api/places/search", ttl: 7 * 86400000 },
    { host: "dalilna-live.onrender.com", path: "/api/places/photos", ttl: 7 * 86400000 },
    { host: "dalilna-live.onrender.com", path: "/api/marketplace/listings", ttl: 3 * 86400000 },
    { host: "dalilna-live.onrender.com", path: "/api/marketplace/counts", ttl: 24 * 60 * 60 * 1000 },
    { host: "dalilna-live.onrender.com", path: "/api/marketplace/status", ttl: 24 * 60 * 60 * 1000 },
    { host: "dalilna-live.onrender.com", path: "/api/jobs", ttl: 24 * 60 * 60 * 1000 },
    { host: "dalilna-live.onrender.com", path: "/api/jobs/candidates", ttl: 24 * 60 * 60 * 1000 },
    { host: "ye-rial.com", path: "/api/v1/current/", ttl: 24 * 60 * 60 * 1000 }
  ];
  let dbPromise = null;

  function requestHeader(headers, name) {
    if (!headers) return "";
    if (typeof headers.get === "function") return headers.get(name) || "";
    const key = Object.keys(headers).find(item => item.toLowerCase() === name.toLowerCase());
    return key ? String(headers[key] || "") : "";
  }

  function cachePolicyForRequest(input, method, headers, credentials) {
    try {
      const requestCredentials = String(credentials || (input && input.credentials) || "same-origin");
      if (requestCredentials === "include") return null;
      const rawUrl = typeof input === "string" ? input : input && input.url;
      if (!rawUrl) return null;
      const parsed = new URL(rawUrl, root.location && root.location.href ? root.location.href : "https://dalilna.app/");
      const requestMethod = String(method || (input && input.method) || "GET").toUpperCase();
      if (requestMethod !== "GET" || parsed.protocol !== "https:") return null;
      if (requestHeader(headers || (input && input.headers), "Authorization")) return null;
      if (requestHeader(headers || (input && input.headers), "X-Admin-Token")) return null;
      if (requestHeader(headers || (input && input.headers), "X-Session-Token")) return null;
      if (requestHeader(headers || (input && input.headers), "Cookie")) return null;
      const policy = policies.find(item => parsed.hostname.toLowerCase() === item.host && parsed.pathname === item.path);
      if (!policy) return null;
      return { key: "http:" + parsed.origin + parsed.pathname + parsed.search, ttl: policy.ttl, url: parsed.href };
    } catch (_) {
      return null;
    }
  }

  function openDB() {
    if (!root.indexedDB || typeof root.indexedDB.open !== "function") return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(resolve => {
      let request;
      try {
        request = root.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (_) {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    }).catch(() => null);
    return dbPromise;
  }

  async function saveSnapshot(key, data, metadata) {
    const normalizedKey = String(key || "").trim();
    if (!normalizedKey) return false;
    const db = await openDB();
    if (!db) return false;
    const row = {
      key: normalizedKey,
      data,
      savedAt: Date.now(),
      metadata: metadata && typeof metadata === "object" ? metadata : {}
    };
    return new Promise(resolve => {
      try {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        transaction.objectStore(STORE_NAME).put(row);
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => resolve(false);
        transaction.onabort = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function readSnapshot(key, maxAgeMs) {
    const normalizedKey = String(key || "").trim();
    if (!normalizedKey) return null;
    const db = await openDB();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(normalizedKey);
        request.onsuccess = () => {
          const row = request.result;
          if (!row || !Object.prototype.hasOwnProperty.call(row, "data")) {
            resolve(null);
            return;
          }
          const age = Math.max(0, Date.now() - Number(row.savedAt || 0));
          const ttl = Number.isFinite(Number(maxAgeMs)) ? Number(maxAgeMs) : DEFAULT_TTL;
          if (ttl >= 0 && age > ttl) {
            resolve(null);
            return;
          }
          resolve(row);
        };
        request.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  function offlineFallbackForUrl(value) {
    let pathname = "";
    try { pathname = new URL(value, root.location?.href || "https://dalilna.app/").pathname; } catch (_) {}
    if (pathname === "/api/marketplace/listings" || pathname === "/api/jobs" || pathname === "/api/jobs/candidates") {
      return { ok: true, offline: true, items: [], count: 0 };
    }
    if (pathname === "/api/marketplace/counts") return { ok: true, offline: true, counts: {} };
    if (pathname === "/api/marketplace/status") return { ok: false, offline: true, status: "offline" };
    if (pathname === "/api/places/search" || pathname === "/api/places/photos") return { ok: true, offline: true, items: [] };
    if (pathname === "/api/v1/current/") return { status: "offline", offline: true, data: null };
    return { ok: true, offline: true, items: [] };
  }

  function createOfflineResponse(record) {
    const payload = record && Object.prototype.hasOwnProperty.call(record, "data") ? record.data : null;
    const savedAt = Number(record && record.savedAt || Date.now());
    const ageSeconds = Math.max(0, Math.floor((Date.now() - savedAt) / 1000));
    const cacheStatus = record && record.cacheStatus === "miss" ? "miss" : "hit";
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Dalilna-Offline-Cache": cacheStatus,
      "X-Dalilna-Offline-Age": String(ageSeconds)
    };
    return new Response(JSON.stringify(payload), { status: 200, headers });
  }

  async function fetchWithCache(input, init) {
    const requestInit = init || {};
    const method = String(requestInit.method || (input && input.method) || "GET").toUpperCase();
    const headers = requestInit.headers || (input && input.headers);
    const policy = cachePolicyForRequest(input, method, headers, requestInit.credentials);
    if (!policy) return fetch(input, init);
    if (requestInit.signal?.aborted) {
      const abortError = new Error("Offline data request was cancelled");
      abortError.name = "AbortError";
      throw abortError;
    }

    if (root.navigator && root.navigator.onLine === false) {
      const cached = await readSnapshot(policy.key, policy.ttl);
      if (cached) return createOfflineResponse(cached);
      return createOfflineResponse({ data: offlineFallbackForUrl(policy.url), savedAt: Date.now(), cacheStatus: "miss" });
    }

    try {
      const response = await fetch(input, init);
      if (response && response.ok && response.type !== "opaque") {
        try {
          const data = await response.clone().json();
          await saveSnapshot(policy.key, data, { url: policy.url, ttl: policy.ttl, status: response.status });
        } catch (_) {
          // A non-JSON response is returned unchanged and is never saved.
        }
      }
      return response;
    } catch (error) {
      if (requestInit.signal?.aborted) throw error;
      const cached = await readSnapshot(policy.key, policy.ttl);
      if (cached) return createOfflineResponse(cached);
      if (root.navigator && root.navigator.onLine === false) {
        return createOfflineResponse({ data: offlineFallbackForUrl(policy.url), savedAt: Date.now(), cacheStatus: "miss" });
      }
      throw error;
    }
  }

  const api = {
    cachePolicyForRequest,
    offlineFallbackForUrl,
    createOfflineResponse,
    fetchWithCache,
    saveSnapshot,
    readSnapshot,
    DB_NAME,
    STORE_NAME
  };
  root.DalilnaOffline = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
