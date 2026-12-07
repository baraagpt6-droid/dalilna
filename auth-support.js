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
        ? "يُحفظ الحساب على هذا الجهاز فقط. لا توجد مزامنة سحابية في هذه النسخة."
        : "ادخل إلى حسابك المحلي أو تابع التصفح كزائر.";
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
      hideWelcome();
      toast("تم تسجيل الدخول إلى الحساب المحلي على هذا الجهاز.");
    }

    $("#welcomeGuestButton")?.addEventListener("click", () => {
      writeStorage(root, SESSION_KEY, { mode: "guest", signedInAt: new Date().toISOString() });
      markWelcomeChoice("guest");
      hideWelcome();
      toast("يمكنك تصفح دليلنا كزائر دون اتصال.");
    });

    $("#openLocalAuth")?.addEventListener("click", () => {
      closeDialog($("#accountDlg"));
      showWelcome("login");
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
        if (authMode === "register") {
          const credential = await registerLocalAccount(root, { displayName, identity, password });
          await completeLocalSession(credential);
        } else {
          const credential = await verifyLocalAccount(root, identity, password);
          if (!credential) {
            toast("بيانات الدخول غير مطابقة لحساب محفوظ على هذا الجهاز.");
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
        toast(messages[error?.message] || "تعذر إكمال العملية. تحقق من الحقول وحاول مرة أخرى.");
      } finally {
        if (submit) submit.disabled = false;
      }
    });

    $("#authForgotPassword")?.addEventListener("click", () => {
      if (recoveryPanel) recoveryPanel.hidden = false;
      $("#authRecoveryContact")?.focus();
    });
    $("#authRecoveryClose")?.addEventListener("click", () => {
      if (recoveryPanel) recoveryPanel.hidden = true;
    });
    $("#authGoogleButton")?.addEventListener("click", () => {
      toast("تسجيل Google غير مفعّل في هذه النسخة لعدم إعداد خادم OAuth. استخدم الحساب المحلي أو تصفح كزائر.");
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
    $("#floatingSupportCenter")?.addEventListener("click", openSupport);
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

    const session = safeStorage(root, SESSION_KEY);
    if (session?.mode === "local" && session.displayName) {
      const greeting = $("#authWelcomeGreeting");
      if (greeting) greeting.textContent = "مرحباً بك " + session.displayName;
    }

    let hasWelcomeChoice = false;
    try { hasWelcomeChoice = Boolean(root.localStorage.getItem(WELCOME_KEY)); } catch (_) {}
    if (welcome && !hasWelcomeChoice) {
      welcomeTimer = root.setTimeout(() => {
        let choiceSaved = false;
        try { choiceSaved = Boolean(root.localStorage.getItem(WELCOME_KEY)); } catch (_) {}
        if (!choiceSaved) showWelcome("login");
      }, 420);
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
    PASSWORD_ITERATIONS,
    SUPPORT_CHANNELS,
    buildSupportWhatsAppUrl,
    isLegacyDemoPhone,
    resolveSupportNumber,
    isEnabledFlag,
    buildReferralMessage,
    registerLocalAccount,
    verifyLocalAccount,
    initialize
  };
});
