(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.DalilnaAuthSupport = api;
    try { root.__DALILNA_WELCOME_PENDING = !root.localStorage.getItem("dalilna-welcome-choice-v1"); }
    catch (_) { root.__DALILNA_WELCOME_PENDING = false; }
  }
  if (root && root.document) {
    const start = () => api.initialize(root);
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const AUTH_KEY = "dalilna-local-auth-v1";
  const SESSION_KEY = "dalilna-local-auth-session-v1";
  const ACCOUNT_DATA_KEY = "dalilna-local-account-data-v1";
  const WELCOME_KEY = "dalilna-welcome-choice-v1";
  const DEFAULT_SUPPORT_NUMBER = "60183762776";
  const LEGACY_TEST_NUMBERS = new Set(["967" + "777" + "000000", "967" + "770" + "000000"]);
  const PASSWORD_ITERATIONS = 180000;
  const SUPPORT_CHANNELS = Object.freeze([
    Object.freeze({
      key: "asia",
      title: "خدمة العملاء والدعم الفني — آسيا وماليزيا",
      phoneDisplay: "+60 18-376 2776",
      phoneDigits: "60183762776",
      tel: "tel:+60183762776",
      whatsapp: "https://wa.me/60183762776"
    }),
    Object.freeze({
      key: "middleEast",
      title: "خدمة العملاء وإدارة الأنشطة — تركيا والشرق الأوسط",
      phoneDisplay: "+90 536 564 87 31",
      phoneDigits: "905365648731",
      tel: "tel:+905365648731",
      whatsapp: "https://wa.me/905365648731"
    })
  ]);

  function digits(value) {
    return String(value ?? "").replace(/[^\d]/g, "");
  }

  function findSupportChannel(key) {
    return SUPPORT_CHANNELS.find(channel => channel.key === key) || SUPPORT_CHANNELS[0];
  }

  function buildSupportWhatsAppUrl(key, message) {
    const channel = findSupportChannel(key);
    return channel.whatsapp + "?text=" + encodeURIComponent(String(message || "مرحباً، أحتاج إلى مساعدة من فريق دعم دليلنا — خدمة العملاء."));
  }

  function isLegacyDemoPhone(value) {
    return LEGACY_TEST_NUMBERS.has(digits(value));
  }

  function resolveSupportNumber(value) {
    const normalized = digits(value);
    if (LEGACY_TEST_NUMBERS.has(normalized)) return DEFAULT_SUPPORT_NUMBER;
    return SUPPORT_CHANNELS.some(channel => channel.phoneDigits === normalized)
      ? normalized
      : DEFAULT_SUPPORT_NUMBER;
  }

  function isEnabledFlag(value) {
    if (value === true || value === 1) return true;
    return ["true", "1", "yes", "enabled", "نعم", "مفعل", "مفعّل"].includes(
      String(value ?? "").trim().toLowerCase()
    );
  }

  function buildReferralMessage(data) {
    const row = data || {};
    const business = String(row.businessName || "النشاط").trim();
    const perk = String(row.expatPerk || "").trim();
    return [
      "مرحباً، وصلت إليكم من تطبيق دليلنا — دليل اليمن.",
      "أرغب في الاستفادة من الميزة المعلنة للمغتربين والتواصل معكم مباشرة.",
      perk ? "الميزة المنشورة: " + perk : "",
      "النشاط: " + business,
      "يرجى تأكيد التفاصيل والتوفر قبل الاتفاق."
    ].filter(Boolean).join("\n");
  }

  function safeStorage(root, key) {
    try {
      const value = root.localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch (_) {
      return null;
    }
  }

  function writeStorage(root, key, value) {
    try {
      root.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  }

  function hexToBytes(value) {
    if (!/^(?:[a-f0-9]{2})+$/i.test(String(value || ""))) return null;
    const clean = String(value);
    const bytes = new Uint8Array(clean.length / 2);
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
    }
    return bytes;
  }

  async function derivePasswordHash(root, password, salt, iterations) {
    if (!root.crypto?.subtle || !root.crypto?.getRandomValues) {
      throw new Error("secure-crypto-unavailable");
    }
    const encoder = new TextEncoder();
    const key = await root.crypto.subtle.importKey(
      "raw",
      encoder.encode(String(password)),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await root.crypto.subtle.deriveBits({
      name: "PBKDF2",
      salt,
      iterations: Number(iterations) || PASSWORD_ITERATIONS,
      hash: "SHA-256"
    }, key, 256);
    return new Uint8Array(bits);
  }

  async function registerLocalAccount(root, data) {
    const displayName = String(data.displayName || "").trim().slice(0, 80);
    const identity = String(data.identity || "").trim().toLowerCase().slice(0, 160);
    const password = String(data.password || "");
    if (!displayName) throw new Error("name-required");
    if (!(identity.includes("@") ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity) : digits(identity).length >= 9)) {
      throw new Error("identity-invalid");
    }
    if (password.length < 8) throw new Error("password-too-short");
    if (!root.crypto?.getRandomValues || !root.crypto?.subtle) throw new Error("secure-crypto-unavailable");
    const existing = safeStorage(root, AUTH_KEY);
    if (existing?.identity === identity) throw new Error("account-exists");
    const salt = root.crypto.getRandomValues(new Uint8Array(16));
    const hash = await derivePasswordHash(root, password, salt, PASSWORD_ITERATIONS);
    const credential = {
      displayName,
      identity,
      salt: bytesToHex(salt),
      hash: bytesToHex(hash),
      iterations: PASSWORD_ITERATIONS,
      createdAt: new Date().toISOString()
    };
    if (!writeStorage(root, AUTH_KEY, credential)) throw new Error("storage-unavailable");
    return credential;
  }

  async function verifyLocalAccount(root, identity, password) {
    const credential = safeStorage(root, AUTH_KEY);
    const normalizedIdentity = String(identity || "").trim().toLowerCase();
    if (!credential || credential.identity !== normalizedIdentity) return null;
    const salt = hexToBytes(credential.salt);
    const expected = hexToBytes(credential.hash);
    if (!salt || !expected || !Number.isInteger(Number(credential.iterations))) return null;
    const actual = await derivePasswordHash(root, password, salt, credential.iterations);
    if (actual.length !== expected.length) return null;
    let difference = 0;
    for (let index = 0; index < actual.length; index++) difference |= actual[index] ^ expected[index];
    return difference === 0 ? credential : null;
  }

  async function resetLocalAccountPassword(root, identity, newPassword) {
    const normalizedIdentity = String(identity || "").trim().toLowerCase();
    const credential = safeStorage(root, AUTH_KEY);
    if (!credential || credential.identity !== normalizedIdentity) throw new Error("account-not-found");
    if (String(newPassword || "").length < 8) throw new Error("password-too-short");
    if (!root.crypto?.getRandomValues || !root.crypto?.subtle) throw new Error("secure-crypto-unavailable");
    const salt = root.crypto.getRandomValues(new Uint8Array(16));
    const hash = await derivePasswordHash(root, newPassword, salt, PASSWORD_ITERATIONS);
    const updated = {
      ...credential,
      salt: bytesToHex(salt),
      hash: bytesToHex(hash),
      iterations: PASSWORD_ITERATIONS,
      passwordUpdatedAt: new Date().toISOString()
    };
    if (!writeStorage(root, AUTH_KEY, updated)) throw new Error("storage-unavailable");
    return updated;
  }

  function isFirebaseConfigReady(config) {
    return Boolean(config && typeof config === "object" &&
      ["apiKey", "authDomain", "projectId", "appId"].every(key =>
        typeof config[key] === "string" && config[key].trim().length > 0
      ));
  }
  const GOOGLE_NATIVE_UPDATE_REQUIRED_MESSAGE =
    "تسجيل الدخول عبر Google داخل التطبيق يتطلب تحديث التطبيق القادم. يمكنك حالياً الدخول أو إنشاء حساب بالبريد الإلكتروني وكلمة المرور.";

  async function signInWithNativeGoogleIdToken(cloudAuth, firebaseAuthNamespace, idToken) {
    const token = typeof idToken === "string" ? idToken : "";
    if (!token.trim()) throw new Error("auth/no-user-credential");

    const googleProvider = firebaseAuthNamespace?.GoogleAuthProvider;
    if (!googleProvider || typeof googleProvider.credential !== "function") {
      throw new Error("firebase-google-provider-unavailable");
    }
    if (!cloudAuth || typeof cloudAuth.signInWithCredential !== "function") {
      throw new Error("firebase-auth-unavailable");
    }

    const credential = googleProvider.credential(token);
    const result = await cloudAuth.signInWithCredential(credential);
    if (!result?.user) throw new Error("auth/no-user-credential");
    return result.user;
  }

  async function startGoogleAuthentication(root, cloudAuth, provider, onUnsupportedNative) {
    const nativeBridge = root?.DalilnaNative;
    if (nativeBridge) {
      if (typeof nativeBridge.startGoogleSignIn !== "function") {
        if (typeof onUnsupportedNative === "function") {
          onUnsupportedNative(GOOGLE_NATIVE_UPDATE_REQUIRED_MESSAGE);
        }
        return { mode: "native-unavailable" };
      }
      await nativeBridge.startGoogleSignIn();
      return { mode: "native" };
    }

    const result = await cloudAuth.signInWithPopup(provider);
    if (!result?.user) {
      throw new Error("auth/no-user-credential");
    }
    return { mode: "web", user: result.user };
  }

  function shouldShowWelcome(options) {
    const state = options || {};
    if (state.hasChoice) return false;
    return !(state.firebaseConfigured && state.online !== false && !state.authStateResolved);
  }

  async function deleteFirebaseAccount(user, reauthenticate) {
    if (!user || typeof user.delete !== "function") {
      throw new Error("firebase-account-not-found");
    }
    try {
      await user.delete();
      return true;
    } catch (error) {
      if (error?.code !== "auth/requires-recent-login") throw error;
      if (typeof reauthenticate !== "function") {
        throw new Error("firebase-reauthentication-required");
      }
      await reauthenticate(user);
      await user.delete();
      return true;
    }
  }

  function buildProviderProfile(user) {
    if (!user || typeof user.uid !== "string" || !user.uid.trim()) return null;
    const providers = Array.isArray(user.providerData) ? user.providerData : [];
    const provider = providers.find(item => item && item.providerId)?.providerId || "google.com";
    return {
      uid: user.uid,
      email: String(user.email || "").trim(),
      displayName: String(user.displayName || user.email || "مستخدم دليلنا").trim(),
      photoURL: String(user.photoURL || "").trim(),
      provider
    };
  }

  function getCachedProviderProfile(root) {
    const target = root || (typeof window !== "undefined" ? window : null);
    return target ? safeStorage(target, "dalilna-firebase-profile-v1") : null;
  }

  function resolveAccountIdentity(firebaseProfile, authState, localSession) {
    if (firebaseProfile && firebaseProfile.uid && authState !== "guest") {
      return {
        state: "connected",
        displayName: String(firebaseProfile.displayName || firebaseProfile.email || "مستخدم دليلنا").trim(),
        email: String(firebaseProfile.email || "").trim(),
        isConnected: true
      };
    }
    if (authState === "guest") {
      return { state: "guest", displayName: "زائر", email: "", isConnected: false };
    }
    if (authState === "checking") {
      return { state: "checking", displayName: "جارٍ التحقق من الحساب", email: "", isConnected: false };
    }
    if (authState === "local" && localSession?.mode === "local") {
      return {
        state: "local",
        displayName: String(localSession.displayName || "مستخدم محلي").trim(),
        email: String(localSession.identity || "").trim(),
        isConnected: false
      };
    }
    return { state: "guest", displayName: "زائر", email: "", isConnected: false };
  }

  function clearProviderSessionStorage(root) {
    if (!root) return false;
    try {
      root.localStorage.removeItem("dalilna-firebase-profile-v1");
      root.localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
    root.DALILNA_AUTH_PROFILE = null;
    root.DALILNA_AUTH_STATE = "guest";
    root.DALILNA_AUTH_IDENTITY = resolveAccountIdentity(null, "guest", null);
    return true;
  }

  function deleteLocalAccount(root, identity) {
    const normalizedIdentity = String(identity || "").trim().toLowerCase();
    const session = safeStorage(root, SESSION_KEY);
    const credential = safeStorage(root, AUTH_KEY);
    if (!normalizedIdentity || session?.mode !== "local" ||
        String(session.identity || "").toLowerCase() !== normalizedIdentity ||
        String(credential?.identity || "").toLowerCase() !== normalizedIdentity) {
      throw new Error("local-account-not-found");
    }
    const accounts = safeStorage(root, ACCOUNT_DATA_KEY) || {};
    delete accounts[normalizedIdentity];
    try {
      if (Object.keys(accounts).length) {
        if (!writeStorage(root, ACCOUNT_DATA_KEY, accounts)) throw new Error("storage-unavailable");
      } else {
        root.localStorage.removeItem(ACCOUNT_DATA_KEY);
      }
      root.localStorage.removeItem("dalilna-marketplace-favs-v1");
      root.localStorage.removeItem("dalilna-job-favs-v1");
      root.DALILNA_V3_BRIDGE?.restoreDirectoryFavorites?.([]);
      root.DALILNA_V3_BRIDGE?.saveProfile?.({
        customerName: "",
        customerCity: "",
        storeName: "",
        storeCategory: "",
        storeCity: "",
        storeArea: "",
        merchantCreatedAt: 0,
        phone: "",
        activeRole: "customer"
      });
      root.localStorage.removeItem(AUTH_KEY);
      clearProviderSessionStorage(root);
    } catch (_) {
      throw new Error("storage-unavailable");
    }
    return true;
  }

  function initialize(root) {
    const doc = root.document;
    if (doc.documentElement.dataset.authSupportReady === "true") return;
    doc.documentElement.dataset.authSupportReady = "true";

    const $ = selector => doc.querySelector(selector);
    const welcome = $("#dalilnaWelcomeScreen");
    const supportDialog = $("#supportCenterDialog");
    const recoveryPanel = $("#authRecoveryPanel");
    const form = $("#localAuthForm");
    let authMode = "login";
    let welcomeTimer = 0;
    let accountDraftTimer = 0;
    let nativeGooglePending = false;

    const toast = message => {
      let node = $("#smartUpgradeToast");
      if (!node) {
        node = doc.createElement("div");
        node.id = "smartUpgradeToast";
        node.className = "smart-upgrade-toast";
        node.setAttribute("role", "status");
        node.setAttribute("aria-live", "polite");
        doc.body.appendChild(node);
      }
      node.textContent = message;
      node.classList.add("is-visible");
      root.clearTimeout(node._authTimer);
      node._authTimer = root.setTimeout(() => node.classList.remove("is-visible"), 3000);
    };

    const googleStatus = $("#authGoogleStatus");
    const showGoogleStatus = (message, state = "info") => {
      const text = String(message || "").trim();
      if (!googleStatus) {
        if (text) toast(text);
        return;
      }
      googleStatus.textContent = text;
      googleStatus.dataset.state = state;
      googleStatus.hidden = !text;
      if (text && typeof googleStatus.scrollIntoView === "function") {
        googleStatus.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    };

    let firebaseAuth = null;
    let firebaseAuthLoading = null;
    let firebasePersistenceReady = Promise.resolve();
    const firebaseConfig = isFirebaseConfigReady(root.DALILNA_FIREBASE_CONFIG)
      ? root.DALILNA_FIREBASE_CONFIG
      : null;
    let firebaseAuthStateResolved = !firebaseConfig || root.navigator.onLine === false;
    let signingOut = false;
    if (!root.DALILNA_AUTH_STATE) {
      root.DALILNA_AUTH_STATE = firebaseConfig ? "checking" : "guest";
      root.DALILNA_AUTH_IDENTITY = resolveAccountIdentity(null, root.DALILNA_AUTH_STATE, null);
    }

    function loadFirebaseScript(url) {
      return new Promise((resolve, reject) => {
        const script = doc.createElement("script");
        let settled = false;
        const timeout = root.setTimeout(() => {
          if (settled) return;
          settled = true;
          script.remove();
          reject(new Error("firebase-sdk-timeout"));
        }, 12000);
        const finish = error => {
          if (settled) return;
          settled = true;
          root.clearTimeout(timeout);
          if (error) {
            script.remove();
            reject(error);
          } else {
            resolve();
          }
        };
        script.src = url;
        script.async = true;
        script.crossOrigin = "anonymous";
        script.onload = () => finish();
        script.onerror = () => finish(new Error("firebase-sdk-unavailable"));
        doc.head.appendChild(script);
      });
    }

    async function loadFirebaseSdk() {
      if (!root.firebase?.initializeApp || !root.firebase?.auth) {
        if (!root.firebase?.initializeApp) {
          await loadFirebaseScript("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
        }
        if (!root.firebase?.auth) {
          await loadFirebaseScript("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth-compat.js");
        }
      }
      if (!root.firebase?.initializeApp || !root.firebase?.auth) {
        throw new Error("firebase-sdk-unavailable");
      }
      return root.firebase;
    }

    function applyProviderProfile(profile) {
      const localSession = profile ? null : safeStorage(root, SESSION_KEY);
      const authState = profile?.uid ? "connected" :
        (localSession?.mode === "local" ? "local" : "guest");
      const identity = resolveAccountIdentity(profile, authState, localSession);
      root.DALILNA_AUTH_PROFILE = profile || null;
      root.DALILNA_AUTH_STATE = identity.state;
      root.DALILNA_AUTH_IDENTITY = identity;

      const avatar = $("#accountAvatar");
      const icon = $("#accountBtn svg");
      const accountButton = $("#accountBtn");
      const accountLabel = $("#accountLbl");
      const accountEmail = $("#accountEmailLbl");
      const accountConnectedBadge = $("#accountConnectedBadge");
      const photo = profile && /^https:\/\//i.test(String(profile.photoURL || "")) ? profile.photoURL : "";
      if (avatar) {
        if (photo) {
          avatar.src = photo;
          avatar.hidden = false;
          if (icon) icon.hidden = true;
        } else {
          avatar.removeAttribute("src");
          avatar.hidden = true;
          if (icon) icon.hidden = false;
        }
      }
      const headerLabel = identity.isConnected || identity.state === "local" ? identity.displayName : "دخول";
      if (accountLabel) accountLabel.textContent = headerLabel;
      if (accountEmail) {
        accountEmail.textContent = identity.isConnected ? identity.email : "";
        accountEmail.hidden = !identity.isConnected || !identity.email;
        accountEmail.dir = "ltr";
      }
      if (accountConnectedBadge) {
        accountConnectedBadge.hidden = !identity.isConnected;
        accountConnectedBadge.textContent = identity.isConnected ? "حساب متصل" : "";
      }
      if (accountButton) {
        accountButton.title = identity.isConnected
          ? identity.displayName + " — " + identity.email
          : identity.state === "local" ? identity.displayName : "تسجيل الدخول";
        accountButton.setAttribute("aria-label", accountButton.title);
        accountButton.dataset.authState = identity.state;
      }

      const profileAvatar = $("#profileAvatar");
      const profileAvatarFallback = $("#profileAvatarFallback");
      if (profileAvatar) {
        if (photo) {
          profileAvatar.src = photo;
          profileAvatar.hidden = false;
        } else {
          profileAvatar.removeAttribute("src");
          profileAvatar.hidden = true;
        }
      }
      if (profileAvatarFallback) profileAvatarFallback.hidden = Boolean(photo);

      const profileName = $("#profileName");
      const profileContact = $("#profileContact");
      const profileEmail = $("#profileEmail");
      const profileBadge = $("#profileBadge");
      const logoutButton = $("#profileLogoutBtn");
      const deleteAccountButton = $("#profileDeleteAccountBtn");
      const localAuthButton = $("#openLocalAuth");
      if (profileName) profileName.textContent = identity.displayName;
      if (profileContact) profileContact.textContent = identity.isConnected
        ? identity.email
        : identity.state === "local" ? identity.email || "حساب محلي على هذا الجهاز" : "سجّل الدخول لمزامنة حسابك";
      if (profileEmail) {
        profileEmail.textContent = identity.email || (identity.state === "guest" ? "لم تسجّل الدخول بعد" : "حساب محلي");
        profileEmail.hidden = !identity.email;
        profileEmail.dir = identity.email ? "ltr" : "rtl";
      }
      if (profileBadge) {
        profileBadge.textContent = identity.isConnected ? "حساب متصل" : identity.state === "local" ? "حساب محلي" : "زائر";
        profileBadge.dataset.state = identity.state;
        profileBadge.classList.toggle("is-connected", identity.isConnected);
      }
      if (logoutButton) logoutButton.hidden = identity.state === "guest";
      if (deleteAccountButton) deleteAccountButton.hidden = !identity.isConnected && identity.state !== "local";
      if (localAuthButton) {
        localAuthButton.hidden = identity.state !== "guest";
        localAuthButton.textContent = "تسجيل الدخول";
      }
      const greeting = $("#authWelcomeGreeting");
      if (greeting && identity.isConnected) greeting.textContent = "مرحباً بك " + identity.displayName;
      root.dispatchEvent?.(new root.CustomEvent("dalilna:auth-profile", { detail: {
        profile: profile || null,
        identity,
        state: identity.state
      }}));
    }

    function completeProviderSession(user, options) {
      const profile = buildProviderProfile(user);
      if (!profile) return false;
      writeStorage(root, "dalilna-firebase-profile-v1", profile);
      writeStorage(root, SESSION_KEY, {
        mode: "firebase",
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        photoURL: profile.photoURL,
        provider: profile.provider,
        signedInAt: new Date().toISOString()
      });
      applyProviderProfile(profile);
      markWelcomeChoice("firebase");
      hideWelcome();
      if (!options?.silent) {
        toast("تم تسجيل الدخول.");
      }
      return true;
    }

    function createFirebaseAuth() {
      const app = root.firebase.apps?.find(item => item.name === "[DEFAULT]") ||
        root.firebase.initializeApp(firebaseConfig);
      if (app.options?.projectId && app.options.projectId !== firebaseConfig.projectId) {
        throw new Error("firebase-project-mismatch");
      }
      const auth = app.auth();
      firebasePersistenceReady = auth.setPersistence(root.firebase.auth.Auth.Persistence.LOCAL);
      firebasePersistenceReady.catch(() => toast("تعذر حفظ جلسة المصادقة على هذا الجهاز."));
      auth.onAuthStateChanged(user => {
        firebaseAuthStateResolved = true;
        if (signingOut) {
          if (!user) {
            clearProviderSessionStorage(root);
            applyProviderProfile(null);
            signingOut = false;
          }
          return;
        }
        if (user) {
          completeProviderSession(user, { silent: true });
        } else {
          const localSession = safeStorage(root, SESSION_KEY);
          if (localSession?.mode === "local") {
            applyProviderProfile(null);
          } else {
            clearProviderSessionStorage(root);
            applyProviderProfile(null);
          }
        }
      }, () => {
        firebaseAuthStateResolved = true;
        if (safeStorage(root, SESSION_KEY)?.mode !== "local") {
          clearProviderSessionStorage(root);
        }
        applyProviderProfile(null);
        toast("تعذر التحقق من جلسة الحساب السحابي.");
      });
      auth.getRedirectResult().then(result => {
        if (result?.user) completeProviderSession(result.user);
      }).catch(error => {
        if (error?.code && error.code !== "auth/no-auth-event") {
          toast(firebaseErrorMessage(error));
        }
      });
      return auth;
    }

    function getFirebaseAuth() {
      if (firebaseAuth) return Promise.resolve(firebaseAuth);
      if (!firebaseConfig || root.navigator.onLine === false) return Promise.resolve(null);
      if (!firebaseAuthLoading) {
        firebaseAuthLoading = loadFirebaseSdk()
          .then(createFirebaseAuth)
          .then(auth => {
            firebaseAuth = auth;
            return auth;
          })
          .catch(error => {
            firebaseAuthLoading = null;
            firebaseAuthStateResolved = true;
            if (safeStorage(root, SESSION_KEY)?.mode !== "local") {
              clearProviderSessionStorage(root);
            }
            applyProviderProfile(null);
            toast(error?.message === "firebase-sdk-timeout" || error?.message === "firebase-sdk-unavailable"
              ? "تعذر تحميل خدمة الحسابات. تحقق من الاتصال ثم حاول مرة أخرى."
              : "تعذر تهيئة خدمة الحسابات السحابية. تحقق من إعداد Firebase.");
            return null;
          });
      }
      return firebaseAuthLoading;
    }

    function firebaseErrorMessage(error) {
      const messages = {
        "auth/email-already-in-use": "هذا البريد مرتبط بحساب موجود. سجّل الدخول بدلاً من إنشاء حساب جديد.",
        "auth/invalid-email": "أدخل بريداً إلكترونياً صحيحاً.",
        "auth/invalid-credential": "البريد أو كلمة المرور غير صحيحة.",
        "auth/user-not-found": "لا يوجد حساب بهذا البريد.",
        "auth/wrong-password": "كلمة المرور غير صحيحة.",
        "auth/weak-password": "اختر كلمة مرور من 8 أحرف على الأقل.",
        "auth/network-request-failed": "تعذر الاتصال بخدمة الحسابات. تحقق من الإنترنت.",
        "auth/popup-closed-by-user": "أُغلقت نافذة Google قبل اكتمال تسجيل الدخول.",
        "auth/popup-blocked": "حظر المتصفح نافذة Google. اسمح بالنوافذ المنبثقة لهذا الموقع، أو عطّل Shields ومانع التتبع وقيود الخصوصية له، ثم أعد المحاولة. يمكنك أيضاً الدخول بالبريد وكلمة المرور.",
        "auth/cancelled-popup-request": "أُلغيت نافذة تسجيل Google السابقة. أعد المحاولة.",
        "auth/operation-not-supported-in-this-environment": "هذا المتصفح أو وضع التصفح الحالي لا يدعم نافذة Google. افتح الموقع في متصفح عادي مع السماح بالنوافذ المنبثقة، أو استخدم البريد وكلمة المرور.",
        "auth/web-storage-unsupported": "منع المتصفح تخزين بيانات الموقع اللازمة لتسجيل Google. اسمح بملفات الارتباط وبيانات الموقع لهذا النطاق وخفف قيود الخصوصية له، أو استخدم البريد وكلمة المرور.",
        "auth/no-user-credential": "لم يرجع Google بيانات الحساب. أغلق نافذة التسجيل ثم أعد المحاولة.",
        "auth/unauthorized-domain": "هذا النطاق غير مضاف إلى النطاقات المسموح بها في Firebase.",
        "auth/operation-not-allowed": "فعّل مزود تسجيل الدخول المطلوب في Firebase Authentication."
      };
      return messages[error?.code] || "تعذر إكمال المصادقة. حاول مرة أخرى.";
    }

    function clearNativeGoogleCredentialState() {
      try {
        const nativeBridge = root.DalilnaNative;
        if (nativeBridge && typeof nativeBridge.clearGoogleCredentialState === "function") {
          nativeBridge.clearGoogleCredentialState();
        }
      } catch (_) { }
    }

    function reportNativeGoogleError(message) {
      nativeGooglePending = false;
      const button = $("#authGoogleButton");
      if (button) button.disabled = false;

      const candidate = String(message || "تعذر تسجيل الدخول عبر Google. أعد المحاولة أو استخدم البريد وكلمة المرور.")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 320);
      const codeMatch = candidate.match(/\(رمز:\s*(CRED_[A-Z_]+)\)\.?$/);
      const allowedCodes = new Set([
        "CRED_NO_ACCOUNT",
        "CRED_PROVIDER_MISSING",
        "CRED_UNSUPPORTED",
        "CRED_INTERRUPTED",
        "CRED_CANCELLED",
        "CRED_CUSTOM",
        "CRED_NETWORK",
        "CRED_INIT_FAILED",
        "CRED_UNKNOWN",
        "CRED_CONFIG",
        "CRED_UNTRUSTED_ORIGIN"
      ]);
      const safeMessage = codeMatch && allowedCodes.has(codeMatch[1])
        ? candidate.replace(/\(رمز:[^)]+\)\.?$/, "(رمز: " + codeMatch[1] + ").")
        : candidate.replace(/\s*\(رمز:[^)]+\)\.?$/, "");
      showGoogleStatus(safeMessage, "error");
    }

    async function acceptNativeGoogleIdToken(idToken) {
      const token = typeof idToken === "string" ? idToken : "";
      if (!token.trim()) {
        reportNativeGoogleError("لم يُرجع Google رمز التحقق المطلوب. أعد اختيار الحساب.");
        return false;
      }

      try {
        const auth = await getFirebaseAuth();
        if (!auth) throw new Error("firebase-auth-unavailable");
        await firebasePersistenceReady;
        const user = await signInWithNativeGoogleIdToken(auth, root.firebase?.auth, token);
        completeProviderSession(user);
        showGoogleStatus("");
        return true;
      } catch (error) {
        reportNativeGoogleError(firebaseErrorMessage(error));
        return false;
      } finally {
        nativeGooglePending = false;
        const button = $("#authGoogleButton");
        if (button) button.disabled = false;
      }
    }

    root.DalilnaAuthSupport.acceptNativeGoogleIdToken = acceptNativeGoogleIdToken;
    root.DalilnaAuthSupport.reportNativeGoogleError = reportNativeGoogleError;

    function signOutProvider() {
      signingOut = true;
      clearProviderSessionStorage(root);
      applyProviderProfile(null);
      markWelcomeChoice("guest");
      const finish = () => {
        clearProviderSessionStorage(root);
        clearNativeGoogleCredentialState();
        applyProviderProfile(null);
        signingOut = false;
        toast("تم تسجيل الخروج. أنت الآن تتصفح كزائر.");
      };
      return getFirebaseAuth().then(auth => auth ? auth.signOut() : null)
        .then(finish)
        .catch(error => {
          signingOut = false;
          if (firebaseAuth?.currentUser) {
            completeProviderSession(firebaseAuth.currentUser, { silent: true });
          } else {
            clearProviderSessionStorage(root);
            applyProviderProfile(null);
          }
          throw error;
        });
    }

    async function reauthenticateFirebaseUser(user) {
      const providers = Array.isArray(user?.providerData) ? user.providerData : [];
      const providerIds = providers.map(provider => provider?.providerId).filter(Boolean);
      if (providerIds.includes("google.com")) {
        if (typeof user.reauthenticateWithPopup !== "function" || !root.firebase?.auth?.GoogleAuthProvider) {
          throw new Error("firebase-reauthentication-required");
        }
        await user.reauthenticateWithPopup(new root.firebase.auth.GoogleAuthProvider());
        return;
      }
      if (providerIds.includes("password")) {
        if (typeof user.reauthenticateWithCredential !== "function" || !root.firebase?.auth?.EmailAuthProvider) {
          throw new Error("firebase-reauthentication-required");
        }
        const password = String(root.prompt?.("أعد إدخال كلمة مرور حسابك لتأكيد الحذف.") || "");
        if (!password) throw new Error("firebase-reauthentication-cancelled");
        const credential = root.firebase.auth.EmailAuthProvider.credential(user.email, password);
        await user.reauthenticateWithCredential(credential);
        return;
      }
      throw new Error("firebase-reauthentication-required");
    }

    async function deleteSignedInAccount() {
      const button = $("#profileDeleteAccountBtn");
      const session = safeStorage(root, SESSION_KEY);
      if (session?.mode === "local") {
        if (!root.confirm?.("سيُحذف الحساب المحلي وكلمة مروره ومسوداته ومفضلاته المحفوظة لهذا الحساب من هذا الجهاز. هل تريد المتابعة؟")) {
          return;
        }
        if (button) button.disabled = true;
        try {
          deleteLocalAccount(root, session.identity);
          markWelcomeChoice("guest");
          applyProviderProfile(null);
          closeDialog($("#accountDlg"));
          toast("تم حذف الحساب المحلي وبياناته المحفوظة على هذا الجهاز.");
        } catch (error) {
          toast(error?.message === "storage-unavailable"
            ? "تعذر إزالة كل بيانات الحساب من تخزين الجهاز."
            : "لم يتم العثور على الحساب المحلي الحالي لحذفه.");
        } finally {
          if (button) button.disabled = false;
        }
        return;
      }

      if (button) button.disabled = true;
      try {
        const auth = await getFirebaseAuth();
        const user = auth?.currentUser;
        if (!user) {
          toast("لا يوجد حساب سحابي متصل لحذفه.");
          return;
        }
        if (!root.confirm?.("سيُحذف حسابك السحابي نهائياً من Firebase وتُزال بيانات جلسته من هذا الجهاز. لا يمكن التراجع عن هذه العملية. هل تريد المتابعة؟")) {
          return;
        }
        await deleteFirebaseAccount(user, reauthenticateFirebaseUser);
        clearProviderSessionStorage(root);
        clearNativeGoogleCredentialState();
        markWelcomeChoice("guest");
        applyProviderProfile(null);
        closeDialog($("#accountDlg"));
        toast("تم حذف حسابك السحابي. ستتمكن من متابعة التصفح كزائر.");
      } catch (error) {
        const code = error?.code || error?.message;
        const messages = {
          "auth/requires-recent-login": "تسجيل الدخول انتهت صلاحيته. أعد تسجيل الدخول ثم حاول حذف الحساب.",
          "firebase-reauthentication-required": "أعد تسجيل الدخول عبر طريقة الحساب نفسها ثم أعد طلب الحذف.",
          "firebase-reauthentication-cancelled": "أُلغي تأكيد حذف الحساب. لم يُحذف الحساب.",
          "auth/wrong-password": "كلمة المرور غير صحيحة. لم يُحذف الحساب.",
          "auth/popup-closed-by-user": "أُغلقت نافذة Google. لم يُحذف الحساب."
        };
        toast(messages[code] || firebaseErrorMessage(error));
      } finally {
        if (button) button.disabled = false;
      }
    }

    const openDialog = dialog => {
      if (!dialog) return;
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
        doc.body.classList.add("dialog-fallback-open");
      }
    };

    const closeDialog = dialog => {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else {
        dialog.removeAttribute("open");
        doc.body.classList.remove("dialog-fallback-open");
      }
    };

    const showWelcome = mode => {
      if (!welcome) return;
      authMode = mode === "register" ? "register" : "login";
      welcome.dataset.authMode = authMode;
      welcome.hidden = false;
      welcome.setAttribute("aria-hidden", "false");
      doc.body.classList.add("dalilna-auth-open");
      doc.body.classList.remove("dalilna-auth-closing");
      syncAuthMode();
      if (recoveryPanel) recoveryPanel.hidden = true;
      const identity = $("#authIdentity");
      if (identity) identity.value = "";
      const password = $("#authPassword");
      if (password) password.value = "";
    };

    const hideWelcome = () => {
      if (!welcome) return;
      welcome.classList.add("is-leaving");
      doc.body.classList.add("dalilna-auth-closing");
      root.setTimeout(() => {
        welcome.hidden = true;
        welcome.classList.remove("is-leaving");
        welcome.setAttribute("aria-hidden", "true");
        doc.body.classList.remove("dalilna-auth-open", "dalilna-auth-closing");
      }, root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? 0 : 180);
    };

    const markWelcomeChoice = mode => {
      try { root.localStorage.setItem(WELCOME_KEY, mode); } catch (_) {}
      root.__DALILNA_WELCOME_PENDING = false;
      root.DALILNA_V3_BRIDGE?.dismissFirstRun?.();
    };

    function syncAuthMode() {
      if (!welcome) return;
      welcome.dataset.authMode = authMode;
      const register = authMode === "register";
      const nameField = $("#authNameField");
      const submit = $("#authSubmitButton");
      const heading = $("#authFormHeading");
      const hint = $("#authFormHint");
      if (nameField) nameField.hidden = !register;
      if (submit) submit.textContent = register ? "إنشاء الحساب المحلي" : "تسجيل الدخول";
      if (heading) heading.textContent = register ? "إنشاء حساب على هذا الجهاز" : "تسجيل الدخول";
      if (hint) hint.textContent = register
        ? (firebaseAuth
          ? "يمكنك إنشاء حساب بالبريد وكلمة المرور ومزامنته عبر خدمة الحسابات، أو استخدام حساب محلي على هذا الجهاز."
          : "الحساب المحلي يُحفظ على هذا الجهاز فقط. يمكن تفعيل الحساب السحابي عند ربط Firebase.")
        : "ادخل بالبريد وكلمة المرور أو بحسابك المحلي، أو تابع التصفح كزائر.";
      doc.querySelectorAll("[data-auth-tab]").forEach(button => {
        const selected = button.dataset.authTab === authMode;
        button.classList.toggle("is-active", selected);
        button.setAttribute("aria-selected", String(selected));
      });
      const password = $("#authPassword");
      if (password) password.autocomplete = register ? "new-password" : "current-password";
    }

    function openSupport() {
      openDialog(supportDialog);
    }

    function persistLocalAccountContext(options) {
      const session = safeStorage(root, SESSION_KEY);
      if (session?.mode !== "local" || !session.identity) return false;
      const accounts = safeStorage(root, ACCOUNT_DATA_KEY) || {};
      const entry = accounts[session.identity] && typeof accounts[session.identity] === "object"
        ? accounts[session.identity] : {};
      const bridge = root.DALILNA_V3_BRIDGE;
      if (typeof bridge?.directoryFavoriteIds === "function") {
        entry.favorites = bridge.directoryFavoriteIds();
      }
      if (options?.includeDraft !== false) {
        const orderForm = $("#expatOrderForm");
        if (orderForm) entry.expatOrderDraft = Object.fromEntries(new FormData(orderForm).entries());
      }
      entry.updatedAt = new Date().toISOString();
      accounts[session.identity] = entry;
      return writeStorage(root, ACCOUNT_DATA_KEY, accounts);
    }

    function restoreLocalAccountContext(identity) {
      const accounts = safeStorage(root, ACCOUNT_DATA_KEY) || {};
      const entry = accounts[identity] && typeof accounts[identity] === "object" ? accounts[identity] : null;
      const bridge = root.DALILNA_V3_BRIDGE;
      if (Array.isArray(entry?.favorites) && typeof bridge?.restoreDirectoryFavorites === "function") {
        bridge.restoreDirectoryFavorites(entry.favorites);
      } else if (typeof bridge?.directoryFavoriteIds === "function") {
        const current = bridge.directoryFavoriteIds();
        accounts[identity] = { ...(entry || {}), favorites: current };
        writeStorage(root, ACCOUNT_DATA_KEY, accounts);
      }
      const draft = entry?.expatOrderDraft;
      const orderForm = $("#expatOrderForm");
      if (draft && orderForm) {
        const districtValue = String(draft.district || "");
        Object.entries(draft).forEach(([name, value]) => {
          if (name === "district") return;
          const field = orderForm.elements.namedItem(name);
          if (!field || !("value" in field)) return;
          field.value = String(value ?? "");
          field.dispatchEvent(new Event("input", { bubbles: true }));
          field.dispatchEvent(new Event("change", { bubbles: true }));
        });
        root.setTimeout(() => {
          const district = orderForm.elements.namedItem("district");
          if (district && "value" in district) {
            district.value = districtValue;
            district.dispatchEvent(new Event("change", { bubbles: true }));
          }
          persistLocalAccountContext();
        }, 0);
      }
    }

    async function completeLocalSession(credential) {
      const session = {
        mode: "local",
        identity: credential.identity,
        displayName: credential.displayName,
        signedInAt: new Date().toISOString()
      };
      if (!writeStorage(root, SESSION_KEY, session)) {
        toast("تعذر حفظ جلسة الحساب على هذا الجهاز.");
        return;
      }
      markWelcomeChoice("local");
      const greeting = $("#authWelcomeGreeting");
      if (greeting) greeting.textContent = "مرحباً بك " + credential.displayName;
      if (root.DALILNA_V3_BRIDGE?.saveProfile) {
        root.DALILNA_V3_BRIDGE.saveProfile({ customerName: credential.displayName });
      }
      restoreLocalAccountContext(credential.identity);
      persistLocalAccountContext();
      applyProviderProfile(null);
      hideWelcome();
      toast("تم تسجيل الدخول إلى الحساب المحلي على هذا الجهاز.");
    }

    const continueAsGuest = () => {
      writeStorage(root, SESSION_KEY, { mode: "guest", signedInAt: new Date().toISOString() });
      markWelcomeChoice("guest");
      hideWelcome();
      toast("يمكنك تصفح دليلنا كزائر دون اتصال.");
    };
    $("#welcomeGuestTopButton")?.addEventListener("click", continueAsGuest);

    $("#openLocalAuth")?.addEventListener("click", () => {
      closeDialog($("#accountDlg"));
      showWelcome("login");
    });
    $("#profileDeleteAccountBtn")?.addEventListener("click", () => {
      void deleteSignedInAccount();
    });

    doc.querySelectorAll("[data-auth-tab]").forEach(button => {
      button.addEventListener("click", () => {
        authMode = button.dataset.authTab === "register" ? "register" : "login";
        syncAuthMode();
      });
    });

    $("#authPasswordToggle")?.addEventListener("click", () => {
      const input = $("#authPassword");
      if (!input) return;
      const visible = input.type === "text";
      input.type = visible ? "password" : "text";
      $("#authPasswordToggle").setAttribute("aria-pressed", String(!visible));
      $("#authPasswordToggle").textContent = visible ? "إظهار" : "إخفاء";
    });

    form?.addEventListener("submit", async event => {
      event.preventDefault();
      const identity = $("#authIdentity")?.value.trim() || "";
      const password = $("#authPassword")?.value || "";
      const displayName = $("#authDisplayName")?.value.trim() || "";
      const submit = $("#authSubmitButton");
      if (!identity || !password || (authMode === "register" && !displayName)) {
        toast("أكمل الحقول المطلوبة.");
        return;
      }
      if (submit) submit.disabled = true;
      try {
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity);
        const cloudAuth = isEmail && root.navigator.onLine !== false
          ? await getFirebaseAuth()
          : null;
        if (cloudAuth) {
          await firebasePersistenceReady;
          if (authMode === "register") {
            const result = await cloudAuth.createUserWithEmailAndPassword(identity, password);
            if (displayName) await result.user.updateProfile({ displayName });
            completeProviderSession(result.user);
          } else {
            try {
              const result = await cloudAuth.signInWithEmailAndPassword(identity, password);
              completeProviderSession(result.user);
            } catch (firebaseError) {
              const local = safeStorage(root, AUTH_KEY);
              if (local?.identity !== identity) throw firebaseError;
              const credential = await verifyLocalAccount(root, identity, password);
              if (!credential) throw firebaseError;
              await completeLocalSession(credential);
            }
          }
        } else if (authMode === "register") {
          const credential = await registerLocalAccount(root, { displayName, identity, password });
          await completeLocalSession(credential);
        } else {
          const credential = await verifyLocalAccount(root, identity, password);
          if (!credential) {
            toast(root.navigator.onLine === false
              ? "لا يوجد حساب محلي محفوظ بهذا البريد أو الهاتف. اتصل بالإنترنت للدخول إلى الحساب السحابي."
              : "بيانات الدخول غير مطابقة لحساب محفوظ على هذا الجهاز.");
            return;
          }
          await completeLocalSession(credential);
        }
      } catch (error) {
        const messages = {
          "secure-crypto-unavailable": "يتطلب إنشاء الحساب متصفحاً آمناً يدعم التشفير المحلي.",
          "name-required": "أدخل الاسم الذي سيظهر في حسابك.",
          "identity-invalid": "أدخل بريداً إلكترونياً أو رقم هاتف صحيحاً.",
          "account-exists": "يوجد حساب محلي بهذه الوسيلة. استخدم تسجيل الدخول.",
          "password-too-short": "يجب ألا تقل كلمة المرور عن 8 أحرف.",
          "storage-unavailable": "تعذر حفظ الحساب محلياً. تحقق من مساحة التخزين."
        };
        toast(messages[error?.message] || firebaseErrorMessage(error));
      } finally {
        if (submit) submit.disabled = false;
      }
    });

    $("#authForgotPassword")?.addEventListener("click", () => {
      if (recoveryPanel) recoveryPanel.hidden = false;
      $("#authRecoveryEmail")?.focus();
    });
    $("#authRecoveryClose")?.addEventListener("click", () => {
      if (recoveryPanel) recoveryPanel.hidden = true;
    });

    $("#authRecoveryEmailSubmit")?.addEventListener("click", async () => {
      const email = String($("#authRecoveryEmail")?.value || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast("أدخل بريداً إلكترونياً صحيحاً.");
        return;
      }
      if (root.navigator.onLine === false) {
        toast("إرسال رابط الاستعادة يحتاج اتصالاً بالإنترنت.");
        return;
      }
      const button = $("#authRecoveryEmailSubmit");
      if (button) button.disabled = true;
      try {
        const cloudAuth = await getFirebaseAuth();
        if (!cloudAuth) {
          toast("خدمة البريد السحابي غير مهيأة حالياً. للحساب المحلي استخدم إعادة التعيين على هذا الجهاز.");
          return;
        }
        await cloudAuth.sendPasswordResetEmail(email);
        toast("إذا كان البريد مرتبطاً بحساب، فسيصلك رابط إعادة تعيين كلمة المرور.");
      } catch (error) {
        toast(firebaseErrorMessage(error));
      } finally {
        if (button) button.disabled = false;
      }
    });

    $("#authRecoverySubmit")?.addEventListener("click", async () => {
      const identity = String($("#authRecoveryContact")?.value || "").trim().toLowerCase();
      const password = String($("#authRecoveryPassword")?.value || "");
      const confirm = String($("#authRecoveryPasswordConfirm")?.value || "");
      if (!identity) {
        toast("أدخل البريد أو الهاتف المسجل في الحساب المحلي.");
        return;
      }
      if (password !== confirm) {
        toast("كلمتا المرور غير متطابقتين.");
        return;
      }
      const button = $("#authRecoverySubmit");
      if (button) button.disabled = true;
      try {
        await resetLocalAccountPassword(root, identity, password);
        $("#authRecoveryPassword").value = "";
        $("#authRecoveryPasswordConfirm").value = "";
        if (recoveryPanel) recoveryPanel.hidden = true;
        toast("تم تحديث كلمة مرور الحساب المحلي على هذا الجهاز فقط.");
      } catch (error) {
        const messages = {
          "account-not-found": "لم نعثر على حساب محلي بهذه الوسيلة على هذا الجهاز.",
          "password-too-short": "استخدم كلمة مرور من 8 أحرف على الأقل.",
          "secure-crypto-unavailable": "يتطلب تحديث كلمة المرور متصفحاً آمناً يدعم التشفير."
        };
        toast(messages[error?.message] || "تعذر تحديث كلمة المرور.");
      } finally {
        if (button) button.disabled = false;
      }
    });

    $("#authGoogleButton")?.addEventListener("click", async () => {
      if (root.navigator.onLine === false) {
        showGoogleStatus("تسجيل Google يحتاج اتصالاً بالإنترنت. يمكنك استخدام البريد وكلمة المرور أو التصفح كزائر.", "error");
        return;
      }
      const button = $("#authGoogleButton");
      if (button) button.disabled = true;
      showGoogleStatus("جارٍ تجهيز تسجيل الدخول عبر Google…", "loading");
      try {
        const cloudAuth = await getFirebaseAuth();
        if (!cloudAuth) {
          showGoogleStatus("خدمة Google غير مهيأة حالياً. تحقق من الاتصال وإعداد Firebase، أو استخدم البريد وكلمة المرور.", "error");
          return;
        }
        await firebasePersistenceReady;
        const provider = new root.firebase.auth.GoogleAuthProvider();
        provider.addScope("email");
        provider.addScope("profile");
        provider.setCustomParameters({ prompt: "select_account" });
        nativeGooglePending = Boolean(
          root.DalilnaNative && typeof root.DalilnaNative.startGoogleSignIn === "function"
        );
        const authentication = await startGoogleAuthentication(
          root,
          cloudAuth,
          provider,
          message => showGoogleStatus(message, "error")
        );
        if (authentication.mode === "web") {
          completeProviderSession(authentication.user);
          showGoogleStatus("");
        } else if (authentication.mode === "native") {
          showGoogleStatus("جارٍ فتح اختيار حساب Google على الجهاز…", "loading");
        } else {
          nativeGooglePending = false;
        }
      } catch (error) {
        reportNativeGoogleError(firebaseErrorMessage(error));
      } finally {
        if (button && !nativeGooglePending) button.disabled = false;
      }
    });

    doc.addEventListener("click", event => {
      if (event.target.closest("[data-fav]")) {
        root.setTimeout(() => persistLocalAccountContext({ includeDraft: false }), 0);
      }
      const supportTrigger = event.target.closest("[data-open-support]");
      if (supportTrigger) {
        event.preventDefault();
        openSupport();
        return;
      }

      const legalTrigger = event.target.closest("[data-auth-legal]");
      if (legalTrigger) {
        event.preventDefault();
        openDialog($("#legalDialog"));
        return;
      }

      const copyButton = event.target.closest("[data-support-copy]");
      if (copyButton) {
        const phone = copyButton.dataset.supportCopy || "";
        copyText(root, phone, toast);
        return;
      }

      const referralButton = event.target.closest("[data-direct-referral]");
      if (!referralButton) return;
      event.preventDefault();
      const phone = digits(referralButton.dataset.referralPhone || "");
      const businessName = referralButton.dataset.referralName || "";
      const expatPerk = referralButton.dataset.referralPerk || "";
      if (phone.length < 8) {
        toast("رقم النشاط غير متاح لفتح التواصل المباشر.");
        return;
      }
      const message = buildReferralMessage({ businessName, expatPerk });
      if (root.navigator.onLine === false) {
        copyText(root, message, toast);
        toast("لا يوجد اتصال. نُسخت رسالة الإحالة لتستخدمها عند عودة الإنترنت.");
        return;
      }
      const url = "https://wa.me/" + phone + "?text=" + encodeURIComponent(message);
      const opened = root.open(url, "_blank", "noopener,noreferrer");
      if (!opened) {
        copyText(root, message, toast);
        toast("تعذر فتح واتساب. نُسخت رسالة الإحالة.");
      }
    });

    $("#openSupportCenter")?.addEventListener("click", openSupport);
    $("#footerSupportCenter")?.addEventListener("click", openSupport);
    $("#welcomeSupportButton")?.addEventListener("click", openSupport);
    $("#closeSupportCenter")?.addEventListener("click", () => closeDialog(supportDialog));
    supportDialog?.addEventListener("click", event => {
      if (event.target === supportDialog) closeDialog(supportDialog);
    });
    $("#authRecoverySupport")?.addEventListener("click", openSupport);

    const expatOrderForm = $("#expatOrderForm");
    const saveExpatDraft = () => {
      root.clearTimeout(accountDraftTimer);
      accountDraftTimer = root.setTimeout(() => persistLocalAccountContext(), 300);
    };
    expatOrderForm?.addEventListener("input", saveExpatDraft);
    expatOrderForm?.addEventListener("change", saveExpatDraft);
    expatOrderForm?.addEventListener("submit", () => {
      root.clearTimeout(accountDraftTimer);
      persistLocalAccountContext();
    }, true);

    $("#sendListingSupportWhatsApp")?.addEventListener("click", () => {
      const listingForm = $("#f");
      if (!listingForm || !listingForm.reportValidity()) return;
      const data = Object.fromEntries(new FormData(listingForm).entries());
      const message = [
        "طلب إضافة أو تحديث نشاط إلى تطبيق دليلنا — دليل اليمن",
        "اسم النشاط: " + String(data.name || "").trim(),
        "القسم: " + String(data.cat || "").trim(),
        "المحافظة: " + String(data.gov || "").trim(),
        "المديرية: " + String(data.dist || "").trim(),
        "العنوان المحلي: " + [data.area, data.village].filter(Boolean).join(" — "),
        "رقم النشاط: " + String(data.phone || "").trim(),
        "ساعات العمل: " + String(data.hours || "").trim(),
        "الموقع الإلكتروني: " + String(data.website || "").trim(),
        "الوصف: " + String(data.desc || "").trim(),
        "نوع الطلب: مراجعة إضافة أو تحديث بيانات النشاط",
        "المرسل من: دليلنا"
      ].filter(line => !line.endsWith(": ")).join("\n");
      const channel = findSupportChannel(data.supportChannel);
      if (root.navigator.onLine === false) {
        copyText(root, message, toast);
        toast("لا يوجد اتصال. حُفظت البيانات في النموذج ونُسخت الرسالة لاستخدامها لاحقاً.");
        return;
      }
      const opened = root.open(buildSupportWhatsAppUrl(channel.key, message), "_blank", "noopener,noreferrer");
      if (!opened) {
        copyText(root, message, toast);
        toast("تعذر فتح واتساب. نُسخت رسالة النشاط.");
      } else {
        toast("تم تجهيز رسالة النشاط لفريق دعم دليلنا. راجعها ثم أرسلها.");
      }
    });

    const cachedProviderProfile = getCachedProviderProfile(root);
    if (cachedProviderProfile) applyProviderProfile(cachedProviderProfile);
    const session = safeStorage(root, SESSION_KEY);
    if (session?.mode === "local" && session.displayName) {
      const greeting = $("#authWelcomeGreeting");
      if (greeting) greeting.textContent = "مرحباً بك " + session.displayName;
    }
    if (firebaseConfig && root.navigator.onLine !== false) {
      void getFirebaseAuth();
    }
    root.addEventListener?.("online", () => {
      if (firebaseConfig && !firebaseAuth) void getFirebaseAuth();
    }, { passive: true });
    root.DalilnaAuthSupport.signOut = signOutProvider;
    const googleDisclosure = $("#authGoogleDisclosure");
    if (googleDisclosure) {
      const nativeGoogleUpdateRequired = Boolean(
        root.DalilnaNative && typeof root.DalilnaNative.startGoogleSignIn !== "function"
      );
      googleDisclosure.textContent = nativeGoogleUpdateRequired
        ? "إصدار التطبيق الحالي لا يدعم تسجيل Google داخل WebView. حدّث التطبيق عند توفر الإصدار الجديد، أو استخدم البريد الإلكتروني وكلمة المرور الآن."
        : firebaseConfig
          ? "تسجيل آمن عبر Google. تُحمّل خدمة المصادقة عند الحاجة وتتطلب اتصالاً بالإنترنت."
          : "تسجيل الدخول عبر Google يحتاج ربط إعداد Firebase لهذا التطبيق أولاً.";
    }

    let hasWelcomeChoice = false;
    try { hasWelcomeChoice = Boolean(root.localStorage.getItem(WELCOME_KEY)); } catch (_) {}
    if (welcome && !hasWelcomeChoice) {
      const welcomeDeadline = Date.now() + 7000;
      const revealWelcomeWhenReady = () => {
        let choiceSaved = false;
        try { choiceSaved = Boolean(root.localStorage.getItem(WELCOME_KEY)); } catch (_) {}
        if (choiceSaved) return;
        if (!shouldShowWelcome({
          hasChoice: choiceSaved,
          firebaseConfigured: Boolean(firebaseConfig),
          online: root.navigator.onLine !== false,
          authStateResolved: firebaseAuthStateResolved
        })) {
          if (firebaseAuth?.currentUser) {
            completeProviderSession(firebaseAuth.currentUser, { silent: true });
            return;
          }
          if (Date.now() < welcomeDeadline) {
            welcomeTimer = root.setTimeout(revealWelcomeWhenReady, 160);
            return;
          }
        }
        showWelcome("login");
      };
      welcomeTimer = root.setTimeout(revealWelcomeWhenReady, 420);
    }

    return () => root.clearTimeout(welcomeTimer);
  }

  function copyText(root, value, toast) {
    const content = String(value || "");
    if (!content) {
      toast("لا يوجد نص للنسخ.");
      return;
    }
    if (root.navigator.clipboard?.writeText) {
      root.navigator.clipboard.writeText(content).then(
        () => toast("تم النسخ."),
        () => fallbackCopy(root, content, toast)
      );
      return;
    }
    fallbackCopy(root, content, toast);
  }

  function fallbackCopy(root, content, toast) {
    const area = root.document.createElement("textarea");
    area.value = content;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    root.document.body.appendChild(area);
    area.select();
    try {
      const success = root.document.execCommand("copy");
      toast(success ? "تم النسخ." : "تعذر النسخ تلقائياً. انسخ النص يدوياً.");
    } catch (_) {
      toast("تعذر النسخ تلقائياً. انسخ النص يدوياً.");
    }
    area.remove();
  }

  return {
    AUTH_KEY,
    SESSION_KEY,
    WELCOME_KEY,
    resolveAccountIdentity,
    clearProviderSessionStorage,
    PASSWORD_ITERATIONS,
    SUPPORT_CHANNELS,
    buildSupportWhatsAppUrl,
    isLegacyDemoPhone,
    resolveSupportNumber,
    isEnabledFlag,
    buildReferralMessage,
    registerLocalAccount,
    verifyLocalAccount,
    resetLocalAccountPassword,
    isFirebaseConfigReady,
    startGoogleAuthentication,
    signInWithNativeGoogleIdToken,
    shouldShowWelcome,
    deleteFirebaseAccount,
    deleteLocalAccount,
    buildProviderProfile,
    getCachedProviderProfile,
    initialize
  };
});
