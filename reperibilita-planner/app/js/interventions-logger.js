/**
 * REGISTRO INTERVENTI DI REPERIBILITÀ E ALLARMI NOTTURNI
 * REPERIBILITÀ PLANNER
 */

class InterventionsLogger {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.storageKey = "difarco_interventions_log_v1";
    this.logs = this.loadLogs();
    window.addEventListener("tenantDataChanged", (e) => {
      if (!e.detail || e.detail.key !== this.storageKey) return;
      this.logs = this.loadLogs();
      this.render();
    });
    this.render();
  }

  loadLogs() {
    const saved = TenantStore.getItem(this.storageKey);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Errore caricamento registro", e);
      }
    }
    return [];
  }

  saveLogs() {
    TenantStore.setItem(this.storageKey, JSON.stringify(this.logs));
    this.render();
  }

  addLog(entry) {
    this.logs.unshift({
      id: "INT-" + Date.now().toString().slice(-4),
      datetime: new Date().toISOString().replace("T", " ").substring(0, 16),
      ...entry
    });
    this.saveLogs();
  }

  exportCSV() {
    let csv = "ID,Data/Ora,Tecnico,Deposito,Sensore,Motivo,Azione,Note\n";
    this.logs.forEach(l => {
      csv += `"${l.id}","${l.datetime}","${l.techName}","${l.deposito}","${l.sensorLabel}","${l.cause}","${l.action}","${l.notes || ''}"\n`;
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Registro_Reperibilita_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="interventions-bar">
        <div>
          <h3 style="font-size: 1.15rem; font-weight: 800; display: flex; align-items: center; gap: 0.5rem;">
            📝 Registro Chiamate & Allarmi Reperibilità
          </h3>
          <p style="font-size: 0.82rem; color: var(--text-muted); margin-top: 0.25rem;">
            Storico interventi notturni e festivi effettuati dai tecnici reperibili
          </p>
        </div>

        <div style="display: flex; gap: 0.5rem;">
          <button class="btn-primary-action" id="btnOpenNewInterventionModal">
            ➕ Nuovo Intervento
          </button>
          <button class="btn-secondary-action" id="btnExportLogsCsv">
            📥 Esporta CSV
          </button>
          <button class="btn-secondary-action" onclick="window.print()">
            🖨️ Stampa
          </button>
        </div>
      </div>

      <div class="interventions-table-card">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>Data / Ora</th>
                <th>Tecnico</th>
                <th>Deposito</th>
                <th>Sensore / Zona</th>
                <th>Motivo Allarme</th>
                <th>Azione Eseguita</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              ${this.logs.length === 0 ? `
                <tr>
                  <td colspan="7" style="text-align: center; color: var(--text-dim); padding: 2rem;">
                    Nessun intervento registrato finora.
                  </td>
                </tr>
              ` : this.logs.map(log => `
                <tr>
                  <td><strong>${log.datetime}</strong></td>
                  <td><span class="status-tech">${log.techName}</span></td>
                  <td><span style="font-weight: 600;">${log.deposito}</span></td>
                  <td><code style="color: var(--accent-orange); font-weight: 700;">${log.sensorLabel}</code></td>
                  <td>${log.cause}</td>
                  <td><span style="color: #34d399; font-weight: 600;">${log.action}</span></td>
                  <td style="color: var(--text-muted); font-size: 0.8rem;">${log.notes || '-'}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Attach events
    const newBtn = this.container.querySelector("#btnOpenNewInterventionModal");
    if (newBtn) {
      newBtn.addEventListener("click", () => {
        if (window.openInterventionModal) {
          window.openInterventionModal();
        }
      });
    }

    const exportBtn = this.container.querySelector("#btnExportLogsCsv");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => this.exportCSV());
    }
  }
}
