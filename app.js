/* ========================================================================= */
/* CORE APPLICATION LOGIC, WORK ORDERS, MEDIA, DRIVE, OFFLINE QUEUE & HR     */
/* ========================================================================= */
const HUB_VERSION = "v4.1";
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyOokzt36cDC6wQieC5_QrNxssmL4mER97_08GRECKL5VHI7xLdofj79LsFzLtW9BM/exec";
const COMPANY_PIN = "Biddison2016";
const OFFLINE_QUEUE_KEY = "BIDDISON_OFFLINE_QUEUE_V1";

let allJobs = [];
let allDirectory = [];
let currentJobLookupMode = "address";
let currentTradeCategory = "Subcontractor";
let activeDeliveryChannels = { sms: true, email: false };
let secondRecipientVisible = false;
let secondRecipientChannel = "sms";
let woMediaItems = [];
let logMediaItems = [];
let currentWoNumber = "";
let driveNavStack = [];
let activeShareContext = null;

/* VIDEO RECORDER STATE */
let videoRecContext = "wo";
let videoStream = null;
let mediaRecorder = null;
let recordedChunks = [];
let recTimerInterval = null;
let recSecondsElapsed = 0;
let currentFacingMode = "environment";

/* ========================================================================= */
/* INITIALIZATION & PIN SECURITY                                             */
/* ========================================================================= */
window.addEventListener("DOMContentLoaded", () => {
  const badge = document.getElementById("hub-version-badge");
  if (badge) badge.textContent = HUB_VERSION;

  const todayIso = getLocalIsoDate();
  const woDate = document.getElementById("wo-date");
  const logDate = document.getElementById("log-date");
  const hrStart = document.getElementById("hr-start");
  const hrEnd = document.getElementById("hr-end");

  if (woDate) woDate.value = todayIso;
  if (logDate) logDate.value = todayIso;
  if (hrStart) hrStart.value = todayIso;
  if (hrEnd) hrEnd.value = todayIso;

  calculateRequestedWorkdays();
  renderCompanyHolidays();
  refreshOfflineQueueBanner();

  window.addEventListener("online", () => {
    refreshOfflineQueueBanner();
    syncOfflineQueue();
  });
  window.addEventListener("offline", refreshOfflineQueueBanner);

  if (sessionStorage.getItem("BH_HUB_UNLOCKED") === "true") {
    document.getElementById("pin-overlay").style.display = "none";
    bootHubData();
  }
});

function checkPin() {
  const val = (document.getElementById("pin-input").value || "").trim();
  const err = document.getElementById("pin-error");
  if (val === COMPANY_PIN) {
    sessionStorage.setItem("BH_HUB_UNLOCKED", "true");
    document.getElementById("pin-overlay").style.display = "none";
    err.style.display = "none";
    bootHubData();
  } else {
    err.style.display = "block";
    document.getElementById("pin-input").value = "";
    document.getElementById("pin-input").focus();
  }
}

function lockHub() {
  sessionStorage.removeItem("BH_HUB_UNLOCKED");
  document.getElementById("pin-input").value = "";
  document.getElementById("pin-overlay").style.display = "flex";
}

function bootHubData() {
  fetchNextWoNumber();
  loadInitialDirectoryAndJobs();
  loadVacationTrackerData(false);
}

function switchTab(tabKey, btnEl) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  const targetPanel = document.getElementById("tab-" + tabKey);
  if (targetPanel) targetPanel.classList.add("active");
  if (btnEl) btnEl.classList.add("active");

  const mainContainer = document.getElementById("main-app-container");
  if (mainContainer) {
    mainContainer.classList.toggle("wide-sched", tabKey === "sched" && schedViewMode === "chart");
  }

  if (tabKey === "sched") {
    loadProjectSchedule(false);
  } else if (tabKey === "hr") {
    loadVacationTrackerData(false);
  }
}

/* ========================================================================= */
/* UTILITY HELPERS                                                           */
/* ========================================================================= */
function getLocalIsoDate(dateObj) {
  const d = dateObj || new Date();
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${yr}-${mo}-${da}`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeUsPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  return digits;
}

function formatUsPhoneDisplay(raw) {
  const d = normalizeUsPhone(raw);
  if (d.length === 10) {
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  }
  return String(raw || "").trim();
}

function isValidUsPhone(raw) {
  return normalizeUsPhone(raw).length === 10;
}

function isValidEmailAddress(raw) {
  const s = String(raw || "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
}

function formatTime12Hour(time24) {
  if (!time24 || !time24.includes(":")) return time24 || "8:00 AM";
  const [hStr, mStr] = time24.split(":");
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

function formatDateReadable(isoStr) {
  if (!isoStr || !isoStr.includes("-")) return isoStr || "";
  const [y, m, d] = isoStr.split("-");
  return `${m}/${d}/${y}`;
}

/* ========================================================================= */
/* INITIAL DATA LOAD (JOBS, DIRECTORY, NEXT WO #)                            */
/* ========================================================================= */
async function fetchNextWoNumber() {
  const badge = document.getElementById("wo-number-display");
  try {
    const res = await fetch(`${SCRIPT_URL}?action=getNextWoNumber&t=${Date.now()}`);
    const data = await res.json();
    if (data && data.woNumber) {
      currentWoNumber = data.woNumber;
      if (badge) badge.textContent = currentWoNumber;
      return;
    }
  } catch (e) {}
  const fallback = "WO-" + String(Math.floor(1000 + Math.random() * 9000));
  currentWoNumber = fallback;
  if (badge) badge.textContent = fallback;
}

async function loadInitialDirectoryAndJobs() {
  try {
    const res = await fetch(`${SCRIPT_URL}?action=getInitialData&t=${Date.now()}`);
    const data = await res.json();
    if (data && data.status === "success") {
      allJobs = Array.isArray(data.jobs) ? data.jobs : [];
      allDirectory = Array.isArray(data.directory) ? data.directory : [];
      populateAllProjectDropdowns();
      renderJobDropdown();
      renderTradeDropdown();
      renderSecondTradeDropdown();
      populateShareRecipientSelect();
    }
  } catch (err) {
    console.warn("Initial load error:", err);
  }
}

function populateAllProjectDropdowns() {
  const sortedJobs = [...allJobs].sort((a, b) =>
    String(a.address || a.name || "").localeCompare(String(b.address || b.name || ""))
  );

  const otherSelects = ["sched-project-select", "log-project", "docs-project"];
  otherSelects.forEach(selId => {
    const sel = document.getElementById(selId);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = `<option value="">-- Select Active Project --</option>` +
      sortedJobs.map(j => {
        const label = buildJobOptionLabel(j, "address");
        const val = j.name || j.address || label;
        return `<option value="${escapeHtml(val)}" data-folder-id="${escapeHtml(j.folderId || "")}">${escapeHtml(label)}</option>`;
      }).join("");
    if (prev) sel.value = prev;
  });
}

function buildJobOptionLabel(job, mode) {
  const addr = String(job.address || "").trim();
  const num = String(job.jobNumber || job.jobNum || "").trim();
  const client = String(job.clientName || job.client || "").trim();
  const fallbackName = String(job.name || "").trim();

  if (mode === "jobnum") {
    return [num ? `#${num}` : "", addr || fallbackName, client ? `(${client})` : ""].filter(Boolean).join(" - ");
  }
  if (mode === "name") {
    return [client || fallbackName, addr, num ? `#${num}` : ""].filter(Boolean).join(" - ");
  }
  return [addr || fallbackName, num ? `[#${num}]` : "", client ? `- ${client}` : ""].filter(Boolean).join(" ");
}

function setJobLookupMode(mode) {
  currentJobLookupMode = mode;
  document.getElementById("btn-mode-address").classList.toggle("active", mode === "address");
  document.getElementById("btn-mode-jobnum").classList.toggle("active", mode === "jobnum");
  document.getElementById("btn-mode-name").classList.toggle("active", mode === "name");

  const searchInp = document.getElementById("wo-project-search");
  if (searchInp) {
    if (mode === "address") searchInp.placeholder = "Search street address...";
    else if (mode === "jobnum") searchInp.placeholder = "Search job number...";
    else searchInp.placeholder = "Search client last or first name...";
  }
  renderJobDropdown();
}

function clearJobSearch() {
  const inp = document.getElementById("wo-project-search");
  if (inp) inp.value = "";
  renderJobDropdown();
}

function renderJobDropdown() {
  const sel = document.getElementById("wo-project");
  const hint = document.getElementById("wo-project-count-hint");
  if (!sel) return;

  const q = ((document.getElementById("wo-project-search") || {}).value || "").toLowerCase().trim();
  const prevVal = sel.value;

  const sorted = [...allJobs].sort((a, b) => {
    const ka = currentJobLookupMode === "jobnum"
      ? String(a.jobNumber || a.jobNum || "")
      : currentJobLookupMode === "name"
        ? String(a.clientName || a.client || a.name || "")
        : String(a.address || a.name || "");
    const kb = currentJobLookupMode === "jobnum"
      ? String(b.jobNumber || b.jobNum || "")
      : currentJobLookupMode === "name"
        ? String(b.clientName || b.client || b.name || "")
        : String(b.address || b.name || "");
    return ka.localeCompare(kb);
  });

  const filtered = sorted.filter(j => {
    if (!q) return true;
    const hay = `${j.address || ""} ${j.jobNumber || j.jobNum || ""} ${j.clientName || j.client || ""} ${j.name || ""}`.toLowerCase();
    return hay.includes(q);
  });

  sel.innerHTML = `<option value="">-- Select Project (${filtered.length}) --</option>` +
    filtered.map(j => {
      const label = buildJobOptionLabel(j, currentJobLookupMode);
      const val = j.name || j.address || label;
      return `<option value="${escapeHtml(val)}" data-address="${escapeHtml(j.address || val)}" data-jobnum="${escapeHtml(j.jobNumber || j.jobNum || "")}" data-client="${escapeHtml(j.clientName || j.client || "")}">${escapeHtml(label)}</option>`;
    }).join("");

  if (prevVal) sel.value = prevVal;
  if (hint) hint.textContent = `Showing ${filtered.length} of ${allJobs.length} active projects`;
}

function onJobSelected() {
  // Hook for project-specific logic
}

/* ========================================================================= */
/* TRADE DIRECTORY, MISSING CONTACT CHECK & REGISTRY UPDATE                  */
/* ========================================================================= */
function setTradeCategory(cat) {
  currentTradeCategory = cat;
  document.getElementById("btn-cat-sub").classList.toggle("active", cat === "Subcontractor");
  document.getElementById("btn-cat-vend").classList.toggle("active", cat === "Vendor");
  document.getElementById("btn-cat-team").classList.toggle("active", cat === "Team");
  renderTradeDropdown();
  checkPrimaryTradeMissingContact();
}

function clearTradeSearch() {
  const inp = document.getElementById("wo-trade-search");
  if (inp) inp.value = "";
  renderTradeDropdown();
}

function renderTradeDropdown() {
  const sel = document.getElementById("wo-trade");
  const hint = document.getElementById("wo-trade-count-hint");
  if (!sel) return;

  const q = ((document.getElementById("wo-trade-search") || {}).value || "").toLowerCase().trim();
  const prevVal = sel.value;

  const inCat = allDirectory.filter(item => {
    const c = String(item.category || "Subcontractor").toLowerCase();
    if (currentTradeCategory === "Team") return c.includes("team") || c.includes("employee") || c.includes("staff");
    if (currentTradeCategory === "Vendor") return c.includes("vendor") || c.includes("supplier");
    return !c.includes("team") && !c.includes("employee") && !c.includes("vendor") && !c.includes("supplier");
  });

  const sorted = [...inCat].sort((a, b) =>
    String(a.company || a.name || "").localeCompare(String(b.company || b.name || ""))
  );

  const filtered = sorted.filter(item => {
    if (!q) return true;
    const hay = `${item.company || ""} ${item.name || ""} ${item.trade || ""} ${item.phone || ""} ${item.email || ""}`.toLowerCase();
    return hay.includes(q);
  });

  sel.innerHTML = `<option value="">-- Select ${currentTradeCategory} (${filtered.length}) --</option>` +
    filtered.map(item => {
      const idx = allDirectory.indexOf(item);
      const disp = buildDirectoryDisplayLabel(item);
      return `<option value="${idx}">${escapeHtml(disp)}</option>`;
    }).join("");

  if (prevVal !== "") sel.value = prevVal;
  if (hint) hint.textContent = `Showing ${filtered.length} of ${inCat.length} ${currentTradeCategory.toLowerCase()}s`;
}

function buildDirectoryDisplayLabel(item) {
  const comp = String(item.company || "").trim();
  const person = String(item.name || "").trim();
  const trade = String(item.trade || "").trim();
  let main = comp || person || "Unnamed";
  if (comp && person && comp.toLowerCase() !== person.toLowerCase()) {
    main += ` (${person})`;
  }
  if (trade) main += ` - ${trade}`;
  return main;
}

function getSelectedPrimaryTradeObj() {
  const sel = document.getElementById("wo-trade");
  if (!sel || sel.value === "") return null;
  const idx = parseInt(sel.value, 10);
  return isNaN(idx) ? null : allDirectory[idx] || null;
}

function onTradeSelected() {
  const saveMsg = document.getElementById("primary-registry-save-msg");
  if (saveMsg) saveMsg.style.display = "none";
  checkPrimaryTradeMissingContact();
}

function checkPrimaryTradeMissingContact() {
  const box = document.getElementById("primary-contact-warn-box");
  if (!box) return;

  const item = getSelectedPrimaryTradeObj();
  if (!item) {
    box.style.display = "none";
    return;
  }

  const hasPhone = isValidUsPhone(item.phone);
  const hasEmail = isValidEmailAddress(item.email);
  const needPhone = activeDeliveryChannels.sms && !hasPhone;
  const needEmail = activeDeliveryChannels.email && !hasEmail;

  if (!needPhone && !needEmail) {
    box.style.display = "none";
    return;
  }

  box.style.display = "block";
  const cellWrap = document.getElementById("primary-cell-wrap");
  const emailWrap = document.getElementById("primary-email-wrap");
  const cellInp = document.getElementById("primary-missing-cell");
  const emailInp = document.getElementById("primary-missing-email");

  cellWrap.style.display = needPhone ? "block" : "none";
  emailWrap.style.display = needEmail ? "block" : "none";

  if (needPhone && !cellInp.value) cellInp.value = formatUsPhoneDisplay(item.phone || "");
  if (needEmail && !emailInp.value) emailInp.value = item.email || "";

  const titleEl = document.getElementById("primary-contact-warn-title");
  const who = item.company || item.name || "Selected recipient";
  const missingParts = [];
  if (needPhone) missingParts.push("Cell Phone");
  if (needEmail) missingParts.push("Email Address");
  titleEl.textContent = `⚠️ Missing ${missingParts.join(" & ")} for ${who}`;
}

function onPrimaryMissingInput(field) {
  const errEl = document.getElementById(field === "cell" ? "primary-cell-error" : "primary-email-error");
  const inpEl = document.getElementById(field === "cell" ? "primary-missing-cell" : "primary-missing-email");
  if (errEl) errEl.style.display = "none";
  if (inpEl) inpEl.classList.remove("input-error");
}

function formatAndValidatePrimaryInput(field) {
  if (field === "cell") {
    const inp = document.getElementById("primary-missing-cell");
    const err = document.getElementById("primary-cell-error");
    const val = inp.value.trim();
    if (!val) return false;
    if (isValidUsPhone(val)) {
      inp.value = formatUsPhoneDisplay(val);
      inp.classList.remove("input-error");
      err.style.display = "none";
      return true;
    } else {
      inp.classList.add("input-error");
      err.textContent = "Please enter a valid 10-digit US cell number.";
      err.style.display = "block";
      return false;
    }
  } else {
    const inp = document.getElementById("primary-missing-email");
    const err = document.getElementById("primary-email-error");
    const val = inp.value.trim();
    if (!val) return false;
    if (isValidEmailAddress(val)) {
      inp.classList.remove("input-error");
      err.style.display = "none";
      return true;
    } else {
      inp.classList.add("input-error");
      err.textContent = "Please enter a valid email address (e.g., name@company.com).";
      err.style.display = "block";
      return false;
    }
  }
}

async function savePrimaryMissingToRegistry() {
  const item = getSelectedPrimaryTradeObj();
  if (!item) return;

  const cellWrap = document.getElementById("primary-cell-wrap");
  const emailWrap = document.getElementById("primary-email-wrap");
  const cellInp = document.getElementById("primary-missing-cell");
  const emailInp = document.getElementById("primary-missing-email");
  const btn = document.getElementById("btn-save-primary-registry");
  const msgEl = document.getElementById("primary-registry-save-msg");

  let newPhone = item.phone || "";
  let newEmail = item.email || "";

  if (cellWrap.style.display !== "none") {
    if (!formatAndValidatePrimaryInput("cell")) return;
    newPhone = formatUsPhoneDisplay(cellInp.value.trim());
  }
  if (emailWrap.style.display !== "none") {
    if (!formatAndValidatePrimaryInput("email")) return;
    newEmail = emailInp.value.trim();
  }

  btn.disabled = true;
  btn.textContent = "Saving...";

  try {
    const payload = {
      action: "updateDirectoryContact",
      rowIndex: item.rowIndex || "",
      category: item.category || currentTradeCategory,
      company: item.company || "",
      name: item.name || "",
      trade: item.trade || "",
      phone: newPhone,
      email: newEmail
    };

    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    // Update local memory immediately
    item.phone = newPhone;
    item.email = newEmail;
    renderTradeDropdown();
    renderSecondTradeDropdown();

    if (msgEl) {
      msgEl.textContent = (data && data.status === "success")
        ? "✓ Saved to Master Registry Sheet!"
        : "✓ Saved for this Work Order (Sheet sync queued).";
      msgEl.style.display = "block";
    }
    setTimeout(() => checkPrimaryTradeMissingContact(), 1200);
  } catch (e) {
    item.phone = newPhone;
    item.email = newEmail;
    if (msgEl) {
      msgEl.textContent = "✓ Saved locally for this Work Order.";
      msgEl.style.display = "block";
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = "&#128190; Save to Master Registry Now";
  }
}

/* ========================================================================= */
/* OPTIONAL 2ND RECIPIENT LOGIC                                              */
/* ========================================================================= */
function toggleSecondRecipient() {
  secondRecipientVisible = !secondRecipientVisible;
  const box = document.getElementById("second-recip-box");
  const btn = document.getElementById("btn-toggle-second-recip");
  if (box) box.style.display = secondRecipientVisible ? "block" : "none";
  if (btn) btn.textContent = secondRecipientVisible ? "− Hide 2nd Recipient" : "+ Add 2nd Recipient (Optional)";
  if (secondRecipientVisible) renderSecondTradeDropdown();
}

function clearAndHideSecondRecipient() {
  secondRecipientVisible = false;
  document.getElementById("second-recip-box").style.display = "none";
  document.getElementById("btn-toggle-second-recip").textContent = "+ Add 2nd Recipient (Optional)";
  document.getElementById("wo-second-trade").value = "";
  document.getElementById("wo-second-name").value = "";
  document.getElementById("wo-second-phone").value = "";
  document.getElementById("wo-second-email").value = "";
  document.getElementById("second-locked-badge").style.display = "none";
  document.getElementById("second-inline-warn").style.display = "none";
}

function setSecondRecipientChannel(channel) {
  secondRecipientChannel = channel;
  document.getElementById("lbl-second-radio-sms").classList.toggle("active", channel === "sms");
  document.getElementById("lbl-second-radio-email").classList.toggle("active", channel === "email");
  document.getElementById("second-phone-field-wrap").style.display = channel === "sms" ? "block" : "none";
  document.getElementById("second-email-field-wrap").style.display = channel === "email" ? "block" : "none";
  onSecondTradeSelected();
}

function clearSecondTradeSearch() {
  const inp = document.getElementById("wo-second-trade-search");
  if (inp) inp.value = "";
  renderSecondTradeDropdown();
}

function renderSecondTradeDropdown() {
  const sel = document.getElementById("wo-second-trade");
  if (!sel) return;
  const q = ((document.getElementById("wo-second-trade-search") || {}).value || "").toLowerCase().trim();
  const prevVal = sel.value;

  const sorted = [...allDirectory].sort((a, b) =>
    String(a.company || a.name || "").localeCompare(String(b.company || b.name || ""))
  );

  const filtered = sorted.filter(item => {
    if (!q) return true;
    const hay = `${item.category || ""} ${item.company || ""} ${item.name || ""} ${item.trade || ""}`.toLowerCase();
    return hay.includes(q);
  });

  sel.innerHTML = `<option value="">-- Manual Entry / None Selected --</option>` +
    filtered.map(item => {
      const idx = allDirectory.indexOf(item);
      const catTag = item.category ? `[${item.category}] ` : "";
      return `<option value="${idx}">${escapeHtml(catTag + buildDirectoryDisplayLabel(item))}</option>`;
    }).join("");

  if (prevVal !== "") sel.value = prevVal;
}

function onSecondTradeSelected() {
  const sel = document.getElementById("wo-second-trade");
  const badge = document.getElementById("second-locked-badge");
  const warn = document.getElementById("second-inline-warn");
  badge.style.display = "none";
  warn.style.display = "none";

  if (!sel || sel.value === "") return;
  const idx = parseInt(sel.value, 10);
  const item = isNaN(idx) ? null : allDirectory[idx];
  if (!item) return;

  const dispName = item.name || item.company || "";
  document.getElementById("wo-second-name").value = dispName;
  document.getElementById("wo-second-phone").value = formatUsPhoneDisplay(item.phone || "");
  document.getElementById("wo-second-email").value = item.email || "";

  if (secondRecipientChannel === "sms") {
    if (isValidUsPhone(item.phone)) {
      badge.textContent = `✓ Directory Cell Loaded: ${formatUsPhoneDisplay(item.phone)}`;
      badge.style.display = "block";
    } else {
      warn.textContent = `⚠️ ${dispName} does not have a cell phone on file. Enter a 10-digit cell below or switch to Email Copy.`;
      warn.style.display = "block";
    }
  } else {
    if (isValidEmailAddress(item.email)) {
      badge.textContent = `✓ Directory Email Loaded: ${item.email}`;
      badge.style.display = "block";
    } else {
      warn.textContent = `⚠️ ${dispName} does not have an email on file. Enter an email below or switch to Text Message (SMS).`;
      warn.style.display = "block";
    }
  }
}

function onSecondManualFieldInput() {
  document.getElementById("second-phone-error").style.display = "none";
  document.getElementById("second-email-error").style.display = "none";
  document.getElementById("wo-second-phone").classList.remove("input-error");
  document.getElementById("wo-second-email").classList.remove("input-error");
}

function formatAndValidateSecondInput(field) {
  if (field === "cell") {
    const inp = document.getElementById("wo-second-phone");
    const err = document.getElementById("second-phone-error");
    const val = inp.value.trim();
    if (!val) return false;
    if (isValidUsPhone(val)) {
      inp.value = formatUsPhoneDisplay(val);
      inp.classList.remove("input-error");
      err.style.display = "none";
      return true;
    } else {
      inp.classList.add("input-error");
      err.textContent = "Please enter a valid 10-digit US cell number.";
      err.style.display = "block";
      return false;
    }
  } else {
    const inp = document.getElementById("wo-second-email");
    const err = document.getElementById("second-email-error");
    const val = inp.value.trim();
    if (!val) return false;
    if (isValidEmailAddress(val)) {
      inp.classList.remove("input-error");
      err.style.display = "none";
      return true;
    } else {
      inp.classList.add("input-error");
      err.textContent = "Please enter a valid email address.";
      err.style.display = "block";
      return false;
    }
  }
}

/* ========================================================================= */
/* DELIVERY CHANNELS & LINE ITEMS                                            */
/* ========================================================================= */
function toggleDeliveryChannel(channel) {
  activeDeliveryChannels[channel] = !activeDeliveryChannels[channel];
  if (!activeDeliveryChannels.sms && !activeDeliveryChannels.email) {
    activeDeliveryChannels[channel] = true;
  }
  const smsBtn = document.getElementById("btn-mode-sms");
  const emailBtn = document.getElementById("btn-mode-email");

  smsBtn.classList.toggle("active", activeDeliveryChannels.sms);
  emailBtn.classList.toggle("active", activeDeliveryChannels.email);
  smsBtn.innerHTML = (activeDeliveryChannels.sms ? "&#10003; " : "") + "Text Message (SMS)";
  emailBtn.innerHTML = (activeDeliveryChannels.email ? "&#10003; " : "&#9993;&#65039; ") + "Email Work Order";

  checkPrimaryTradeMissingContact();
}

function addWoLineItem() {
  const container = document.getElementById("wo-items-container");
  const count = container.querySelectorAll(".wo-item-row").length + 1;
  const row = document.createElement("div");
  row.className = "wo-item-row";
  row.innerHTML = `
    <input type="text" class="form-control wo-item-input" placeholder="${count}. Additional task or detail...">
    <button type="button" class="btn-remove-photo" onclick="this.parentElement.remove()">&#10005;</button>
  `;
  container.appendChild(row);
}

function startDictation() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    alert("Voice dictation is not supported in this browser. You can use your phone keyboard's microphone button directly inside any text box.");
    return;
  }
  const btn = document.getElementById("btn-voice-wo");
  const recognition = new SpeechRec();
  recognition.lang = "en-US";
  recognition.interimResults = false;

  btn.textContent = "🎙️ Listening...";
  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    const inputs = document.querySelectorAll(".wo-item-input");
    const lastInp = inputs[inputs.length - 1];
    if (lastInp) {
      lastInp.value = lastInp.value ? `${lastInp.value} ${transcript}` : transcript;
    }
  };
  recognition.onerror = () => { btn.innerHTML = "&#127908; Voice Dictate"; };
  recognition.onend = () => { btn.innerHTML = "&#127908; Voice Dictate"; };
  recognition.start();
}

/* ========================================================================= */
/* PHOTO COMPRESSION & IN-BROWSER VIDEO RECORDER                             */
/* ========================================================================= */
function triggerMediaPicker(inputId) {
  const el = document.getElementById(inputId);
  if (el) {
    el.value = "";
    el.click();
  }
}

async function handleMediaUpload(event, targetKey) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  const targetArr = targetKey === "wo" ? woMediaItems : logMediaItems;

  for (const file of files) {
    if (file.type.startsWith("image/")) {
      const compressed = await compressImageFile(file, 1280, 0.72);
      targetArr.push({
        type: "image",
        name: file.name || `Photo_${Date.now()}.jpg`,
        mimeType: "image/jpeg",
        base64: compressed.base64,
        previewUrl: compressed.dataUrl,
        sizeKb: compressed.sizeKb,
        caption: ""
      });
    } else if (file.type.startsWith("video/")) {
      if (file.size > 18 * 1024 * 1024) {
        alert(`"${file.name}" is over 18 MB. Please use the built-in "Record Video" button for compact job-site clips.`);
        continue;
      }
      const vidData = await readFileAsBase64(file);
      targetArr.push({
        type: "video",
        name: file.name || `Video_${Date.now()}.mp4`,
        mimeType: file.type || "video/mp4",
        base64: vidData.base64,
        previewUrl: vidData.dataUrl,
        sizeKb: Math.round(file.size / 1024),
        caption: ""
      });
    }
  }
  renderMediaList(targetKey);
}

function compressImageFile(file, maxDim, quality) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const base64 = dataUrl.split(",")[1];
        const sizeKb = Math.round((base64.length * 3) / 4 / 1024);
        resolve({ dataUrl, base64, sizeKb });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function readFileAsBase64(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const base64 = dataUrl.split(",")[1];
      resolve({ dataUrl, base64 });
    };
    reader.readAsDataURL(file);
  });
}

function renderMediaList(targetKey) {
  const listEl = document.getElementById(targetKey === "wo" ? "wo-photo-list" : "log-photo-list");
  const items = targetKey === "wo" ? woMediaItems : logMediaItems;
  if (!listEl) return;

  listEl.innerHTML = items.map((item, idx) => {
    const thumbHtml = item.type === "video"
      ? `<video src="${item.previewUrl}" class="photo-thumb" muted playsinline></video><span class="photo-size-tag video-tag">VIDEO ${item.sizeKb}KB</span>`
      : `<img src="${item.previewUrl}" class="photo-thumb" alt="Site photo"><span class="photo-size-tag">${item.sizeKb} KB</span>`;

    return `<div class="photo-item">
      <div class="photo-thumb-wrap">${thumbHtml}</div>
      <div style="flex:1; min-width:0;">
        <div style="font-size:0.76rem; font-weight:700; color:#1a2b4c; margin-bottom:4px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.name)}</div>
        <input type="text" class="form-control" style="padding:6px 8px; font-size:0.82rem;" placeholder="Optional photo/video caption..." value="${escapeHtml(item.caption || "")}" oninput="updateMediaCaption('${targetKey}', ${idx}, this.value)">
      </div>
      <button type="button" class="btn-remove-photo" onclick="removeMediaItem('${targetKey}', ${idx})">Remove</button>
    </div>`;
  }).join("");
}

function updateMediaCaption(targetKey, idx, val) {
  const items = targetKey === "wo" ? woMediaItems : logMediaItems;
  if (items[idx]) items[idx].caption = val;
}

function removeMediaItem(targetKey, idx) {
  const items = targetKey === "wo" ? woMediaItems : logMediaItems;
  items.splice(idx, 1);
  renderMediaList(targetKey);
}

async function openVideoRecorderModal(targetKey) {
  videoRecContext = targetKey;
  recordedChunks = [];
  recSecondsElapsed = 0;
  updateRecTimerDisplay();

  const modal = document.getElementById("video-recorder-modal");
  const statusEl = document.getElementById("video-rec-status");
  const recBtn = document.getElementById("btn-start-stop-rec");
  modal.style.display = "flex";
  statusEl.textContent = "Requesting camera & microphone...";
  recBtn.innerHTML = "&#9679; Start Recording";
  recBtn.disabled = true;

  await startCameraStream();
}

async function startCameraStream() {
  stopCameraStream();
  const statusEl = document.getElementById("video-rec-status");
  const recBtn = document.getElementById("btn-start-stop-rec");
  const preview = document.getElementById("video-rec-preview");

  try {
    videoStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: currentFacingMode, width: { ideal: 640 }, height: { ideal: 480 } },
      audio: true
    });
    preview.srcObject = videoStream;
    statusEl.textContent = "Camera ready. Tap Start Recording (Max 45s).";
    recBtn.disabled = false;
  } catch (err) {
    statusEl.textContent = "Unable to access camera. Check browser camera permissions.";
  }
}

function stopCameraStream() {
  if (recTimerInterval) {
    clearInterval(recTimerInterval);
    recTimerInterval = null;
  }
  if (videoStream) {
    videoStream.getTracks().forEach(t => t.stop());
    videoStream = null;
  }
}

async function switchVideoCamera() {
  if (mediaRecorder && mediaRecorder.state === "recording") return;
  currentFacingMode = currentFacingMode === "environment" ? "user" : "environment";
  await startCameraStream();
}

function toggleVideoRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  if (!videoStream) return;

  recordedChunks = [];
  recSecondsElapsed = 0;
  updateRecTimerDisplay();

  const options = { mimeType: "video/webm;codecs=vp8,opus", videoBitsPerSecond: 450000 };
  try {
    mediaRecorder = new MediaRecorder(videoStream, options);
  } catch (e) {
    mediaRecorder = new MediaRecorder(videoStream);
  }

  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) recordedChunks.push(e.data);
  };

  mediaRecorder.onstop = async () => {
    clearInterval(recTimerInterval);
    document.getElementById("rec-dot").classList.remove("recording");
    document.getElementById("video-rec-status").textContent = "Compressing & attaching video...";

    const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || "video/webm" });
    const dataUrl = await new Promise(res => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.readAsDataURL(blob);
    });
    const base64 = dataUrl.split(",")[1];
    const sizeKb = Math.round(blob.size / 1024);

    const targetArr = videoRecContext === "wo" ? woMediaItems : logMediaItems;
    targetArr.push({
      type: "video",
      name: `SiteVideo_${Date.now()}.webm`,
      mimeType: blob.type || "video/webm",
      base64,
      previewUrl: dataUrl,
      sizeKb,
      caption: ""
    });
    renderMediaList(videoRecContext);
    closeVideoRecorderModal();
  };

  mediaRecorder.start(250);
  document.getElementById("rec-dot").classList.add("recording");
  document.getElementById("btn-start-stop-rec").innerHTML = "&#9632; Stop &amp; Attach";
  document.getElementById("video-rec-status").textContent = "Recording in progress...";

  recTimerInterval = setInterval(() => {
    recSecondsElapsed++;
    updateRecTimerDisplay();
    if (recSecondsElapsed >= 45 && mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
    }
  }, 1000);
}

function updateRecTimerDisplay() {
  const el = document.getElementById("rec-timer-text");
  if (!el) return;
  const mins = String(Math.floor(recSecondsElapsed / 60)).padStart(2, "0");
  const secs = String(recSecondsElapsed % 60).padStart(2, "0");
  el.textContent = `${mins}:${secs} / 00:45`;
}

function closeVideoRecorderModal() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    try { mediaRecorder.stop(); } catch (e) {}
  }
  stopCameraStream();
  document.getElementById("video-recorder-modal").style.display = "none";
}

/* ========================================================================= */
/* GOOGLE CALENDAR LINK GENERATOR & URL SHORTENER (SMS ~25 CHARS)            */
/* ========================================================================= */
function buildGoogleCalendarAddUrl(title, dateIso, time24, location, details) {
  const cleanDate = (dateIso || getLocalIsoDate()).replace(/-/g, "");
  const [hh, mm] = (time24 || "08:00").split(":");
  const startH = String(hh || "08").padStart(2, "0");
  const startM = String(mm || "00").padStart(2, "0");
  const endH = String(Math.min(23, parseInt(startH, 10) + 1)).padStart(2, "0");

  const datesParam = `${cleanDate}T${startH}${startM}00/${cleanDate}T${endH}${startM}00`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: datesParam,
    location: location || "",
    details: details || ""
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

async function shortenUrlForSms(longUrl) {
  if (!longUrl) return "";
  if (longUrl.length <= 32) return longUrl;
  try {
    const res = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(longUrl)}`);
    if (res.ok) {
      const shortTxt = (await res.text()).trim();
      if (shortTxt.startsWith("http")) return shortTxt;
    }
  } catch (e) {}
  return longUrl;
}

/* ========================================================================= */
/* WORK ORDER SUBMISSION & SMS / EMAIL DISPATCH                              */
/* ========================================================================= */
async function handleWorkOrderSubmit(event) {
  event.preventDefault();

  const projSel = document.getElementById("wo-project");
  const projectVal = projSel.value;
  if (!projectVal) {
    alert("Please select a Project / Job Site.");
    return;
  }

  const tradeObj = getSelectedPrimaryTradeObj();
  if (!tradeObj) {
    alert("Please select a Trade Partner / Recipient.");
    return;
  }

  // Validate primary missing contact fields if shown
  let primaryPhone = tradeObj.phone || "";
  let primaryEmail = tradeObj.email || "";
  const cellWrap = document.getElementById("primary-cell-wrap");
  const emailWrap = document.getElementById("primary-email-wrap");

  if (cellWrap && cellWrap.style.display !== "none") {
    if (!formatAndValidatePrimaryInput("cell")) return;
    primaryPhone = formatUsPhoneDisplay(document.getElementById("primary-missing-cell").value.trim());
    tradeObj.phone = primaryPhone;
  }
  if (emailWrap && emailWrap.style.display !== "none") {
    if (!formatAndValidatePrimaryInput("email")) return;
    primaryEmail = document.getElementById("primary-missing-email").value.trim();
    tradeObj.email = primaryEmail;
  }

  // Validate 2nd recipient if expanded
  let secondRecip = null;
  if (secondRecipientVisible) {
    const secName = document.getElementById("wo-second-name").value.trim();
    const secPhone = document.getElementById("wo-second-phone").value.trim();
    const secEmail = document.getElementById("wo-second-email").value.trim();

    if (secondRecipientChannel === "sms" && (secName || secPhone)) {
      if (!formatAndValidateSecondInput("cell")) return;
      secondRecip = {
        channel: "sms",
        name: secName || "Team Member",
        phone: formatUsPhoneDisplay(secPhone),
        email: ""
      };
    } else if (secondRecipientChannel === "email" && (secName || secEmail)) {
      if (!formatAndValidateSecondInput("email")) return;
      secondRecip = {
        channel: "email",
        name: secName || "Team Member",
        phone: "",
        email: secEmail
      };
    }
  }

  const lineItems = Array.from(document.querySelectorAll(".wo-item-input"))
    .map(inp => inp.value.trim())
    .filter(Boolean);

  if (!lineItems.length) {
    alert("Please enter at least one Scope of Work item.");
    return;
  }

  const woDate = document.getElementById("wo-date").value || getLocalIsoDate();
  const woTime = document.getElementById("wo-time").value || "08:00";
  const calendarSync = document.getElementById("wo-calendar-sync").checked;
  const opt = projSel.options[projSel.selectedIndex];
  const jobAddress = (opt && opt.dataset.address) || projectVal;

  const submitBtn = document.getElementById("wo-submit-btn");
  const statusBox = document.getElementById("wo-status");
  submitBtn.disabled = true;
  submitBtn.textContent = "Saving & Dispatching...";
  statusBox.className = "status-box status-loading";
  statusBox.style.display = "block";
  statusBox.textContent = "Saving Work Order to Google Drive, Sheets & Calendar...";

  const payload = {
    action: "submitWorkOrder",
    woNumber: currentWoNumber,
    projectName: projectVal,
    jobAddress,
    category: tradeObj.category || currentTradeCategory,
    company: tradeObj.company || "",
    recipientName: tradeObj.name || tradeObj.company || "",
    trade: tradeObj.trade || "",
    phone: primaryPhone,
    email: primaryEmail,
    rowIndex: tradeObj.rowIndex || "",
    sendSms: activeDeliveryChannels.sms,
    sendEmail: activeDeliveryChannels.email,
    secondRecipient: secondRecip,
    targetDate: woDate,
    targetTime: woTime,
    calendarSync,
    items: lineItems,
    media: woMediaItems
  };

  let backendData = null;
  if (!navigator.onLine) {
    enqueueOfflineItem(`${currentWoNumber} - ${projectVal}`, payload);
    statusBox.className = "status-box status-warning";
    statusBox.textContent = `Offline: ${currentWoNumber} saved to device queue and will upload automatically when signal returns.`;
  } else {
    try {
      const res = await fetch(SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });
      backendData = await res.json();
      if (backendData && backendData.status === "success") {
        statusBox.className = "status-box status-success";
        statusBox.textContent = `✓ ${currentWoNumber} saved to Sheet & Drive${activeDeliveryChannels.email ? " + Email sent!" : "!"}`;
      } else {
        throw new Error((backendData && backendData.message) || "Server error");
      }
    } catch (err) {
      enqueueOfflineItem(`${currentWoNumber} - ${projectVal}`, payload);
      statusBox.className = "status-box status-warning";
      statusBox.textContent = `Connection issue: ${currentWoNumber} saved to Offline Queue so nothing is lost.`;
    }
  }

  // Build short Calendar Link (~25 chars) prioritizing backend short URL first
  const calTitle = `${currentWoNumber}: ${tradeObj.company || tradeObj.name || "Work Order"} - ${jobAddress}`;
  const calDetails = lineItems.map((it, i) => `${i + 1}. ${it}`).join("\n");
  const fullCalUrl = buildGoogleCalendarAddUrl(calTitle, woDate, woTime, jobAddress, calDetails);
  let shortCalUrl = (backendData && (backendData.shortCalendarUrl || backendData.calendarUrl)) || "";
  if (!shortCalUrl || shortCalUrl.length > 40) {
    shortCalUrl = await shortenUrlForSms(fullCalUrl);
  }

  // Format crisp SMS & Summary text
  const itemsText = lineItems.map((it, i) => `${i + 1}. ${it}`).join("\n");
  const driveFolderNote = (backendData && backendData.folderUrl) ? `\nPhotos/Plans: ${backendData.folderUrl}` : "";
  const smsBody = [
    `BIDDISON HOMES ${currentWoNumber}`,
    `Job: ${jobAddress}`,
    `Date: ${formatDateReadable(woDate)} @ ${formatTime12Hour(woTime)}`,
    `Scope:\n${itemsText}`,
    `Add to Calendar: ${shortCalUrl}${driveFolderNote}`
  ].join("\n");

  const summaryBox = document.getElementById("wo-summary-box");
  const summaryText = document.getElementById("wo-summary-text");
  if (summaryBox && summaryText) {
    summaryText.value = smsBody;
    summaryBox.style.display = "block";
  }

  // Render 1-tap SMS launch buttons
  const smsArea = document.getElementById("wo-sms-launch-area");
  const smsBtns = document.getElementById("wo-sms-buttons-container");
  let smsHtml = "";

  if (activeDeliveryChannels.sms && isValidUsPhone(primaryPhone)) {
    const digits = normalizeUsPhone(primaryPhone);
    const whoLabel = tradeObj.company || tradeObj.name || "Primary Trade";
    smsHtml += `<a class="btn-sms-launch" href="sms:+1${digits}?&body=${encodeURIComponent(smsBody)}">&#128172; Send Text to ${escapeHtml(whoLabel)} (${escapeHtml(primaryPhone)})</a>`;
  }

  if (secondRecip && secondRecip.channel === "sms" && isValidUsPhone(secondRecip.phone)) {
    const digits2 = normalizeUsPhone(secondRecip.phone);
    smsHtml += `<a class="btn-sms-launch secondary-sms" href="sms:+1${digits2}?&body=${encodeURIComponent(smsBody)}">&#128172; Send Text to 2nd Recipient: ${escapeHtml(secondRecip.name)} (${escapeHtml(secondRecip.phone)})</a>`;
  }

  if (smsHtml) {
    smsBtns.innerHTML = smsHtml;
    smsArea.style.display = "block";
  } else {
    smsArea.style.display = "none";
  }

  submitBtn.disabled = false;
  submitBtn.textContent = "Save & Prepare Work Order";
  fetchNextWoNumber();
}

function copySummary() {
  const ta = document.getElementById("wo-summary-text");
  if (!ta) return;
  ta.select();
  navigator.clipboard.writeText(ta.value);
  alert("Work order text copied to clipboard!");
}

/* ========================================================================= */
/* DAILY FIELD LOG SUBMISSION                                                */
/* ========================================================================= */
async function handleFieldLogSubmit(event) {
  event.preventDefault();
  const projVal = document.getElementById("log-project").value;
  if (!projVal) {
    alert("Please select a Project / Job Site.");
    return;
  }

  const logDate = document.getElementById("log-date").value || getLocalIsoDate();
  const weather = document.getElementById("log-weather").value;
  const trades = document.getElementById("log-trades").value.trim();
  const notes = document.getElementById("log-notes").value.trim();

  const btn = document.getElementById("log-submit-btn");
  const statusBox = document.getElementById("log-status");
  btn.disabled = true;
  btn.textContent = "Saving Field Log...";
  statusBox.className = "status-box status-loading";
  statusBox.style.display = "block";
  statusBox.textContent = "Uploading Field Log & media to Project Folder...";

  const payload = {
    action: "submitFieldLog",
    projectName: projVal,
    date: logDate,
    weather,
    tradesOnSite: trades,
    notes,
    media: logMediaItems
  };

  if (!navigator.onLine) {
    enqueueOfflineItem(`Field Log (${projVal} - ${logDate})`, payload);
    statusBox.className = "status-box status-warning";
    statusBox.textContent = "Offline: Field Log saved to device queue and will sync when signal returns.";
    resetFieldLogForm();
    btn.disabled = false;
    btn.textContent = "Save Daily Field Log & Media";
    return;
  }

  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data && data.status === "success") {
      statusBox.className = "status-box status-success";
      statusBox.textContent = "✓ Daily Field Log & media saved to Project Drive Folder!";
      resetFieldLogForm();
    } else {
      throw new Error((data && data.message) || "Upload failed");
    }
  } catch (err) {
    enqueueOfflineItem(`Field Log (${projVal} - ${logDate})`, payload);
    statusBox.className = "status-box status-warning";
    statusBox.textContent = "Network hiccup: Field Log saved safely in Offline Queue.";
    resetFieldLogForm();
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Daily Field Log & Media";
  }
}

function resetFieldLogForm() {
  document.getElementById("log-trades").value = "";
  document.getElementById("log-notes").value = "";
  logMediaItems = [];
  renderMediaList("log");
}

/* ========================================================================= */
/* JOB FILES & GOOGLE DRIVE FOLDER EXPLORER                                  */
/* ========================================================================= */
async function loadProjectFiles(folderIdOverride, folderLabelOverride) {
  const sel = document.getElementById("docs-project");
  const container = document.getElementById("drive-files-container");
  const navBar = document.getElementById("drive-nav-bar");
  const crumb = document.getElementById("drive-breadcrumb");
  const backBtn = document.getElementById("btn-drive-back");
  const openLink = document.getElementById("drive-open-folder-link");

  if (!sel || !sel.value) {
    navBar.style.display = "none";
    container.innerHTML = `<p style="font-size:0.85rem; color:var(--text-muted);">Choose a project above to view blueprints, selections, and specs.</p>`;
    return;
  }

  if (!folderIdOverride) {
    const opt = sel.options[sel.selectedIndex];
    const rootFolderId = (opt && opt.dataset.folderId) || "";
    driveNavStack = [{ id: rootFolderId, name: sel.value }];
  } else {
    driveNavStack.push({ id: folderIdOverride, name: folderLabelOverride || "Subfolder" });
  }

  const currentNode = driveNavStack[driveNavStack.length - 1];
  navBar.style.display = "flex";
  crumb.textContent = driveNavStack.map(n => n.name).join(" / ");
  backBtn.style.display = driveNavStack.length > 1 ? "inline-block" : "none";
  if (currentNode.id) {
    openLink.href = `https://drive.google.com/drive/folders/${currentNode.id}`;
    openLink.style.display = "inline-flex";
  } else {
    openLink.style.display = "none";
  }

  container.innerHTML = `<p style="font-size:0.85rem; color:#075985;">Loading files from Google Drive...</p>`;

  try {
    const url = `${SCRIPT_URL}?action=listProjectFiles&projectName=${encodeURIComponent(sel.value)}&folderId=${encodeURIComponent(currentNode.id || "")}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();

    if (!data || data.status !== "success") {
      container.innerHTML = `<p style="font-size:0.85rem; color:#c0392b;">Could not load folder contents.</p>`;
      return;
    }

    if (data.folderUrl && openLink) {
      openLink.href = data.folderUrl;
      openLink.style.display = "inline-flex";
    }

    const folders = data.folders || [];
    const files = data.files || [];

    if (!folders.length && !files.length) {
      container.innerHTML = `<p style="font-size:0.85rem; color:#64748b;">This folder is currently empty.</p>`;
      return;
    }

    let html = "";
    folders.forEach(f => {
      html += `<div class="drive-file-card">
        <div class="drive-file-title-wrap">
          <span class="file-icon-tag" style="background:#dbeafe; color:#1e40af;">FOLDER</span>
          <strong>${escapeHtml(f.name)}</strong>
        </div>
        <div class="drive-file-actions">
          <button type="button" class="btn-file-act btn-file-open" onclick="loadProjectFiles('${escapeHtml(f.id)}', '${escapeHtml(f.name)}')">Open Folder &#8594;</button>
        </div>
      </div>`;
    });

    files.forEach(file => {
      const ext = (file.name.split(".").pop() || "FILE").toUpperCase().slice(0, 5);
      const previewUrl = file.previewUrl || `https://drive.google.com/file/d/${file.id}/preview`;
      const viewUrl = file.url || `https://drive.google.com/file/d/${file.id}/view`;

      html += `<div class="drive-file-card">
        <div class="drive-file-title-wrap">
          <span class="file-icon-tag">${escapeHtml(ext)}</span>
          <span>${escapeHtml(file.name)}</span>
        </div>
        <div class="drive-file-actions">
          <button type="button" class="btn-file-act" onclick="openFilePreviewModal('${escapeHtml(file.name)}', '${escapeHtml(previewUrl)}', '${escapeHtml(viewUrl)}')">&#128065; Preview</button>
          <button type="button" class="btn-file-act" onclick="openFileShareModal('email', '${escapeHtml(file.id)}', '${escapeHtml(file.name)}', '${escapeHtml(viewUrl)}')">&#9993; Email</button>
          <button type="button" class="btn-file-act" onclick="openFileShareModal('sms', '${escapeHtml(file.id)}', '${escapeHtml(file.name)}', '${escapeHtml(viewUrl)}')">&#128172; Text</button>
        </div>
      </div>`;
    });

    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<p style="font-size:0.85rem; color:#c0392b;">Offline or unable to reach Google Drive.</p>`;
  }
}

function navigateDriveBack() {
  if (driveNavStack.length <= 1) return;
  driveNavStack.pop();
  const prev = driveNavStack.pop();
  loadProjectFiles(prev.id, prev.name);
}

function openFilePreviewModal(title, previewUrl, fullUrl) {
  document.getElementById("preview-modal-title").textContent = title;
  document.getElementById("preview-open-tab-link").href = fullUrl;
  document.getElementById("preview-iframe").src = previewUrl;
  document.getElementById("file-preview-modal").style.display = "flex";
}

function closeFilePreviewModal() {
  document.getElementById("preview-iframe").src = "about:blank";
  document.getElementById("file-preview-modal").style.display = "none";
}

function populateShareRecipientSelect() {
  const sel = document.getElementById("share-recip-select");
  if (!sel) return;
  const sorted = [...allDirectory].sort((a, b) =>
    String(a.company || a.name || "").localeCompare(String(b.company || b.name || ""))
  );
  sel.innerHTML = `<option value="">-- Select Team / Subcontractor / Vendor --</option>` +
    sorted.map((item, idx) => {
      const origIdx = allDirectory.indexOf(item);
      return `<option value="${origIdx}">${escapeHtml(buildDirectoryDisplayLabel(item))}</option>`;
    }).join("");
}

function applyShareRecipient() {
  const sel = document.getElementById("share-recip-select");
  if (!sel || sel.value === "") return;
  const item = allDirectory[parseInt(sel.value, 10)];
  if (!item) return;
  if (item.email) document.getElementById("share-email-to").value = item.email;
  if (item.phone) document.getElementById("share-sms-phone").value = formatUsPhoneDisplay(item.phone);
}

function openFileShareModal(mode, fileId, fileName, fileUrl) {
  activeShareContext = { mode, fileId, fileName, fileUrl };
  document.getElementById("share-modal-title").textContent = mode === "email" ? "Email Project File" : "Text Project File Link";
  document.getElementById("share-file-badge").textContent = fileName;
  document.getElementById("share-email-fields").style.display = mode === "email" ? "block" : "none";
  document.getElementById("share-sms-fields").style.display = mode === "sms" ? "block" : "none";
  document.getElementById("share-email-subj").value = `BIDDISON Homes Plan / File: ${fileName}`;
  document.getElementById("share-msg-body").value = `Here is the project file from BIDDISON Homes:\n${fileName}\n${fileUrl}`;
  document.getElementById("share-status-box").style.display = "none";
  document.getElementById("btn-execute-share").textContent = mode === "email" ? "Send Email Now" : "Open Text Message";
  document.getElementById("file-share-modal").style.display = "flex";
}

function closeFileShareModal() {
  activeShareContext = null;
  document.getElementById("file-share-modal").style.display = "none";
}

async function executeFileShare() {
  if (!activeShareContext) return;
  const statusBox = document.getElementById("share-status-box");
  const msgBody = document.getElementById("share-msg-body").value.trim();

  if (activeShareContext.mode === "sms") {
    const rawPhone = document.getElementById("share-sms-phone").value.trim();
    if (!isValidUsPhone(rawPhone)) {
      alert("Please enter a valid 10-digit cell phone number.");
      return;
    }
    const digits = normalizeUsPhone(rawPhone);
    window.location.href = `sms:+1${digits}?&body=${encodeURIComponent(msgBody)}`;
    closeFileShareModal();
    return;
  }

  const toEmail = document.getElementById("share-email-to").value.trim();
  const subj = document.getElementById("share-email-subj").value.trim();
  if (!toEmail) {
    alert("Please enter at least one recipient email address.");
    return;
  }

  const btn = document.getElementById("btn-execute-share");
  btn.disabled = true;
  btn.textContent = "Sending Email...";
  statusBox.className = "status-box status-loading";
  statusBox.style.display = "block";
  statusBox.textContent = "Sending email via Google Workspace...";

  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "shareDriveFileEmail",
        fileId: activeShareContext.fileId,
        fileName: activeShareContext.fileName,
        fileUrl: activeShareContext.fileUrl,
        to: toEmail,
        subject: subj,
        body: msgBody
      })
    });
    const data = await res.json();
    if (data && data.status === "success") {
      statusBox.className = "status-box status-success";
      statusBox.textContent = "✓ Email sent successfully!";
      setTimeout(closeFileShareModal, 1100);
    } else {
      throw new Error((data && data.message) || "Failed to send");
    }
  } catch (err) {
    statusBox.className = "status-box status-error";
    statusBox.textContent = "Error sending email: " + err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Send Email Now";
  }
}

/* ========================================================================= */
/* OFFLINE QUEUE MANAGEMENT                                                  */
/* ========================================================================= */
function getOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || "[]");
  } catch (e) {
    return [];
  }
}

function saveOfflineQueue(arr) {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(arr));
  } catch (e) {}
  refreshOfflineQueueBanner();
}

function enqueueOfflineItem(label, payload) {
  const q = getOfflineQueue();
  q.push({
    id: "Q-" + Date.now(),
    label,
    createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    payload
  });
  saveOfflineQueue(q);
}

function refreshOfflineQueueBanner() {
  const banner = document.getElementById("offline-queue-banner");
  const countEl = document.getElementById("offline-queue-count");
  const listEl = document.getElementById("offline-queue-list");
  if (!banner) return;

  const q = getOfflineQueue();
  if (!q.length) {
    banner.style.display = "none";
    return;
  }

  banner.style.display = "block";
  countEl.textContent = q.length;
  listEl.innerHTML = q.map((item, idx) => `
    <div class="offline-queue-item">
      <span><strong>${escapeHtml(item.label)}</strong> <span style="color:#64748b;">(${escapeHtml(item.createdAt)})</span></span>
      <button type="button" class="btn-remove-photo" onclick="removeOfflineQueueItem(${idx})">Discard</button>
    </div>
  `).join("");
}

function removeOfflineQueueItem(idx) {
  const q = getOfflineQueue();
  q.splice(idx, 1);
  saveOfflineQueue(q);
}

async function syncOfflineQueue() {
  if (!navigator.onLine) {
    alert("You are still offline. Items will sync automatically once cellular or Wi-Fi signal returns.");
    return;
  }
  const q = getOfflineQueue();
  if (!q.length) return;

  const btn = document.getElementById("btn-sync-queue");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Syncing...";
  }

  const remaining = [];
  for (const item of q) {
    try {
      const res = await fetch(SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(item.payload)
      });
      const data = await res.json();
      if (!data || data.status !== "success") {
        remaining.push(item);
      }
    } catch (e) {
      remaining.push(item);
    }
  }

  saveOfflineQueue(remaining);
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = "Sync Now &#8635;";
  }
}

/* ========================================================================= */
/* HR, COMPANY HOLIDAYS & LIVE 2026 VACATION TRACKER                         */
/* ========================================================================= */
const COMPANY_HOLIDAYS_2026 = [
  { name: "New Year's Day", date: "Thu, Jan 1, 2026" },
  { name: "Memorial Day", date: "Mon, May 25, 2026" },
  { name: "Independence Day (Observed)", date: "Fri, Jul 3, 2026" },
  { name: "Labor Day", date: "Mon, Sep 7, 2026" },
  { name: "Thanksgiving Day", date: "Thu, Nov 26, 2026" },
  { name: "Christmas Day", date: "Fri, Dec 25, 2026" }
];

function renderCompanyHolidays() {
  const grid = document.getElementById("company-holidays-grid");
  if (!grid) return;
  grid.innerHTML = COMPANY_HOLIDAYS_2026.map(h => `
    <div class="holiday-pill">
      <span class="holiday-pill-name">${escapeHtml(h.name)}</span>
      <span class="holiday-pill-date">${escapeHtml(h.date)}</span>
    </div>
  `).join("");
}

function calculateRequestedWorkdays() {
  const startVal = document.getElementById("hr-start").value;
  const endVal = document.getElementById("hr-end").value;
  const hint = document.getElementById("hr-days-calc-hint");
  if (!startVal || !endVal || !hint) return 0;

  const s = new Date(startVal + "T00:00:00");
  const e = new Date(endVal + "T00:00:00");
  if (e < s) {
    hint.textContent = "⚠️ End date cannot be before start date.";
    hint.style.color = "#c0392b";
    return 0;
  }

  let days = 0;
  const cur = new Date(s);
  while (cur <= e) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) days++;
    cur.setDate(cur.getDate() + 1);
  }
  hint.style.color = "#1a2b4c";
  hint.textContent = `Business Days Requested: ${days} day(s) (Mon–Fri)`;
  return days;
}

async function loadVacationTrackerData(showLoading) {
  const tbody = document.getElementById("vac-summary-tbody");
  const entriesWrap = document.getElementById("vac-entries-wrapper");
  const entriesList = document.getElementById("vac-entries-list");
  if (!tbody) return;

  if (showLoading) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#075985; padding:16px;">Refreshing 2026 vacation balances &amp; calendar entries...</td></tr>`;
  }

  try {
    const res = await fetch(`${SCRIPT_URL}?action=getVacationTracker&year=2026&t=${Date.now()}`);
    const data = await res.json();

    if (!data || data.status !== "success") {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#64748b; padding:14px;">Unable to load tracker right now. Tap Refresh Balances.</td></tr>`;
      return;
    }

    const summaryRows = data.employees || data.balances || [];
    if (!summaryRows.length) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#64748b; padding:14px;">No employee vacation rows found for 2026.</td></tr>`;
    } else {
      tbody.innerHTML = summaryRows.map(emp => {
        const allowance = Number(emp.allowance ?? emp.annualAllowance ?? 0);
        const used = Number(emp.used ?? emp.usedOrScheduled ?? 0);
        const remaining = emp.remaining !== undefined ? Number(emp.remaining) : (allowance - used);
        const remColor = remaining < 0 ? "#c0392b" : remaining <= 2 ? "#d97706" : "#166534";

        return `<tr>
          <td><strong>${escapeHtml(emp.name || emp.employee || "")}</strong></td>
          <td style="text-align:center;">${allowance} days</td>
          <td style="text-align:center;">${used} days</td>
          <td style="text-align:center; font-weight:700; color:${remColor};">${remaining} days</td>
        </tr>`;
      }).join("");
    }

    // Render ALL 2026 itemized calendar time-off entries (both past Used and future Scheduled)
    const rawEntries = data.entries || data.items || data.timeOffEntries || [];
    if (rawEntries.length > 0 && entriesWrap && entriesList) {
      entriesWrap.style.display = "block";
      const todayIso = getLocalIsoDate();

      entriesList.innerHTML = rawEntries.map(entry => {
        const startIso = String(entry.startDate || entry.date || "");
        const endIso = String(entry.endDate || startIso);
        const isPast = endIso && endIso < todayIso;
        const statusLabel = entry.status || (isPast ? "Used" : "Scheduled");
        const tagStyle = statusLabel.toLowerCase().includes("used") || isPast
          ? "background:#dcfce7; color:#166534;"
          : "background:#dbeafe; color:#1e40af;";

        const dateRangeDisp = startIso === endIso
          ? formatDateReadable(startIso)
          : `${formatDateReadable(startIso)} – ${formatDateReadable(endIso)}`;
        const daysTxt = entry.days ? ` (${entry.days}d)` : "";

        return `<div class="drive-file-card" style="padding:8px 12px;">
          <div class="drive-file-title-wrap">
            <span class="file-icon-tag" style="${tagStyle}">${escapeHtml(statusLabel.toUpperCase())}</span>
            <div>
              <strong>${escapeHtml(entry.employee || entry.name || "")}</strong> &bull; ${escapeHtml(entry.type || "Vacation")}${escapeHtml(daysTxt)}
              <div style="font-size:0.78rem; color:#64748b;">${escapeHtml(dateRangeDisp)}${entry.notes ? " — " + escapeHtml(entry.notes) : ""}</div>
            </div>
          </div>
        </div>`;
      }).join("");
    } else if (entriesWrap) {
      entriesWrap.style.display = "none";
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#c0392b; padding:14px;">Offline or unable to sync Vacation Tracker.</td></tr>`;
  }
}

async function handleHrSubmit(event) {
  event.preventDefault();
  const employee = document.getElementById("hr-employee").value;
  const reqType = document.getElementById("hr-type").value;
  const startDate = document.getElementById("hr-start").value;
  const endDate = document.getElementById("hr-end").value;
  const notes = document.getElementById("hr-notes").value.trim();
  const days = calculateRequestedWorkdays();

  if (days <= 0) {
    alert("Please choose a valid start and end date.");
    return;
  }

  const btn = document.getElementById("hr-submit-btn");
  const statusBox = document.getElementById("hr-status");
  btn.disabled = true;
  btn.textContent = "Submitting Request...";
  statusBox.className = "status-box status-loading";
  statusBox.style.display = "block";
  statusBox.textContent = "Logging request & adding to Master Calendar...";

  try {
    const res = await fetch(SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "submitTimeOffRequest",
        employee,
        type: reqType,
        startDate,
        endDate,
        days,
        notes
      })
    });
    const data = await res.json();
    if (data && data.status === "success") {
      statusBox.className = "status-box status-success";
      statusBox.textContent = `✓ Time Off logged for ${employee} (${days} day${days === 1 ? "" : "s"}) & synced to Calendar!`;
      document.getElementById("hr-notes").value = "";
      loadVacationTrackerData(false);
    } else {
      throw new Error((data && data.message) || "Request failed");
    }
  } catch (err) {
    statusBox.className = "status-box status-error";
    statusBox.textContent = "Error submitting Time Off: " + err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Submit Time Off Request";
  }
}
