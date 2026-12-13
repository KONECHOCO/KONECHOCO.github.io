/**
 * GESTIONE ANAGRAFICA OPERATORI REPERIBILI
 * REPERIBILITÀ PLANNER
 */

class OperatorsManager {
  constructor(containerId, onOperatorUpdateCallback) {
    this.container = document.getElementById(containerId);
    this.onOperatorUpdate = onOperatorUpdateCallback;
    this.operators = getStoredOperators();

    this.initEvents();
    this.render();
  }

  initEvents() {
    window.addEventListener("operatorsUpdated", (e) => {
      this.operators = e.detail;
      this.render();
    });
  }

  save() {
    saveStoredOperators(this.operators);
    TECHNICIANS = this.operators;
    if (this.onOperatorUpdate) {
      this.onOperatorUpdate(this.operators);
    }
  }

  updateOperator(id, updatedFields) {
    const op = this.operators.find(o => o.id === id);
    if (!op) return;
    Object.assign(op, updatedFields);
    this.save();
    this.render();
  }

  addOperator(newOp) {
    const id = "op_" + Date.now().toString().slice(-4);
    this.operators.push({
      id,
      name: newOp.name,
      role: newOp.role || "Operatore Reperibile",
      phone: newOp.phone || "+39 300 0000000",
      email: newOp.email || "",
      color: newOp.color || "#06b6d4",
      notes: newOp.notes || "Operatore sede"
    });
    this.save();
    this.render();
  }

  deleteOperator(id) {
    if (this.operators.length <= 1) {
      alert((window.t||(s=>s))("Deve rimanere almeno un operatore nel sistema."));
      return;
    }
    if (confirm((window.t||(s=>s))("Sei sicuro di voler rimuovere questo operatore?"))) {
      this.operators = this.operators.filter(o => o.id !== id);
      this.save();
      this.render();
    }
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="operators-management-header">
        <div>
          <h2 style="font-size: 1.35rem; font-weight: 800; display: flex; align-items: center; gap: 0.6rem;">
            👥 Gestione Anagrafica Operatori Reperibilità
          </h2>
          <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.25rem;">
            Modifica numeri di telefono cellulare, email e recapiti di reperibilità per tutti gli operatori di Reperibilità Planner.
          </p>
        </div>

        <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
          <button class="btn-primary-action" id="btnAddNewOperator">
            ➕ Aggiungi Operatore
          </button>
          <button class="btn-secondary-action" id="btnResetOperators">
            🔄 Ripristina Predefiniti
          </button>
        </div>
      </div>

      <!-- Griglia Schede Operatori -->
      <div class="operators-cards-grid">
        ${this.operators.map(op => {
          const cleanPhone = (op.phone || "").replace(/\s+/g, "");
          const waPhone = cleanPhone.replace("+", "");

          return `
            <div class="operator-profile-card" data-op-id="${op.id}">
              <div class="operator-card-top">
                <div class="operator-avatar" style="background: ${op.color};">
                  ${op.name.substring(0, 1).toUpperCase()}
                </div>
                <div class="operator-title-info">
                  <div class="operator-name-badge">
                    <h3>${op.name}</h3>
                    ${op.isDefaultUser ? '<span class="default-user-tag">TU</span>' : ''}
                  </div>
                  <span class="operator-role-pill">${op.role || 'Operatore Reperibile'}</span>
                </div>
              </div>

              <div class="operator-contacts-list">
                <!-- Telefono Cellulare -->
                <div class="contact-item">
                  <span class="contact-icon">📱</span>
                  <div class="contact-data">
                    <span class="contact-label">Cellulare Reperibilità</span>
                    <a href="tel:${cleanPhone}" class="contact-val phone-link">
                      ${op.phone || 'Non impostato'}
                    </a>
                  </div>
                </div>

                <!-- Email -->
                <div class="contact-item">
                  <span class="contact-icon">✉️</span>
                  <div class="contact-data">
                    <span class="contact-label">Email Aziendale</span>
                    <a href="mailto:${op.email}" class="contact-val email-link">
                      ${op.email || 'Non impostata'}
                    </a>
                  </div>
                </div>

                <!-- Note / Dettagli -->
                <div class="contact-item" style="border: none;">
                  <span class="contact-icon">📋</span>
                  <div class="contact-data">
                    <span class="contact-label">Note Operative</span>
                    <span class="contact-val" style="color: var(--text-dim); font-size: 0.78rem;">
                      ${op.notes || 'Nessuna nota'}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Azioni Rapide Chiamata & Modifica -->
              <div class="operator-card-actions">
                <a href="tel:${cleanPhone}" class="btn-contact-action btn-call" title="Chiama Cellulare">
                  📞 Chiama
                </a>
                <a href="https://wa.me/${waPhone}" target="_blank" class="btn-contact-action btn-wa" title="Invia WhatsApp">
                  💬 WhatsApp
                </a>
                <button class="btn-contact-action btn-edit-op" data-op-id="${op.id}" title="Modifica Dati e Telefono">
                  ✏️ Modifica
                </button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;

    this.attachEvents();
  }

  attachEvents() {
    // Edit buttons
    this.container.querySelectorAll(".btn-edit-op").forEach(btn => {
      btn.addEventListener("click", () => {
        const opId = btn.getAttribute("data-op-id");
        this.openEditModal(opId);
      });
    });

    // Add button
    this.container.querySelector("#btnAddNewOperator")?.addEventListener("click", () => {
      this.openAddModal();
    });

    // Reset button
    this.container.querySelector("#btnResetOperators")?.addEventListener("click", () => {
      if (confirm((window.t||(s=>s))("Vuoi ripristinare i dati operatori ai valori predefiniti?"))) {
        TenantStore.removeItem("mm_operators_v1");
        this.operators = [...DEFAULT_OPERATORS];
        this.save();
        this.render();
      }
    });
  }

  openEditModal(opId) {
    const op = this.operators.find(o => o.id === opId);
    if (!op) return;

    const modal = document.getElementById("operatorEditModal");
    if (!modal) return;

    document.getElementById("editOpId").value = op.id;
    document.getElementById("editOpName").value = op.name;
    document.getElementById("editOpRole").value = op.role || "Operatore Reperibile";
    document.getElementById("editOpPhone").value = op.phone || "";
    document.getElementById("editOpEmail").value = op.email || "";
    document.getElementById("editOpColor").value = op.color || "#f97316";
    document.getElementById("editOpNotes").value = op.notes || "";

    modal.classList.add("open");
  }

  openAddModal() {
    const modal = document.getElementById("operatorEditModal");
    if (!modal) return;

    document.getElementById("editOpId").value = "";
    document.getElementById("editOpName").value = "";
    document.getElementById("editOpRole").value = "Operatore Reperibile";
    document.getElementById("editOpPhone").value = "+39 ";
    document.getElementById("editOpEmail").value = "";
    document.getElementById("editOpColor").value = "#10b981";
    document.getElementById("editOpNotes").value = "";

    modal.classList.add("open");
  }
}
