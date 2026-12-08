/* ========================================================================= */
/* CRITICAL PATH SCHEDULE: CHECKLIST, FLOWCHART & CLOUD SYNC LOGIC           */
/* ========================================================================= */
let currentSchedProject = "";
let currentSchedState = {}; // { "MS-01": { status:"done", date:"2026-11-30", notes:"", override:false, overrideReason:"" } }
let schedStageOpen = { 1: true, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false };
let schedRowExpanded = {};
let schedFilterMode = "all";
let schedViewMode = "list";
let pendingOverrideMsId = null;
let selectedFlowchartMsId = null;
let fcZoomLevel = 1.0;
let schedSaveTimer = null;

function setSchedSyncBadge(state, text) {
  const el = document.getElementById("sched-sync-badge");
  if (!el) return;
  el.className = "sched-sync-badge " + (state || "");
  el.textContent = text;
}

function getSchedStorageKey(projName) {
  return "BH_SCHED_V1_" + String(projName || "DEFAULT").trim().toUpperCase();
}

function onSchedProjectChanged() {
  const sel = document.getElementById("sched-project-select");
  if (!sel) return;
  currentSchedProject = sel.value || "";
  selectedFlowchartMsId = null;
  closeFlowchartSelection();
  loadProjectSchedule(false);
}

async function loadProjectSchedule(forceCloud) {
  const sel = document.getElementById("sched-project-select");
  if (sel && sel.value) currentSchedProject = sel.value;
  if (!currentSchedProject) return;

  // Load instant local cache first
  try {
    const cached = localStorage.getItem(getSchedStorageKey(currentSchedProject));
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && typeof parsed === "object") {
        currentSchedState = parsed;
      }
    } else {
      currentSchedState = {};
    }
  } catch (e) {
    currentSchedState = {};
  }

  autoOpenActiveStage();
  renderSchedChecklist();
  if (schedViewMode === "chart") renderFlowchartSvg();

  setSchedSyncBadge("saving", "Syncing...");
  try {
    const url = `${SCRIPT_URL}?action=getProjectSchedule&projectName=${encodeURIComponent(currentSchedProject)}&t=${Date.now()}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data && data.status === "success" && data.milestones && typeof data.milestones === "object") {
      currentSchedState = data.milestones;
      localStorage.setItem(getSchedStorageKey(currentSchedProject), JSON.stringify(currentSchedState));
      autoOpenActiveStage();
      renderSchedChecklist();
      if (schedViewMode === "chart") renderFlowchartSvg();
      setSchedSyncBadge("saved", "Cloud Synced");
    } else {
      setSchedSyncBadge("saved", "Ready (Local)");
    }
  } catch (err) {
    setSchedSyncBadge("offline", "Offline Cache");
  }
}

function autoOpenActiveStage() {
  // Open first stage that isn't 100% complete
  let foundIncomplete = false;
  SCHEDULE_STAGES.forEach(st => {
    const stItems = SCHEDULE_MILESTONES.filter(m => m.stage === st.id);
    const doneCount = stItems.filter(m => currentSchedState[m.id] && currentSchedState[m.id].status === "done").length;
    if (!foundIncomplete && doneCount < stItems.length) {
      schedStageOpen[st.id] = true;
      foundIncomplete = true;
    }
  });
}

function scheduleCloudSave() {
  if (!currentSchedProject) return;
  try {
    localStorage.setItem(getSchedStorageKey(currentSchedProject), JSON.stringify(currentSchedState));
  } catch (e) {}

  setSchedSyncBadge("saving", "Saving...");
  if (schedSaveTimer) clearTimeout(schedSaveTimer);
  schedSaveTimer = setTimeout(async () => {
    const payload = {
      action: "saveProjectSchedule",
      projectName: currentSchedProject,
      milestones: currentSchedState,
      updatedAt: new Date().toISOString()
    };
    if (!navigator.onLine) {
      enqueueOfflineItem("Schedule Update (" + currentSchedProject + ")", payload);
      setSchedSyncBadge("offline", "Queued Offline");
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
        setSchedSyncBadge("saved", "Saved to Sheet");
      } else {
        setSchedSyncBadge("offline", "Saved Locally");
      }
    } catch (err) {
      enqueueOfflineItem("Schedule Update (" + currentSchedProject + ")", payload);
      setSchedSyncBadge("offline", "Queued Offline");
    }
  }, 550);
}

function getMissingPrereqs(msId) {
  const m = MS_MAP[msId];
  if (!m || !m.deps || !m.deps.length) return [];
  return m.deps
    .map(depId => MS_MAP[depId])
    .filter(dep => dep && (!currentSchedState[dep.id] || currentSchedState[dep.id].status !== "done"));
}

function getMilestoneComputedStatus(msId) {
  const rec = currentSchedState[msId];
  if (rec && rec.status === "done") {
    return rec.override ? "overridden" : "done";
  }
  const missing = getMissingPrereqs(msId);
  return missing.length === 0 ? "ready" : "locked";
}

function handleMilestoneCheckClick(msId) {
  const rec = currentSchedState[msId];
  if (rec && rec.status === "done") {
    // Unchecking back to pending
    delete currentSchedState[msId];
    renderSchedChecklist();
    if (schedViewMode === "chart") renderFlowchartSvg();
    scheduleCloudSave();
    return;
  }

  const missing = getMissingPrereqs(msId);
  if (missing.length === 0) {
    currentSchedState[msId] = {
      status: "done",
      date: getLocalIsoDate(),
      notes: (rec && rec.notes) || "",
      override: false,
      overrideReason: ""
    };
    renderSchedChecklist();
    if (schedViewMode === "chart") renderFlowchartSvg();
    scheduleCloudSave();
  } else {
    openSchedOverrideModal(msId, missing);
  }
}

function openSchedOverrideModal(msId, missingList) {
  const m = MS_MAP[msId];
  if (!m) return;
  pendingOverrideMsId = msId;
  document.getElementById("sched-override-target").textContent = `MS-${String(m.num).padStart(2, "0")}: ${m.title}`;
  document.getElementById("sched-override-missing-list").innerHTML = missingList
    .map(dep => `<div>&bull; <strong>MS-${String(dep.num).padStart(2, "0")}:</strong> ${escapeHtml(dep.title)}</div>`)
    .join("");
  document.getElementById("sched-override-reason").value = "";
  document.getElementById("sched-override-modal").style.display = "flex";
}

function closeSchedOverrideModal() {
  pendingOverrideMsId = null;
  document.getElementById("sched-override-modal").style.display = "none";
}

function confirmSchedOverride() {
  if (!pendingOverrideMsId) return;
  const reason = document.getElementById("sched-override-reason").value.trim();
  if (!reason) {
    alert("Please enter a brief override reason or field note before bypassing prerequisite tasks.");
    return;
  }
  const prev = currentSchedState[pendingOverrideMsId] || {};
  currentSchedState[pendingOverrideMsId] = {
    status: "done",
    date: prev.date || getLocalIsoDate(),
    notes: prev.notes || "",
    override: true,
    overrideReason: reason
  };
  const completedId = pendingOverrideMsId;
  closeSchedOverrideModal();
  renderSchedChecklist();
  if (schedViewMode === "chart") {
    renderFlowchartSvg();
    if (selectedFlowchartMsId === completedId) updateFlowchartFloatingBar();
  }
  scheduleCloudSave();
}

function updateMilestoneMeta(msId, field, value) {
  if (!currentSchedState[msId]) {
    currentSchedState[msId] = { status: "pending", date: "", notes: "", override: false, overrideReason: "" };
  }
  currentSchedState[msId][field] = value;
  scheduleCloudSave();
}

function toggleSchedDrawer() {
  const body = document.getElementById("sched-drawer-body");
  const chev = document.getElementById("sched-drawer-chevron");
  const isOpen = body.classList.toggle("open");
  if (chev) chev.innerHTML = isOpen ? "Filters &#9650;" : "Filters &#9660;";
}

function setSchedFilter(mode) {
  schedFilterMode = mode;
  document.querySelectorAll(".btn-sched-chip").forEach(b => b.classList.remove("active"));
  const activeBtn = document.getElementById("chip-sched-" + mode);
  if (activeBtn) activeBtn.classList.add("active");
  renderSchedChecklist();
}

function clearSchedFilters() {
  const inp = document.getElementById("sched-search-input");
  if (inp) inp.value = "";
  setSchedFilter("all");
}

function expandAllSchedStages(openState) {
  SCHEDULE_STAGES.forEach(st => { schedStageOpen[st.id] = openState; });
  renderSchedChecklist();
}

function toggleSchedStage(stageId) {
  schedStageOpen[stageId] = !schedStageOpen[stageId];
  renderSchedChecklist();
}

function toggleMsDetails(msId) {
  schedRowExpanded[msId] = !schedRowExpanded[msId];
  renderSchedChecklist();
}

function jumpToMilestone(msId) {
  const m = MS_MAP[msId];
  if (!m) return;
  if (schedViewMode === "chart") {
    selectFlowchartNode(msId);
    const el = document.getElementById("fc-node-" + msId);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    return;
  }
  schedStageOpen[m.stage] = true;
  schedRowExpanded[msId] = true;
  renderSchedChecklist();
  setTimeout(() => {
    const row = document.getElementById("ms-row-" + msId);
    if (row) {
      row.scrollIntoView({ behavior: "smooth", block: "center" });
      row.style.outline = "2px solid #2980b9";
      setTimeout(() => { row.style.outline = "none"; }, 1600);
    }
  }, 60);
}

function dispatchWorkOrderFromMilestone(msId) {
  const m = MS_MAP[msId];
  if (!m) return;

  // Switch to Work Order tab
  const woTabBtn = document.querySelector(".tab-btn");
  switchTab("wo", woTabBtn);

  // Match project in Work Order dropdown
  if (currentSchedProject) {
    const projSel = document.getElementById("wo-project");
    if (projSel) {
      const searchInp = document.getElementById("wo-project-search");
      if (searchInp) searchInp.value = "";
      renderJobDropdown();
      for (let i = 0; i < projSel.options.length; i++) {
        if (projSel.options[i].value === currentSchedProject) {
          projSel.selectedIndex = i;
          onJobSelected();
          break;
        }
      }
    }
  }

  // Auto-populate target date from milestone if scheduled
  const rec = currentSchedState[msId];
  if (rec && rec.date) {
    const woDateEl = document.getElementById("wo-date");
    if (woDateEl) woDateEl.value = rec.date;
  }

  // Populate Line Item 1 cleanly (e.g. milestone title + optional field note) without MS-XX prefix labels
  const firstInput = document.querySelector(".wo-item-input");
  if (firstInput) {
    const noteSuffix = (rec && rec.notes && rec.notes.trim()) ? ` - ${rec.notes.trim()}` : "";
    firstInput.value = `${m.title}${noteSuffix}`;
  }
}

function renderSchedChecklist() {
  const container = document.getElementById("sched-stages-container");
  if (!container) return;

  // Update overall progress bar
  const totalCount = SCHEDULE_MILESTONES.length;
  const doneCount = SCHEDULE_MILESTONES.filter(m => currentSchedState[m.id] && currentSchedState[m.id].status === "done").length;
  const pct = Math.round((doneCount / totalCount) * 100);
  const progTxt = document.getElementById("sched-prog-text");
  const barFill = document.getElementById("sched-bar-fill");
  if (progTxt) progTxt.textContent = `${doneCount} / ${totalCount} Done (${pct}%)`;
  if (barFill) barFill.style.width = pct + "%";

  const query = ((document.getElementById("sched-search-input") || {}).value || "").toLowerCase().trim();

  let html = "";
  SCHEDULE_STAGES.forEach(stage => {
    const stageMilestones = SCHEDULE_MILESTONES.filter(m => m.stage === stage.id);
    const stageDone = stageMilestones.filter(m => currentSchedState[m.id] && currentSchedState[m.id].status === "done").length;

    const visibleItems = stageMilestones.filter(m => {
      const comp = getMilestoneComputedStatus(m.id);
      if (schedFilterMode === "ready" && comp !== "ready") return false;
      if (schedFilterMode === "remaining" && (comp === "done" || comp === "overridden")) return false;
      if (schedFilterMode === "completed" && comp !== "done" && comp !== "overridden") return false;
      if (schedFilterMode === "inspections" && !m.insp) return false;
      if (schedFilterMode === "overrides" && comp !== "overridden") return false;

      if (query) {
        const hay = `${m.id} ${m.num} ${m.title} ${m.trade}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (visibleItems.length === 0 && (query || schedFilterMode !== "all")) return;

    const isOpen = Boolean(schedStageOpen[stage.id] || query || schedFilterMode !== "all");
    html += `<div class="sched-stage-card">
      <div class="sched-stage-hdr" onclick="toggleSchedStage(${stage.id})">
        <span class="sched-stage-title">${isOpen ? "&#9660;" : "&#9654;"} ${escapeHtml(stage.name)}</span>
        <span class="sched-stage-count">${stageDone} / ${stageMilestones.length}</span>
      </div>
      <div class="sched-stage-body ${isOpen ? "open" : ""}">`;

    visibleItems.forEach(m => {
      const comp = getMilestoneComputedStatus(m.id);
      const rec = currentSchedState[m.id] || {};
      const isDone = (comp === "done" || comp === "overridden");
      const isExpanded = Boolean(schedRowExpanded[m.id]);

      let btnChar = "&#9675;";
      let pillHtml = `<span class="ms-pill ready">Ready</span>`;
      if (comp === "done") {
        btnChar = "&#10003;";
        pillHtml = `<span class="ms-pill done">Done${rec.date ? " &bull; " + escapeHtml(rec.date) : ""}</span>`;
      } else if (comp === "overridden") {
        btnChar = "&#9888;";
        pillHtml = `<span class="ms-pill override">Override Done</span>`;
      } else if (comp === "locked") {
        btnChar = "&#128274;";
        pillHtml = `<span class="ms-pill locked">Waiting</span>`;
      }

      const inspBadge = m.insp ? `<span class="ms-pill insp">Inspection</span>` : "";

      let depChipsHtml = "";
      if (m.deps && m.deps.length > 0) {
        depChipsHtml = `<div style="font-size:0.74rem; font-weight:700; color:#475569;">Prerequisites (Tap to jump):</div><div class="ms-dep-chips">` +
          m.deps.map(dId => {
            const dm = MS_MAP[dId];
            if (!dm) return "";
            const dDone = currentSchedState[dId] && currentSchedState[dId].status === "done";
            return `<button type="button" class="ms-dep-chip ${dDone ? "done" : ""}" onclick="jumpToMilestone('${dId}')">${dDone ? "&#10003;" : "&#9675;"} #${dm.num} ${escapeHtml(dm.title)}</button>`;
          }).join("") + `</div>`;
      } else {
        depChipsHtml = `<div style="font-size:0.74rem; color:#64748b; margin-bottom:6px;">Start milestone (No prerequisites).</div>`;
      }

      const overrideBanner = rec.override
        ? `<div style="background:#fef3c7; border:1px solid #f59e0b; border-radius:5px; padding:6px 8px; color:#92400e; font-size:0.75rem; margin-bottom:8px;"><strong>Override Note:</strong> ${escapeHtml(rec.overrideReason || "Bypassed prerequisites")}</div>`
        : "";

      html += `<div id="ms-row-${m.id}" class="ms-row ${isDone ? (rec.override ? "overridden" : "done") : ""}">
        <div class="ms-main">
          <button type="button" class="ms-check-btn ${comp}" onclick="handleMilestoneCheckClick('${m.id}')" title="Toggle Milestone">${btnChar}</button>
          <div class="ms-info" onclick="toggleMsDetails('${m.id}')">
            <div class="ms-title-line">
              <span class="ms-num">#${String(m.num).padStart(2, "0")}</span>
              <span class="ms-name">${escapeHtml(m.title)}</span>
              ${pillHtml}
              ${inspBadge}
            </div>
            <div class="ms-sub">Trade: ${escapeHtml(m.trade)} ${rec.notes ? " &bull; Note: " + escapeHtml(rec.notes) : ""}</div>
          </div>
        </div>
        <div class="ms-details ${isExpanded ? "open" : ""}">
          ${overrideBanner}
          ${depChipsHtml}
          <div class="ms-meta-grid">
            <div>
              <label style="font-size:0.72rem; font-weight:700; color:#475569; display:block; margin-bottom:3px;">Date Completed / Target</label>
              <input type="date" class="form-control" style="padding:6px 8px; font-size:0.82rem;" value="${escapeHtml(rec.date || "")}" onchange="updateMilestoneMeta('${m.id}', 'date', this.value)">
            </div>
            <div>
              <label style="font-size:0.72rem; font-weight:700; color:#475569; display:block; margin-bottom:3px;">Field Notes / Inspector Name</label>
              <input type="text" class="form-control" style="padding:6px 8px; font-size:0.82rem;" placeholder="Add note..." value="${escapeHtml(rec.notes || "")}" onchange="updateMilestoneMeta('${m.id}', 'notes', this.value)">
            </div>
          </div>
          <div class="ms-actions-row">
            <button type="button" class="btn-secondary" style="background-color:#2980b9;" onclick="dispatchWorkOrderFromMilestone('${m.id}')">&#128228; Dispatch Work Order for Task</button>
          </div>
        </div>
      </div>`;
    });

    html += `</div></div>`;
  });

  container.innerHTML = html || `<p style="text-align:center; color:#64748b; padding:18px; font-size:0.86rem;">No milestones match your current filter.</p>`;
}

function setSchedView(mode) {
  schedViewMode = mode;
  document.getElementById("btn-sched-view-list").classList.toggle("active", mode === "list");
  document.getElementById("btn-sched-view-chart").classList.toggle("active", mode === "chart");
  document.getElementById("sched-checklist-panel").style.display = mode === "list" ? "block" : "none";
  document.getElementById("sched-flowchart-panel").style.display = mode === "chart" ? "block" : "none";

  const mainContainer = document.getElementById("main-app-container");
  if (mainContainer) {
    mainContainer.classList.toggle("wide-sched", mode === "chart");
  }

  if (mode === "chart") {
    renderFlowchartStageJumps();
    renderFlowchartSvg();
  }
}

function renderFlowchartStageJumps() {
  const holder = document.getElementById("fc-stage-jumps");
  if (!holder) return;
  holder.innerHTML = SCHEDULE_STAGES.map(st =>
    `<button type="button" class="btn-fc-jump" onclick="jumpFlowchartToStage(${st.id})">Stg ${st.id}</button>`
  ).join("");
}

function jumpFlowchartToStage(stageId) {
  const firstMs = SCHEDULE_MILESTONES.find(m => m.stage === stageId);
  if (!firstMs) return;
  const el = document.getElementById("fc-node-" + firstMs.id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "center", inline: "start" });
}

function zoomFlowchart(delta) {
  fcZoomLevel = Math.min(1.6, Math.max(0.55, +(fcZoomLevel + delta).toFixed(2)));
  const lbl = document.getElementById("fc-zoom-label");
  if (lbl) lbl.textContent = Math.round(fcZoomLevel * 100) + "%";
  renderFlowchartSvg();
}

function resetFlowchartZoom() {
  fcZoomLevel = 0.85;
  const lbl = document.getElementById("fc-zoom-label");
  if (lbl) lbl.textContent = "85%";
  renderFlowchartSvg();
}

function selectFlowchartNode(msId) {
  selectedFlowchartMsId = msId;
  renderFlowchartSvg();
  updateFlowchartFloatingBar();
}

function closeFlowchartSelection() {
  selectedFlowchartMsId = null;
  const bar = document.getElementById("fc-floating-bar");
  if (bar) bar.style.display = "none";
  renderFlowchartSvg();
}

function updateFlowchartFloatingBar() {
  const bar = document.getElementById("fc-floating-bar");
  if (!bar || !selectedFlowchartMsId) return;
  const m = MS_MAP[selectedFlowchartMsId];
  if (!m) return;
  const comp = getMilestoneComputedStatus(m.id);
  const isDone = (comp === "done" || comp === "overridden");
  document.getElementById("fc-floating-title").textContent = `#${m.num} ${m.title}`;
  const toggleBtn = document.getElementById("btn-fc-toggle");
  if (toggleBtn) {
    toggleBtn.textContent = isDone ? "Uncheck" : "Mark Done";
    toggleBtn.style.backgroundColor = isDone ? "#d97706" : "#27ae60";
  }
  bar.style.display = "flex";
}

function toggleSelectedFlowchartNode() {
  if (!selectedFlowchartMsId) return;
  handleMilestoneCheckClick(selectedFlowchartMsId);
  updateFlowchartFloatingBar();
}

function dispatchSelectedFlowchartNode() {
  if (!selectedFlowchartMsId) return;
  dispatchWorkOrderFromMilestone(selectedFlowchartMsId);
}

function renderFlowchartSvg() {
  const holder = document.getElementById("fc-svg-holder");
  if (!holder) return;

  const colW = 215;
  const rowH = 104;
  const nodeW = 178;
  const nodeH = 68;
  const padX = 24;
  const padY = 44;

  const maxCol = Math.max(...SCHEDULE_MILESTONES.map(m => m.col));
  const maxRow = Math.max(...SCHEDULE_MILESTONES.map(m => m.row));
  const baseW = (maxCol + 1) * colW + padX * 2;
  const baseH = (maxRow + 1) * rowH + padY + 40;

  const scaledW = Math.round(baseW * fcZoomLevel);
  const scaledH = Math.round(baseH * fcZoomLevel);

  // Stage column header bands
  const stageBands = {};
  SCHEDULE_MILESTONES.forEach(m => {
    if (!stageBands[m.stage]) stageBands[m.stage] = { minCol: m.col, maxCol: m.col };
    stageBands[m.stage].minCol = Math.min(stageBands[m.stage].minCol, m.col);
    stageBands[m.stage].maxCol = Math.max(stageBands[m.stage].maxCol, m.col);
  });

  let bandsSvg = "";
  SCHEDULE_STAGES.forEach((st, idx) => {
    const b = stageBands[st.id];
    if (!b) return;
    const x = padX + b.minCol * colW - 8;
    const w = (b.maxCol - b.minCol + 1) * colW;
    const fill = idx % 2 === 0 ? "#f8fafc" : "#f1f5f9";
    bandsSvg += `<rect x="${x}" y="6" width="${w}" height="${baseH - 12}" rx="8" fill="${fill}" stroke="#e2e8f0" stroke-width="1"/>`;
    bandsSvg += `<text x="${x + 10}" y="24" font-size="11" font-weight="700" fill="#1a2b4c">${escapeHtml(st.name)}</text>`;
  });

  // Dependency connector lines
  let edgesSvg = "";
  SCHEDULE_MILESTONES.forEach(m => {
    const x2 = padX + m.col * colW;
    const y2 = padY + m.row * rowH + nodeH / 2;
    (m.deps || []).forEach(depId => {
      const dep = MS_MAP[depId];
      if (!dep) return;
      const x1 = padX + dep.col * colW + nodeW;
      const y1 = padY + dep.row * rowH + nodeH / 2;
      const midX = Math.round((x1 + x2) / 2);
      const depDone = currentSchedState[dep.id] && currentSchedState[dep.id].status === "done";
      const stroke = depDone ? "#27ae60" : "#94a3b8";
      const strokeW = depDone ? "2.2" : "1.5";
      edgesSvg += `<path d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" marker-end="url(#fc-arrow)"/>`;
    });
  });

  // Milestone nodes
  let nodesSvg = "";
  SCHEDULE_MILESTONES.forEach(m => {
    const x = padX + m.col * colW;
    const y = padY + m.row * rowH;
    const comp = getMilestoneComputedStatus(m.id);
    const isSel = selectedFlowchartMsId === m.id;

    let fill = "#ffffff";
    let stroke = "#94a3b8";
    let badgeTxt = "WAITING";
    let badgeBg = "#e2e8f0";
    let badgeClr = "#475569";

    if (comp === "done") {
      fill = "#f0fdf4";
      stroke = "#27ae60";
      badgeTxt = "DONE";
      badgeBg = "#dcfce7";
      badgeClr = "#166534";
    } else if (comp === "overridden") {
      fill = "#fffbeb";
      stroke = "#d97706";
      badgeTxt = "OVERRIDE";
      badgeBg = "#fef3c7";
      badgeClr = "#92400e";
    } else if (comp === "ready") {
      fill = "#eff6ff";
      stroke = "#2980b9";
      badgeTxt = "READY";
      badgeBg = "#dbeafe";
      badgeClr = "#1e40af";
    }

    if (isSel) {
      stroke = "#1a2b4c";
    }

    const line1 = m.title.length > 24 ? m.title.slice(0, 23) + "…" : m.title;
    const line2 = m.trade.length > 25 ? m.trade.slice(0, 24) + "…" : m.trade;

    nodesSvg += `<g id="fc-node-${m.id}" style="cursor:pointer;" onclick="selectFlowchartNode('${m.id}')">
      <rect x="${x}" y="${y}" width="${nodeW}" height="${nodeH}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="${isSel ? 3 : 1.8}"/>
      <text x="${x + 8}" y="${y + 16}" font-size="10" font-weight="700" fill="#64748b">#${String(m.num).padStart(2, "0")}${m.insp ? " • INSP" : ""}</text>
      <rect x="${x + nodeW - 60}" y="${y + 5}" width="52" height="14" rx="3" fill="${badgeBg}"/>
      <text x="${x + nodeW - 34}" y="${y + 15}" font-size="8.5" font-weight="700" fill="${badgeClr}" text-anchor="middle">${badgeTxt}</text>
      <text x="${x + 8}" y="${y + 34}" font-size="11" font-weight="700" fill="#1e293b">${escapeHtml(line1)}</text>
      <text x="${x + 8}" y="${y + 51}" font-size="9.5" fill="#64748b">${escapeHtml(line2)}</text>
    </g>`;
  });

  holder.innerHTML = `<svg width="${scaledW}" height="${scaledH}" viewBox="0 0 ${baseW} ${baseH}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="fc-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8"/>
      </marker>
    </defs>
    ${bandsSvg}
    ${edgesSvg}
    ${nodesSvg}
  </svg>`;
}