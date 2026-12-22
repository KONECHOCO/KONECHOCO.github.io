/**
 * GESTORE DEI TURNI DI REPERIBILITÀ E PERSONALE
 * REPERIBILITÀ PLANNER
 */

class ShiftsManager {
  constructor(containerId, onShiftsChangeCallback) {
    this.container = document.getElementById(containerId);
    this.onShiftsChange = onShiftsChangeCallback;
    this.storageKey = "mm_shifts_v1";
    this.currentUserKey = "mm_current_user";

    this.currentUser = localStorage.getItem(this.currentUserKey) || (getStoredOperators()[0] || {}).id;
    this.filterTech = "all";
    this.showArchive = false; // settimane gia' concluse: nascoste di default, consultabili nell'Archivio
    this.shifts = this.loadShifts();

    // Turni modificati da un altro dispositivo (o fusi dopo un salvataggio): ricarica e ridisegna
    window.addEventListener("tenantDataChanged", (e) => {
      if (!e.detail || e.detail.key !== this.storageKey) return;
      this.shifts = this.loadShifts();
      this.render();
      if (this.onShiftsChange) this.onShiftsChange(this.shifts);
    });

    // Ascolta aggiornamenti anagrafica operatori
    window.addEventListener("operatorsUpdated", () => {
      this.render();
      if (this.onShiftsChange) this.onShiftsChange(this.shifts);
    });

    this.render();
  }

  loadShifts() {
    const saved = TenantStore.getItem(this.storageKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return parsed.sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
      } catch (e) {
        console.error("Errore lettura turni salvati", e);
      }
    }
    return [...INITIAL_SHIFTS].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
  }

  // Data di oggi in ora locale (toISOString usa UTC: dopo mezzanotte in Italia darebbe ancora ieri)
  todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  isPast(shift) {
    return shift.endDate < this.todayStr();
  }

  saveShifts() {
    TenantStore.setItem(this.storageKey, JSON.stringify(this.shifts));
    if (this.onShiftsChange) {
      this.onShiftsChange(this.shifts);
    }
  }

  setCurrentUser(techId) {
    this.currentUser = techId;
    localStorage.setItem(this.currentUserKey, techId);
    this.render();
    if (this.onShiftsChange) {
      this.onShiftsChange(this.shifts);
    }
  }

  getCurrentShift() {
    const todayStr = this.todayStr();

    // Cerca se oggi ricade in un turno
    const active = this.shifts.find(s => todayStr >= s.startDate && todayStr <= s.endDate);
    if (active) return active;

    // Se siamo oltre o prima, prendi il turno più prossimo
    if (this.shifts.length) {
      const next = this.shifts.find(s => s.startDate > todayStr);
      return next || this.shifts[this.shifts.length - 1];
    }
    // Nessun turno pianificato
    const first = getStoredOperators()[0];
    return { id: "none", startDate: todayStr, endDate: todayStr, techId: first ? first.id : "none", location: "", note: "Nessun turno pianificato" };
  }

  // Prolunga il calendario di n settimane dopo l'ultima esistente, ruotando gli operatori
  addWeeks(n) {
    const ops = getStoredOperators();
    if (!ops.length || !(n > 0)) return 0;
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    this.shifts.sort((a, b) => a.startDate.localeCompare(b.startDate));
    const last = this.shifts[this.shifts.length - 1];
    let start;
    let opIdx;
    if (last) {
      const [y, m, d] = last.endDate.split("-").map(Number);
      start = new Date(y, m - 1, d + 1);
      const i = ops.findIndex(o => o.id === last.techId);
      opIdx = i >= 0 ? i + 1 : this.shifts.length;
    } else {
      start = new Date();
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      opIdx = 0;
    }
    const location = (last && last.location) || "";
    for (let w = 0; w < n; w++) {
      const s = new Date(start); s.setDate(s.getDate() + w * 7);
      const e = new Date(s); e.setDate(e.getDate() + 6);
      this.shifts.push({
        id: `S${iso(s)}`, startDate: iso(s), endDate: iso(e),
        techId: ops[(opIdx + w) % ops.length].id, location, note: "Turno ordinario",
      });
    }
    this.saveShifts();
    this.render();
    return n;
  }

  toggleMyWeek(shiftId) {
    const shift = this.shifts.find(s => s.id === shiftId);
    if (!shift) return;

    if (shift.techId === this.currentUser) {
      shift.isHighlighted = !shift.isHighlighted;
    } else {
      const owner = this.getTech(shift.techId).name;
      if (!confirm((window.t||(s=>s))("Questa settimana è di {nome}. Vuoi assegnarla a te? (Per scambiarla usa 🔄 Scambia)", { nome: owner }))) return;
      shift.techId = this.currentUser;
      shift.isHighlighted = true;
      shift.note = `★ Assegnato a ${this.getTech(this.currentUser).name}`;
    }

    this.saveShifts();
    this.render();
  }

  swapShifts(shiftId1, shiftId2) {
    const s1 = this.shifts.find(s => s.id === shiftId1);
    const s2 = this.shifts.find(s => s.id === shiftId2);
    if (!s1 || !s2) return;

    const tempTech = s1.techId;
    s1.techId = s2.techId;
    s2.techId = tempTech;

    s1.note = `Scambio con ${this.getTech(tempTech).name}`;
    s2.note = `Scambio con ${this.getTech(s1.techId).name}`;

    this.saveShifts();
    this.render();
  }

  getTech(techId) {
    const ops = getStoredOperators();
    return ops.find(t => t.id === techId) || {
      id: techId,
      name: techId,
      role: "Operatore",
      phone: "",
      color: "#6b7280"
    };
  }

  render() {
    if (!this.container) return;
    const currentShift = this.getCurrentShift();
    const activeTech = this.getTech(currentShift.techId);
    const allOps = getStoredOperators();

    // Settimane concluse in Archivio, quelle in corso e future nella vista principale
    const pastShifts = this.shifts.filter(s => this.isPast(s));
    const upcoming = this.shifts.filter(s => !this.isPast(s));
    const pool = this.showArchive ? [...pastShifts].reverse() : upcoming;
    let displayShifts = pool;
    if (this.filterTech === "mine") {
      displayShifts = pool.filter(s => s.techId === this.currentUser);
    } else if (this.filterTech !== "all") {
      displayShifts = pool.filter(s => s.techId === this.filterTech);
    }

    this.container.innerHTML = `
      <!-- Barra Controlli Turni -->
      <div class="shifts-control-bar">
        <div class="my-identity-picker">
          <label>👤 L'operatore attivo sei tu:</label>
          <select class="custom-select" id="userTechSelect">
            ${allOps.map(t => `
              <option value="${t.id}" ${t.id === this.currentUser ? 'selected' : ''}>
                ${t.name} (${t.role})
              </option>
            `).join("")}
          </select>
        </div>

        <div class="shifts-filter-tabs">
          <button class="filter-chip ${!this.showArchive ? 'active' : ''}" data-view="upcoming">
            📅 Prossime (${upcoming.length})
          </button>
          <button class="filter-chip ${this.showArchive ? 'active' : ''}" data-view="archive">
            📚 Archivio (${pastShifts.length})
          </button>
          <span style="width:1px;align-self:stretch;background:var(--border-color);margin:0 0.25rem;"></span>
          <button class="filter-chip ${this.filterTech === 'all' ? 'active' : ''}" data-filter="all">
            Tutti
          </button>
          <button class="filter-chip ${this.filterTech === 'mine' ? 'active' : ''}" data-filter="mine" style="background: ${this.filterTech === 'mine' ? 'var(--accent-orange)' : ''}">
            ★ Le Mie Settimane (${pool.filter(s => s.techId === this.currentUser).length})
          </button>
          ${allOps.map(t => `
            <button class="filter-chip ${this.filterTech === t.id ? 'active' : ''}" data-filter="${t.id}">
              ${t.name}
            </button>
          `).join("")}
        </div>
      </div>

      <div class="shifts-add-weeks" style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap;margin:0.75rem 0;">
        <span style="font-size:0.85rem;">📆 Ultima settimana pianificata: <strong>${this.shifts.length ? this.formatDate(this.shifts[this.shifts.length - 1].endDate) : "—"}</strong></span>
        <select class="custom-select" id="addWeeksCount" style="max-width:9rem;">
          <option value="4">+ 4 settimane</option>
          <option value="8">+ 8 settimane</option>
          <option value="13">+ 13 settimane</option>
          <option value="26" selected>+ 26 settimane</option>
          <option value="52">+ 52 settimane</option>
        </select>
        <button class="btn-swap-shift" id="btnAddWeeks">➕ Aggiungi settimane</button>
      </div>

      <!-- Banner Reperibile Attivo Adesso -->
      <div class="current-shift-hero">
        <div class="hero-left">
          <h3>
            <span class="pulse-dot"></span>
            REPERIBILITÀ ATTIVA IN QUESTO MOMENTO
          </h3>
          <p>Supervisione allarmi, emergenze e varchi magazzino Reperibilità Planner</p>
          <div class="hero-dates-pill">
            📅 Dal ${this.formatDate(currentShift.startDate)} al ${this.formatDate(currentShift.endDate)}
          </div>
        </div>

        <div class="hero-tech-card">
          <div class="hero-avatar" style="background: ${activeTech.color}">
            ${activeTech.name.substring(0, 1)}
          </div>
          <div class="hero-tech-details">
            <h4>${activeTech.name}</h4>
            <p>${activeTech.role} • <a href="tel:${activeTech.phone}" style="color: var(--accent-orange); font-weight: 700; text-decoration: none;">${activeTech.phone}</a></p>
            <div style="margin-top: 0.5rem; display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <a href="tel:${activeTech.phone}" class="status-phone-btn">
                📞 Chiama Ora
              </a>
              <button class="btn-swap-shift" id="btnLogCallFromBanner">
                📝 Registra Intervento
              </button>
            </div>
          </div>
        </div>
      </div>

      ${this.showArchive ? `<div style="margin:0.75rem 0;font-size:0.85rem;color:#94a3b8;">📚 Archivio: settimane già concluse, dalla più recente. <button class="btn-swap-shift" data-view="upcoming">⬅ Torna alle prossime</button></div>` : ''}
      ${displayShifts.length ? '' : `<div style="margin:1rem 0;color:#94a3b8;">Nessuna settimana da mostrare.</div>`}

      <!-- Griglia Turni Settimanali -->
      <div class="shifts-grid">
        ${displayShifts.map((shift) => {
          const tech = this.getTech(shift.techId);
          const isMine = shift.techId === this.currentUser;
          const isCurrent = shift.id === currentShift.id;
          const past = this.isPast(shift);

          let cardClasses = ["shift-card"];
          if (isMine) cardClasses.push("highlighted-my-week");
          if (isCurrent) cardClasses.push("current-week-card");

          return `
            <div class="${cardClasses.join(' ')}" data-shift-id="${shift.id}">
              <div class="shift-card-header">
                <span class="shift-week-tag">${shift.id}</span>
                <span class="shift-status-badge" style="background: ${tech.color}22; color: ${tech.color}; border: 1px solid ${tech.color}44;">
                  ${isCurrent ? '⚡ IN CORSO' : (past ? '✓ CONCLUSO' : (isMine ? '★ MIA SETTIMANA' : 'PROGRAMMATO'))}
                </span>
              </div>

              <div class="shift-card-body">
                <div class="shift-tech-avatar" style="background: ${tech.color};">
                  ${tech.name.substring(0, 1)}
                </div>
                <div>
                  <div class="shift-dates-text">
                    ${this.formatDate(shift.startDate)} - ${this.formatDate(shift.endDate)}
                  </div>
                  <div class="shift-range-sub">
                    Operatore: <strong style="color: ${tech.color}">${tech.name}</strong>
                  </div>
                  ${shift.note ? `<div style="font-size: 0.72rem; color: #94a3b8; margin-top: 0.2rem;">${shift.note}</div>` : ''}
                </div>
              </div>

              ${past ? '' : `<div class="shift-card-footer">
                <button class="btn-mark-week ${isMine ? 'active' : ''}" data-action="toggle-my" data-shift-id="${shift.id}">
                  ${isMine ? '★ Tua Settimana' : '☆ Segna come mia'}
                </button>
                <button class="btn-swap-shift" data-action="swap" data-shift-id="${shift.id}">
                  🔄 Scambia
                </button>
              </div>`}
            </div>
          `;
        }).join("")}
      </div>
    `;

    this.attachEvents();
  }

  formatDate(dateStr) {
    if (!dateStr) return "";
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      try {
        return new Date(+parts[0], +parts[1] - 1, +parts[2]).toLocaleDateString((window.I18N && window.I18N.locale) || "it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
      } catch (e) { return `${parts[2]}/${parts[1]}/${parts[0]}`; }
    }
    return dateStr;
  }

  attachEvents() {
    const userSelect = this.container.querySelector("#userTechSelect");
    if (userSelect) {
      userSelect.addEventListener("change", (e) => {
        this.setCurrentUser(e.target.value);
      });
    }

    this.container.querySelectorAll("[data-filter]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.filterTech = btn.getAttribute("data-filter");
        this.render();
      });
    });

    this.container.querySelectorAll("[data-view]").forEach(btn => {
      btn.addEventListener("click", () => {
        this.showArchive = btn.getAttribute("data-view") === "archive";
        this.render();
      });
    });

    this.container.querySelectorAll('[data-action="toggle-my"]').forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute("data-shift-id");
        this.toggleMyWeek(sId);
      });
    });

    this.container.querySelectorAll('[data-action="swap"]').forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const sId = btn.getAttribute("data-shift-id");
        this.promptSwap(sId);
      });
    });

    const addBtn = this.container.querySelector("#btnAddWeeks");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        const n = parseInt(this.container.querySelector("#addWeeksCount").value, 10);
        this.addWeeks(n);
      });
    }

    const bannerLogBtn =this.container.querySelector("#btnLogCallFromBanner");
    if (bannerLogBtn) {
      bannerLogBtn.addEventListener("click", () => {
        if (window.openInterventionModal) {
          window.openInterventionModal();
        }
      });
    }
  }

  // Scambio vero tra due operatori: la settimana scelta passa all'altro e una settimana
  // dell'altro passa al titolare. Le altre settimane non vengono toccate.
  // In alternativa "Cedi" assegna solo questa settimana all'altro operatore (copertura senza restituzione).
  promptSwap(shiftId) {
    const shift = this.shifts.find(s => s.id === shiftId);
    if (!shift) return;
    const t = window.t || (s => s);
    const owner = this.getTech(shift.techId);
    const others = getStoredOperators().filter(o => o.id !== shift.techId);
    if (!others.length) { alert(t("Serve almeno un altro operatore per lo scambio.")); return; }

    document.getElementById("swapShiftModal")?.remove();
    const modal = document.createElement("div");
    modal.className = "modal-backdrop open";
    modal.id = "swapShiftModal";
    modal.innerHTML = `
      <div class="modal-dialog">
        <div class="modal-header">
          <h3 style="font-size:1.15rem;font-weight:800;">🔄 Scambia turno</h3>
          <button class="btn-icon" data-close>✖</button>
        </div>
        <div class="modal-body">
          <p style="margin-bottom:0.75rem;">Settimana: <strong>${this.formatDate(shift.startDate)} - ${this.formatDate(shift.endDate)}</strong> · ${owner.name}</p>
          <div class="form-group">
            <label for="swapTarget">Con quale operatore?</label>
            <select class="form-control" id="swapTarget">
              ${others.map(o => `<option value="${o.id}">${o.name}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label for="swapMode">Tipo di cambio</label>
            <select class="form-control" id="swapMode">
              <option value="swap">Scambio: in cambio prendo una sua settimana</option>
              <option value="give">Cessione: gli cedo solo questa settimana</option>
            </select>
          </div>
          <div class="form-group" id="swapWeekGroup">
            <label for="swapWeek">Quale sua settimana prendi in cambio?</label>
            <select class="form-control" id="swapWeek"></select>
          </div>
          <p id="swapSummary" style="font-size:0.85rem;color:#94a3b8;"></p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary-action" data-close>Annulla</button>
          <button type="button" class="btn-primary-action" id="swapConfirm">✔ Conferma</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const $ = (sel) => modal.querySelector(sel);
    const close = () => modal.remove();
    const fill = () => {
      const target = this.getTech($("#swapTarget").value);
      const mode = $("#swapMode").value;
      const weeks = this.shifts.filter(s => s.techId === target.id && !this.isPast(s) && s.id !== shift.id);
      $("#swapWeekGroup").style.display = mode === "swap" ? "" : "none";
      $("#swapWeek").innerHTML = weeks.map(w => `<option value="${w.id}">${this.formatDate(w.startDate)} - ${this.formatDate(w.endDate)}</option>`).join("")
        || `<option value="">${t("Nessuna settimana futura di {nome}", { nome: target.name })}</option>`;
      const w = this.shifts.find(s => s.id === $("#swapWeek").value);
      $("#swapSummary").textContent = mode === "swap"
        ? (w ? t("{a} prende la settimana del {d1}, {b} prende quella del {d2}. Nessun'altra settimana cambia.", { a: target.name, b: owner.name, d1: this.formatDate(shift.startDate), d2: this.formatDate(w.startDate) }) : "")
        : t("{a} prende la settimana del {d1}. Nessun'altra settimana cambia.", { a: target.name, d1: this.formatDate(shift.startDate) });
    };
    $("#swapTarget").addEventListener("change", fill);
    $("#swapMode").addEventListener("change", fill);
    $("#swapWeek").addEventListener("change", fill);
    modal.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", close));
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    $("#swapConfirm").addEventListener("click", () => {
      const target = this.getTech($("#swapTarget").value);
      if ($("#swapMode").value === "swap") {
        const otherId = $("#swapWeek").value;
        if (!otherId) { alert(t("Scegli una settimana da prendere in cambio, oppure usa la cessione.")); return; }
        close();
        this.swapShifts(shift.id, otherId);
      } else {
        shift.note = `Ceduto da ${owner.name}`;
        shift.techId = target.id;
        close();
        this.saveShifts();
        this.render();
      }
    });
    fill();
  }
}
