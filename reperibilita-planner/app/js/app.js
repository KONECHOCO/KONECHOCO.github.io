/**
 * APP CONTROLLER PRINCIPALE
 * REPERIBILITÀ PLANNER
 * Supervisione Magazzino & Reperibilità Notturna ATS
 */

window.startReperibilitaApp = function () {
  // Depositi dinamici (dati dell'azienda)
  const depKeys = Object.keys(DEPOSITI_CONFIG);
  const escHtml = (t) => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pillsBox = document.querySelector(".deposito-pills");
  if (pillsBox) {
    pillsBox.innerHTML = depKeys.map((k, i) =>
      `<button class="dep-pill${i === 0 ? " active" : ""}" data-dep="${escHtml(k)}">🏢 ${escHtml(DEPOSITI_CONFIG[k].name)} (Baie ${escHtml(DEPOSITI_CONFIG[k].baieRange)})</button>`
    ).join("");
  }
  const depSelect = document.getElementById("intDeposito");
  if (depSelect) {
    depSelect.innerHTML = depKeys.map(k =>
      `<option value="${escHtml(DEPOSITI_CONFIG[k].name)}">${escHtml(DEPOSITI_CONFIG[k].name)} (Baie ${escHtml(DEPOSITI_CONFIG[k].baieRange)})</option>`
    ).join("");
  }
  const firstDep = DEPOSITI_CONFIG[depKeys[0]];
  const titleInit = document.getElementById("currentDepTitle");
  const baieInit = document.getElementById("currentDepBaie");
  if (titleInit && firstDep) titleInit.textContent = firstDep.name;
  if (baieInit && firstDep) baieInit.textContent = `Baie ${firstDep.baieRange}`;

  // Inizializzazione moduli
  let mapRenderer = null;
  let keypadSimulator = null;
  let shiftsManager = null;
  let interventionsLogger = null;
  let operatorsManager = null;

  // Header Elements
  const headerTechName = document.getElementById("headerTechName");
  const headerTechPhone = document.getElementById("headerTechPhone");
  const globalSearchInput = document.getElementById("globalSearchInput");
  const searchSuggestions = document.getElementById("searchSuggestions");

  // Init Shifts Manager
  shiftsManager = new ShiftsManager("shiftsContainer", () => {
    updateHeaderStatus();
  });

  // Init Operators Manager
  operatorsManager = new OperatorsManager("operatorsContainer", () => {
    updateHeaderStatus();
  });

  // Init Keypad Simulator
  keypadSimulator = new KeypadSimulator("simulatorContainer");

  // Init Interventions Logger
  interventionsLogger = new InterventionsLogger("interventionsContainer");

  // Init Map Renderer
  mapRenderer = new MapRenderer("depositoSvg", (selectedSensor) => {
    displaySensorDetails(selectedSensor);
  });
  mapRenderer.render();

  // Populate Deposito 1 sensors list in sidebar
  updateSidebarSensorList(depKeys[0]);

  // Init Guide Section
  renderAtsGuide();

  // Update Header Live Status
  function updateHeaderStatus() {
    if (!shiftsManager) return;
    const cur = shiftsManager.getCurrentShift();
    const tech = shiftsManager.getTech(cur.techId);
    if (headerTechName) headerTechName.textContent = tech.name;
    if (headerTechPhone) {
      headerTechPhone.href = `tel:${(tech.phone || '').replace(/\s+/g, '')}`;
      headerTechPhone.textContent = `📞 ${tech.phone || 'N.D.'}`;
    }
  }
  updateHeaderStatus();

  // ==========================================
  // TAB NAVIGATION
  // ==========================================
  const navTabs = document.querySelectorAll(".nav-tab");
  const tabPanes = document.querySelectorAll(".tab-pane");

  navTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const targetTab = tab.getAttribute("data-tab");
      navTabs.forEach(t => t.classList.remove("active"));
      tabPanes.forEach(p => p.classList.remove("active"));

      tab.classList.add("active");
      window.AdsManager?.onNavigate();
      const targetPane = document.getElementById(`tab-${targetTab}`);
      if (targetPane) {
        targetPane.classList.add("active");
      }

      // Re-render map if switching to map tab
      if (targetTab === "mappa" && mapRenderer) {
        setTimeout(() => mapRenderer.render(), 50);
      }
    });
  });

  // ==========================================
  // MAP CONTROLS & DEPOSITO SWITCHER
  // ==========================================
  const depPills = document.querySelectorAll(".dep-pill");
  depPills.forEach(pill => {
    pill.addEventListener("click", () => {
      depPills.forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      const depId = pill.getAttribute("data-dep");
      
      // Aggiorna titolo
      const conf = DEPOSITI_CONFIG[depId];
      const titleEl = document.getElementById("currentDepTitle");
      const baieEl = document.getElementById("currentDepBaie");
      if (titleEl) titleEl.textContent = conf.name;
      if (baieEl) baieEl.textContent = `Baie ${conf.baieRange}`;

      mapRenderer.setDeposito(depId);
      updateSidebarSensorList(depId);
    });
  });

  // Map Filter Chips
  const filterChips = document.querySelectorAll(".map-filter-tags .filter-chip");
  filterChips.forEach(chip => {
    chip.addEventListener("click", () => {
      filterChips.forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      const filter = chip.getAttribute("data-filter");
      mapRenderer.setFilter(filter);
    });
  });

  // Zoom Buttons
  document.getElementById("btnZoomIn")?.addEventListener("click", () => mapRenderer.zoom(1.2));
  document.getElementById("btnZoomOut")?.addEventListener("click", () => mapRenderer.zoom(0.8));
  document.getElementById("btnResetZoom")?.addEventListener("click", () => mapRenderer.resetView());

  // ==========================================
  // SENSOR SIDEBAR & DETAILS
  // ==========================================
  function displaySensorDetails(sensor) {
    const box = document.getElementById("selectedSensorBox");
    if (!box || !sensor) return;

    box.classList.remove("empty");
    const depConf = DEPOSITI_CONFIG[sensor.depositoId];

    box.innerHTML = `
      <div class="sensor-badge-header">
        <div>
          <span style="font-size: 0.72rem; color: var(--text-dim); text-transform: uppercase;">ID SENSORE</span>
          <div class="sensor-main-num">${sensor.label}</div>
        </div>
        <span class="sensor-type-pill" style="border: 1px solid rgba(255,255,255,0.2);">
          ${sensor.tipoLabel}
        </span>
      </div>

      <div class="sensor-info-row">
        <span class="label">Ubicazione:</span>
        <span class="val">${depConf.name} • ${sensor.area}</span>
      </div>
      <div class="sensor-info-row">
        <span class="label">Zona Centrale ATS:</span>
        <span class="val">Zona ${sensor.zonaATS}</span>
      </div>
      <div class="sensor-info-row">
        <span class="label">Note Tecniche:</span>
        <span class="val" style="color: #fbbf24;">${sensor.note}</span>
      </div>

      <div class="sensor-action-btns">
        <button class="btn-primary-action" id="btnExcludeThisSensor">
          ⚡ Come Escludere questa Zona (Menu 10)
        </button>
        <button class="btn-secondary-action" id="btnLogInterventionThisSensor">
          📝 Registra Intervento su questo Sensore
        </button>
      </div>
    `;

    // Connect button to simulator
    document.getElementById("btnExcludeThisSensor")?.addEventListener("click", () => {
      document.querySelector('[data-tab="simulatore"]')?.click();
      if (keypadSimulator) {
        keypadSimulator.startGuidedProcedure("escludi", sensor.zonaATS);
      }
    });

    // Connect button to intervention log modal
    document.getElementById("btnLogInterventionThisSensor")?.addEventListener("click", () => {
      openInterventionModal({
        deposito: depConf.name,
        sensorLabel: `${sensor.label} (${sensor.tipoLabel})`
      });
    });
  }

  function updateSidebarSensorList(depositoId) {
    const listEl = document.getElementById("sensorQuickList");
    if (!listEl) return;

    const sensors = SENSORS_DB.filter(s => s.depositoId === depositoId);
    listEl.innerHTML = sensors.map(s => `
      <div class="quick-list-item" data-sensor-id="${s.id}">
        <div>
          <strong style="color: #fff;">${s.label}</strong>
          <span style="font-size: 0.72rem; color: var(--text-dim); margin-left: 0.35rem;">
            ${s.tipoLabel}
          </span>
        </div>
        <span style="font-size: 0.72rem; color: var(--accent-orange);">Zona ${s.zonaATS}</span>
      </div>
    `).join("");

    listEl.querySelectorAll(".quick-list-item").forEach(item => {
      item.addEventListener("click", () => {
        const sId = item.getAttribute("data-sensor-id");
        mapRenderer.focusSensor(sId);
      });
    });
  }

  // ==========================================
  // RICERCA RAPIDA SENSORI (GLOBAL SEARCH)
  // ==========================================
  function handleSearch(query) {
    if (!query || query.trim().length === 0) {
      if (searchSuggestions) searchSuggestions.style.display = "none";
      return;
    }

    const q = query.trim().toLowerCase();
    const matches = SENSORS_DB.filter(s => {
      return (
        s.label.toLowerCase().includes(q) ||
        String(s.numero).includes(q) ||
        s.note.toLowerCase().includes(q) ||
        s.tipoLabel.toLowerCase().includes(q) ||
        s.area.toLowerCase().includes(q)
      );
    }).slice(0, 8);

    if (searchSuggestions) {
      if (matches.length > 0) {
        searchSuggestions.style.display = "block";
        searchSuggestions.innerHTML = matches.map(s => {
          const depConf = DEPOSITI_CONFIG[s.depositoId];
          return `
            <div class="quick-list-item" data-sensor-id="${s.id}" style="padding: 0.65rem 0.85rem;">
              <div>
                <strong style="color: var(--accent-orange);">${s.label}</strong>
                <span style="color: var(--text-muted); font-size: 0.8rem; margin-left: 0.5rem;">${depConf.name} • ${s.area}</span>
              </div>
              <span style="font-size: 0.75rem; background: rgba(255,255,255,0.08); padding: 0.2rem 0.5rem; border-radius: 4px;">
                ${s.tipoLabel}
              </span>
            </div>
          `;
        }).join("");

        searchSuggestions.querySelectorAll(".quick-list-item").forEach(item => {
          item.addEventListener("click", () => {
            const sId = item.getAttribute("data-sensor-id");
            searchSuggestions.style.display = "none";
            document.querySelector('[data-tab="mappa"]')?.click();
            mapRenderer.focusSensor(sId);
          });
        });
      } else {
        searchSuggestions.style.display = "block";
        searchSuggestions.innerHTML = `<div style="padding: 1rem; color: var(--text-dim); text-align: center;">Nessun sensore trovato per "${query}"</div>`;
      }
    }
  }

  globalSearchInput?.addEventListener("input", (e) => handleSearch(e.target.value));
  document.getElementById("mapSearchInput")?.addEventListener("input", (e) => handleSearch(e.target.value));

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-input-wrapper") && searchSuggestions) {
      searchSuggestions.style.display = "none";
    }
  });

  window.addEventListener("keydown", (e) => {
    if ((e.key === "/" && document.activeElement.tagName !== "INPUT") || (e.ctrlKey && e.key === "k")) {
      e.preventDefault();
      globalSearchInput?.focus();
    }
  });

  // ==========================================
  // GUIDA ATS ATS DIGITALE ACCORDION
  // ==========================================
  function renderAtsGuide() {
    const container = document.getElementById("atsGuideContainer");
    if (!container) return;

    container.innerHTML = `
      <div class="guide-layout-grid">
        <div class="guide-accordion">
          ${ATS_MANUAL_SECTIONS.map((sec) => `
            <div class="guide-card urgency-${sec.urgency}" id="guide-card-${sec.id}">
              <div class="guide-card-header" onclick="this.parentElement.classList.toggle('open')">
                <div>
                  <h3 style="display: flex; align-items: center; gap: 0.5rem;">
                    ${sec.title}
                  </h3>
                  <p>${sec.shortDesc}</p>
                </div>
                <div style="display: flex; align-items: center; gap: 0.75rem;">
                  <button class="btn-secondary-action btn-sim-guide" data-procedure="${sec.id.split('-')[0]}" style="font-size: 0.75rem; padding: 0.35rem 0.7rem;">
                    📟 Prova nel Simulatore
                  </button>
                  <span style="font-size: 1.1rem; color: var(--text-dim);">▼</span>
                </div>
              </div>

              <div class="guide-steps-body">
                ${sec.steps.map(st => `
                  <div class="guide-step-item">
                    <div class="step-number-circle">${st.step}</div>
                    <div class="step-details">
                      <h4>${st.title}</h4>
                      <p class="action-text">${st.action}</p>
                      <p class="tip-text">💡 ${st.tip}</p>
                    </div>
                    <div class="lcd-screen-preview">${st.lcdScreen}</div>
                  </div>
                `).join("")}

                ${sec.handwrittenNotes ? `
                  <div class="field-notes-box">
                    <span>📌</span>
                    <div>
                      <strong>Note operative dal campo / manuale:</strong><br>
                      ${sec.handwrittenNotes}
                    </div>
                  </div>
                ` : ''}
              </div>
            </div>
          `).join("")}
        </div>

        <!-- Colonna Laterale: Tastiera & Cheat Sheet -->
        <div style="display: flex; flex-direction: column; gap: 1rem;">
          <div class="sidebar-card">
            <h4>💡 Scorciatoie Rapide Tastiera ATS</h4>
            <div style="display: flex; flex-direction: column; gap: 0.65rem; font-size: 0.82rem;">
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 0.4rem;">
                <kbd class="shortcut-kbd">MENU* + PIN + 10</kbd>
                <span style="color: var(--accent-rose); font-weight: 700;">Escludi Zona</span>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 0.4rem;">
                <kbd class="shortcut-kbd">MENU* + PIN + 11</kbd>
                <span style="color: #34d399; font-weight: 700;">Riabilita Zona</span>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 0.4rem;">
                <kbd class="shortcut-kbd">OFF + PIN + 0</kbd>
                <span style="color: #fbbf24; font-weight: 700;">Disarma Tutte</span>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.06); padding-bottom: 0.4rem;">
                <kbd class="shortcut-kbd">ON + PIN + 0</kbd>
                <span style="color: #60a5fa; font-weight: 700;">Inserisci Tutte</span>
              </div>
              <div style="display: flex; justify-content: space-between;">
                <kbd class="shortcut-kbd">ENTER x 2</kbd>
                <span style="color: #cbd5e1; font-weight: 700;">Storico Allarmi</span>
              </div>
            </div>
          </div>

          
        </div>
      </div>
    `;

    container.querySelectorAll(".btn-sim-guide").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const proc = btn.getAttribute("data-procedure");
        document.querySelector('[data-tab="simulatore"]')?.click();
        if (keypadSimulator) {
          keypadSimulator.startGuidedProcedure(proc);
        }
      });
    });
  }

  // ==========================================
  // MODALE CONFRONTO CON PLANIMETRIA ORIGINALE
  // ==========================================
  const originalModal = document.getElementById("originalPlanModal");
  const originalImg = document.getElementById("originalPlanImage");
  const originalTitle = document.getElementById("originalPlanTitle");

  document.getElementById("btnViewOriginalPhoto")?.addEventListener("click", () => {
    const curDep = mapRenderer.currentDeposito;
    const conf = DEPOSITI_CONFIG[curDep];
    if (originalTitle) originalTitle.textContent = `Planimetria Cartacea Originale - ${conf.name}`;
    if (originalImg) originalImg.src = conf.originalPlan;
    if (originalModal) originalModal.classList.add("open");
  });

  document.getElementById("btnCloseOriginalModal")?.addEventListener("click", () => {
    if (originalModal) originalModal.classList.remove("open");
  });

  // ==========================================
  // MODALE MODIFICA OPERATORE / UTENTE
  // ==========================================
  const opModal = document.getElementById("operatorEditModal");
  const opForm = document.getElementById("operatorEditForm");

  document.getElementById("btnCloseOperatorModal")?.addEventListener("click", () => {
    if (opModal) opModal.classList.remove("open");
  });

  opForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const opId = document.getElementById("editOpId")?.value;
    const name = document.getElementById("editOpName")?.value.trim();
    const role = document.getElementById("editOpRole")?.value.trim();
    const phone = document.getElementById("editOpPhone")?.value.trim();
    const email = document.getElementById("editOpEmail")?.value.trim();
    const color = document.getElementById("editOpColor")?.value;
    const notes = document.getElementById("editOpNotes")?.value.trim();

    if (!name || !phone) {
      alert((window.t||(s=>s))("Nome e numero di telefono sono obbligatori."));
      return;
    }

    if (opId) {
      // Modifica esistente
      operatorsManager.updateOperator(opId, { name, role, phone, email, color, notes });
    } else {
      // Nuovo operatore
      operatorsManager.addOperator({ name, role, phone, email, color, notes });
    }

    opModal.classList.remove("open");
    updateHeaderStatus();
  });

  // ==========================================
  // MODALE REGISTRA INTERVENTO
  // ==========================================
  const interventionModal = document.getElementById("interventionModal");
  const intForm = document.getElementById("interventionForm");

  window.openInterventionModal = function(prefill = {}) {
    if (!interventionModal) return;
    interventionModal.classList.add("open");

    const curShift = shiftsManager.getCurrentShift();
    const curTech = shiftsManager.getTech(curShift.techId);

    const techInput = document.getElementById("intTechName");
    const depSelect = document.getElementById("intDeposito");
    const sensorInput = document.getElementById("intSensorLabel");

    if (techInput) techInput.value = prefill.techName || curTech.name;
    if (depSelect && prefill.deposito) depSelect.value = prefill.deposito;
    if (sensorInput) sensorInput.value = prefill.sensorLabel || "";
  };

  document.getElementById("btnCloseInterventionModal")?.addEventListener("click", () => {
    if (interventionModal) interventionModal.classList.remove("open");
  });

  intForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const newEntry = {
      techName: document.getElementById("intTechName")?.value || (getStoredOperators()[0] || {}).name || "Operatore",
      deposito: document.getElementById("intDeposito")?.value || "Deposito 1",
      sensorLabel: document.getElementById("intSensorLabel")?.value || "Non specificato",
      cause: document.getElementById("intCause")?.value || "Falso allarme",
      action: document.getElementById("intAction")?.value || "Tacitato e riarmato",
      notes: document.getElementById("intNotes")?.value || ""
    };

    if (interventionsLogger) {
      interventionsLogger.addLog(newEntry);
    }

    interventionModal.classList.remove("open");
    intForm.reset();
    document.querySelector('[data-tab="registro"]')?.click();
  });
};
