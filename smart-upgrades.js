(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DalilnaSmartUpgrades = api;
  if (root && root.document) {
    const start = () => api.initializeSmartUpgradeUI(root, api);
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const YEMEN_TIME_ZONE = "Asia/Aden";
  const ORDER_STORAGE_KEY = "dalilna-expat-orders-v1";
  const REPORT_STORAGE_KEY = "dalilna-listing-reports-v1";
  const REQUEST_TYPES = [
    "سلة غذائية ومقاضي منزلية",
    "هدايا ومناسبات",
    "أدوية ومستلزمات صحية",
    "تجهيز طلب خاص"
  ];

  function normalizeDigits(value) {
    return String(value ?? "").replace(/[٠-٩۰-۹]/g, digit => {
      const arabic = "٠١٢٣٤٥٦٧٨٩";
      const persian = "۰۱۲۳۴۵۶۷۸۹";
      const char = digit;
      const index = arabic.indexOf(char);
      return String(index >= 0 ? index : persian.indexOf(char));
    });
  }

  function isTwentyFourHours(recordOrHours) {
    if (recordOrHours && typeof recordOrHours === "object") {
      const markers = [recordOrHours.is_24_hours, recordOrHours.is24Hours,
        recordOrHours.isTwentyFourHours, recordOrHours.open24Hours];
      if (markers.some(value => value === true || value === 1 ||
          ["true", "1", "yes", "نعم"].includes(String(value ?? "").trim().toLowerCase()))) return true;
    }
    const hours = typeof recordOrHours === "string"
      ? recordOrHours
      : String(recordOrHours?.work_hours ?? recordOrHours?.workHours ??
        recordOrHours?.openingHours ?? recordOrHours?.opening_hours ??
        recordOrHours?.hours ?? "");
    const text = normalizeDigits(hours).toLowerCase().replace(/\s+/g, " ");
    return /24\s*\/\s*7|24\s*(?:ساعة|hours?|h\b)|00:00\s*[-–—]\s*24:00|على مدار الساعة|دوام مستمر|طوال اليوم/.test(text);
  }

  function yemenMinutes(date) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: YEMEN_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(date instanceof Date ? date : new Date(date || Date.now()));
    const hour = Number(parts.find(part => part.type === "hour")?.value);
    const minute = Number(parts.find(part => part.type === "minute")?.value);
    return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null;
  }

  function timeRanges(hoursValue) {
    const raw = normalizeDigits(hoursValue).toLowerCase()
      .replace(/صباح(?:اً|ا)?/g, " am ")
      .replace(/مساء(?:ً|ا)?/g, " pm ")
      .replace(/ظهراً|ظهر/g, " pm ")
      .replace(/منتصف الليل/g, " am ")
      .replace(/[٫،]/g, " ")
      .replace(/\bإلى\b|\bالى\b|\bحتى\b/g, " - ")
      .replace(/[–—]/g, "-");
    const expression = /(\d{1,2})(?::(\d{2}))?\s*(am|pm|ص|م)?/gi;
    const tokens = [];
    let match;
    while ((match = expression.exec(raw)) !== null) {
      const hour = Number(match[1]);
      const minute = Number(match[2] || 0);
      const suffix = String(match[3] || "").toLowerCase();
      if (hour > 24 || minute > 59 || (hour === 24 && minute !== 0)) continue;
      let value = hour * 60 + minute;
      if ((suffix === "م" || suffix === "pm") && hour < 12) value += 720;
      if ((suffix === "ص" || suffix === "am") && hour === 12) value = minute;
      if (hour === 24) value = 1440;
      tokens.push(value);
    }
    const ranges = [];
    for (let index = 0; index + 1 < tokens.length; index += 2) {
      let start = tokens[index];
      let end = tokens[index + 1];
      if (start === end) continue;
      if (end < start) end += 1440;
      ranges.push([start, end]);
    }
    return ranges;
  }

  function resolveOpeningStatus(record, now) {
    const source = typeof record === "string" ? { hours: record } : (record || {});
    if (isTwentyFourHours(source)) return "open_24";
    const hours = String(source.work_hours ?? source.workHours ??
      source.openingHours ?? source.opening_hours ?? source.hours ?? "").trim();
    if (!hours) return "contact";
    const normalized = normalizeDigits(hours).toLowerCase();
    if (/مغلق(?:ة)?|closed|لا يعمل/.test(normalized)) return "closed";
    const ranges = timeRanges(hours);
    if (!ranges.length) return "contact";
    const current = yemenMinutes(now instanceof Date ? now : new Date(now ?? Date.now()));
    if (current === null) return "contact";
    const isOpen = ranges.some(([start, end]) =>
      (current >= start && current < end) ||
      (current + 1440 >= start && current + 1440 < end)
    );
    return isOpen ? "open" : "closed";
  }

  function statusDescriptor(record, now, english) {
    const status = resolveOpeningStatus(record, now);
    const labels = english
      ? { open_24: "Open 24 hours", open: "Open now", closed: "Currently closed", contact: "Contact for availability" }
      : { open_24: "مفتوح 24 ساعة", open: "مفتوح الآن", closed: "مغلق حالياً", contact: "متاح للتواصل" };
    const classes = { open_24: "open-24", open: "open", closed: "closed", contact: "contact" };
    return { status, label: labels[status], className: classes[status] };
  }

  function isExpatService(record) {
    if (!record || typeof record !== "object") return false;
    if (record.expat_service === true || record.expatService === true ||
        record.expat_services === true || record.forExpats === true ||
        record.for_expats === true || record.diasporaService === true) return true;
    const values = [
      record.category, record.cat, record.categoryName, record.activity, record.serviceType,
      record.tags, record.categories, record.daily_offer, record.description, record.desc
    ].flat(Infinity).filter(value => typeof value === "string").join(" ");
    return /خدمات?\s*المغتربين|للمغتربين|المغتربون|expat\s*services?|diaspora\s*services?/i.test(values);
  }

  function buildWhatsAppUrl(message, recipientNumber) {
    const channels = { asia: "60183762776", middleEast: "905365648731" };
    const digits = String(recipientNumber ?? "").replace(/[^0-9]/g, "");
    const recipient = channels[String(recipientNumber || "")] ||
      (["60183762776", "905365648731"].includes(digits) ? digits : "60183762776");
    return "https://wa.me/" + recipient + "?text=" + encodeURIComponent(String(message || ""));
  }

  function buildExpatOrderMessage(data) {
    const row = data || {};
    return [
      "طلب مساعدة لعائلة في اليمن — عبر دليلنا",
      "اسم المغترب: " + (row.expatName || "غير محدد"),
      "نوع الطلب: " + (row.requestType || "غير محدد"),
      "المحافظة: " + (row.governorate || "غير محددة"),
      "المديرية: " + (row.district || "غير محددة"),
      "اسم المستلم: " + (row.recipientName || "غير محدد"),
      "رقم المستلم في اليمن: " + (row.recipientPhone || "غير محدد"),
      "تفاصيل الطلب: " + (row.details || "لا توجد تفاصيل إضافية"),
      "",
      "تم إعداد الرسالة عبر دليلنا. التواصل والاتفاق والدفع مباشرة بين الأطراف دون وسيط أو عمولة."
    ].join("\n");
  }

  function buildDataUpdateMessage(data) {
    const row = data || {};
    return [
      "طلب تعديل بيانات نشاط في دليلنا",
      "اسم النشاط: " + (row.activityName || "غير محدد"),
      "المحافظة: " + (row.governorate || "غير محددة"),
      "المديرية: " + (row.district || "غير محددة"),
      "اسم مقدم البلاغ: " + (row.reporterName || "غير مذكور"),
      "تفاصيل التعديل: " + (row.details || "يرجى التواصل لتأكيد التعديل"),
      "رقم للتواصل (اختياري): " + (row.contactPhone || "غير مذكور")
    ].join("\n");
  }

  function appendStoredDraft(key, value) {
    try {
      const previous = JSON.parse(localStorage.getItem(key) || "[]");
      const drafts = Array.isArray(previous) ? previous : [];
      drafts.unshift({ ...value, savedAt: new Date().toISOString() });
      localStorage.setItem(key, JSON.stringify(drafts.slice(0, 20)));
      return true;
    } catch (_) {
      return false;
    }
  }

  function initializeSmartUpgradeUI(root, api) {
    const doc = root.document;
    if (doc.documentElement.dataset.smartUpgradesReady === "true") return;
    doc.documentElement.dataset.smartUpgradesReady = "true";
    const $ = selector => doc.querySelector(selector);
    const bridge = () => root.DALILNA_V3_BRIDGE || root.DalilnaDirectoryBridge || null;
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
      root.clearTimeout(node._hideTimer);
      node._hideTimer = root.setTimeout(() => node.classList.remove("is-visible"), 2800);
    };
    const openDialog = dialog => {
      if (!dialog) return;
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
        dialog.classList.add("dlg-fallback");
        doc.body.classList.add("dialog-fallback-open");
      }
    };
    const closeDialog = dialog => {
      if (!dialog) return;
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else {
        dialog.removeAttribute("open");
        dialog.classList.remove("dlg-fallback");
        doc.body.classList.remove("dialog-fallback-open");
      }
    };
    const closeButtons = [
      ["#closeExpatOrder", "#expatOrderDlg"],
      ["#closeReportData", "#reportDataDlg"],
      ["#closeLegalDialog", "#legalDialog"],
      ["#legalCloseFooter", "#legalDialog"]
    ];
    closeButtons.forEach(([button, dialog]) => $(button)?.addEventListener("click", () => closeDialog($(dialog))));
    ["#expatOrderDlg", "#reportDataDlg", "#legalDialog"].forEach(selector => {
      const dialog = $(selector);
      dialog?.addEventListener("click", event => {
        if (event.target === dialog) closeDialog(dialog);
      });
    });

    const filterLabels = {
      all: "الكل",
      favorites: "المفضلة ★",
      open: "مفتوح الآن",
      open24: "خدمة 24 ساعة",
      expat: "خدمات المغتربين"
    };
    const updateQuickFilterState = active => {
      doc.querySelectorAll("[data-smart-filter]").forEach(button => {
        const selected = button.dataset.smartFilter === active;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
      });
    };
    const syncFilter = () => updateQuickFilterState(bridge()?.getSmartQuickFilter?.() || "all");
    doc.querySelectorAll("[data-smart-filter]").forEach(button => {
      const label = filterLabels[button.dataset.smartFilter];
      if (label) button.textContent = label;
      button.addEventListener("click", () => {
        const key = button.dataset.smartFilter || "all";
        const currentBridge = bridge();
        if (typeof currentBridge?.setSmartQuickFilter !== "function") {
          toast("تعذر تطبيق الفلتر حالياً. أعد فتح دليلنا.");
          return;
        }
        currentBridge.setSmartQuickFilter(key);
        updateQuickFilterState(key);
      });
    });
    root.addEventListener("dalilna:smart-filter-change", syncFilter);
    root.addEventListener("dalilna:favorite-change", event => {
      const source = event.detail?.source;
      if (!source || !source.matches?.(".favorite-toggle")) return;
      const saved = event.detail?.saved === true;
      source.classList.toggle("on", saved);
      source.setAttribute("aria-pressed", String(saved));
      source.textContent = saved ? "★ محفوظ" : "☆ حفظ";
    });
    syncFilter();

    $("#expatBannerToggle")?.addEventListener("click", () => {
      const content = $("#expatBannerContent");
      const button = $("#expatBannerToggle");
      if (!content || !button) return;
      const expanded = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", String(!expanded));
      content.hidden = expanded;
    });
    const orderModal = $("#expatOrderDlg");
    $("#openExpatOrder")?.addEventListener("click", () => openDialog(orderModal));

    const regions = root.DALILNA_YEMEN_DISTRICTS && typeof root.DALILNA_YEMEN_DISTRICTS === "object"
      ? root.DALILNA_YEMEN_DISTRICTS : {};
    const governorates = Object.keys(regions).sort((a, b) => a.localeCompare(b, "ar"));
    const populateGovernorates = select => {
      if (!select) return;
      const previous = select.value;
      select.replaceChildren(new Option("اختر المحافظة", ""));
      governorates.forEach(name => select.add(new Option(name, name)));
      if (governorates.includes(previous)) select.value = previous;
    };
    const populateDistricts = (governorateSelect, districtSelect) => {
      if (!governorateSelect || !districtSelect) return;
      const districtNames = Array.isArray(regions[governorateSelect.value]) ? regions[governorateSelect.value] : [];
      districtSelect.replaceChildren(new Option("اختر المديرية", ""));
      districtNames.forEach(name => districtSelect.add(new Option(name, name)));
      districtSelect.disabled = districtNames.length === 0;
      districtSelect.value = "";
    };
    const expatGovernorate = $("#expatGovernorate");
    const expatDistrict = $("#expatDistrict");
    const reportGovernorate = $("#reportGovernorate");
    const reportDistrict = $("#reportDistrict");
    [expatGovernorate, reportGovernorate].forEach(populateGovernorates);
    expatGovernorate?.addEventListener("change", () => populateDistricts(expatGovernorate, expatDistrict));
    reportGovernorate?.addEventListener("change", () => populateDistricts(reportGovernorate, reportDistrict));

    const orderForm = $("#expatOrderForm");
    orderForm?.addEventListener("submit", event => {
      event.preventDefault();
      if (!orderForm.reportValidity()) return;
      const form = new FormData(orderForm);
      const data = Object.fromEntries(form.entries());
      const message = api.buildExpatOrderMessage(data);
      const saved = appendStoredDraft(ORDER_STORAGE_KEY, data);
      if (!saved) {
        toast("تعذر حفظ الطلب على هذا الجهاز. تحقق من مساحة التخزين.");
        return;
      }
      if (root.navigator.onLine === false) {
        toast("حُفظ الطلب محلياً. انسخ الرسالة وأرسلها عند توفر الاتصال.");
        const copy = $("#copyExpatOrderMessage");
        if (copy) copy.dataset.message = message;
        return;
      }
      const target = api.buildWhatsAppUrl(message, data.supportChannel);
      const opened = root.open(target, "_blank", "noopener,noreferrer");
      if (!opened) toast("حُفظ الطلب. افتح واتساب من زر نسخ الرسالة لإكمال الإرسال.");
      else toast("تم تجهيز الطلب في واتساب. راجع الرسالة ثم أرسلها مباشرة.");
      const copy = $("#copyExpatOrderMessage");
      if (copy) copy.dataset.message = message;
    });
    $("#copyExpatOrderMessage")?.addEventListener("click", () => copyMessage($("#copyExpatOrderMessage")?.dataset.message || "", toast));

    doc.addEventListener("click", event => {
      const copyButton = event.target.closest("[data-copy-number]");
      if (!copyButton) return;
      event.preventDefault();
      event.stopPropagation();
      copyMessage(copyButton.dataset.copyNumber || "", toast);
    }, true);

    const reportDialog = $("#reportDataDlg");
    doc.addEventListener("click", event => {
      const reportButton = event.target.closest("[data-report-listing]");
      if (!reportButton) return;
      event.stopPropagation();
      const form = $("#reportDataForm");
      if (!form) return;
      $("#reportActivityId").value = reportButton.dataset.reportListing || "";
      $("#reportActivityName").value = reportButton.dataset.reportName || "";
      $("#reportGovernorate").value = reportButton.dataset.reportGovernorate || "";
      populateDistricts(reportGovernorate, reportDistrict);
      $("#reportDistrict").value = reportButton.dataset.reportDistrict || "";
      $("#reportDetails").value = "";
      $("#reporterName").value = "";
      $("#reportContactPhone").value = "";
      openDialog(reportDialog);
    }, true);
    $("#reportDataForm")?.addEventListener("submit", event => {
      event.preventDefault();
      const form = $("#reportDataForm");
      if (!form.reportValidity()) return;
      const fields = new FormData(form);
      const data = Object.fromEntries(fields.entries());
      const message = api.buildDataUpdateMessage(data);
      if (!appendStoredDraft(REPORT_STORAGE_KEY, data)) {
        toast("تعذر حفظ البلاغ على هذا الجهاز.");
        return;
      }
      if (root.navigator.onLine === false) {
        toast("حُفظ البلاغ محلياً. يمكنك نسخ الرسالة وإرسالها عند عودة الاتصال.");
        $("#copyReportMessage").dataset.message = message;
        return;
      }
      const opened = root.open(api.buildWhatsAppUrl(message, data.supportChannel), "_blank", "noopener,noreferrer");
      if (!opened) toast("حُفظ البلاغ. انسخ الرسالة لإكمال الإرسال عبر واتساب.");
      else toast("تم تجهيز البلاغ في واتساب. راجع البيانات ثم أرسلها.");
      $("#copyReportMessage").dataset.message = message;
    });
    $("#copyReportMessage")?.addEventListener("click", () => copyMessage($("#copyReportMessage")?.dataset.message || "", toast));

    $("#openLegalModal")?.addEventListener("click", () => openDialog($("#legalDialog")));

    root.addEventListener("online", () => {
      const drafts = readDraftCount(ORDER_STORAGE_KEY) + readDraftCount(REPORT_STORAGE_KEY);
      if (drafts) toast("لديك " + drafts + " مسودة محفوظة محلياً. أرسلها بعد مراجعتها من النموذج المناسب.");
    });
  }

  function readDraftCount(key) {
    try {
      const rows = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(rows) ? rows.length : 0;
    } catch (_) {
      return 0;
    }
  }

  function copyMessage(message, toast) {
    if (!message) {
      toast("لا توجد رسالة جاهزة للنسخ.");
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(message).then(
        () => toast("نُسخت الرسالة."),
        () => fallbackCopy(message, toast)
      );
      return;
    }
    fallbackCopy(message, toast);
  }

  function fallbackCopy(message, toast) {
    const area = document.createElement("textarea");
    area.value = message;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      const success = document.execCommand("copy");
      toast(success ? "نُسخت الرسالة." : "تعذر النسخ تلقائياً. حدد النص وانسخه يدوياً.");
    } catch (_) {
      toast("تعذر النسخ تلقائياً. حدد النص وانسخه يدوياً.");
    }
    area.remove();
  }

  return {
    initializeSmartUpgradeUI,
    YEMEN_TIME_ZONE,
    REQUEST_TYPES,
    normalizeDigits,
    isTwentyFourHours,
    timeRanges,
    yemenMinutes,
    resolveOpeningStatus,
    statusDescriptor,
    isExpatService,
    buildWhatsAppUrl,
    buildExpatOrderMessage,
    buildDataUpdateMessage
  };
});
