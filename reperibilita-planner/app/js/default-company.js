/**
 * DATI DI DEFAULT PARAMETRIZZABILI
 * Genera una configurazione aziendale generica (depositi, sensori, operatori, turni).
 * Usata per la modalità demo e per le nuove aziende registrate: nessun dato reale di terzi.
 */
(function () {
  const DEPOT_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6"];
  const OP_COLORS = ["#f97316", "#3b82f6", "#10b981", "#a855f7", "#ef4444", "#14b8a6"];

  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

  function mondayOf(date) {
    const d = new Date(date);
    const day = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - day);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  /**
   * params: {
   *   companyName, siteName, alarmSystem,
   *   depotCount (1-6), baysPerDepot (4-30),
   *   operators: ["Mario Rossi", ...], startDate: "YYYY-MM-DD", weeks: 26
   * }
   */
  function buildDefaultCompany(params = {}) {
    const p = {
      companyName: "Azienda Demo",
      siteName: "Sede principale",
      alarmSystem: "Centrale allarme",
      depotCount: 2,
      baysPerDepot: 8,
      operators: ["Operatore 1", "Operatore 2", "Operatore 3"],
      weeks: 26,
      ...params,
    };
    p.depotCount = Math.min(6, Math.max(1, Number(p.depotCount) || 1));
    p.baysPerDepot = Math.min(30, Math.max(2, Number(p.baysPerDepot) || 8));
    p.operators = (p.operators || []).map(s => String(s).trim()).filter(Boolean);
    if (!p.operators.length) p.operators = ["Operatore 1"];

    // --- Depositi e sensori generici ---
    const depositi = {};
    const sensors = [];
    let counter = 1;
    for (let d = 1; d <= p.depotCount; d++) {
      const depId = `deposito_${d}`;
      const first = counter;
      // baie di carico lungo la parete sud
      const bayIds = [];
      for (let i = 0; i < p.baysPerDepot; i++) {
        const num = counter++;
        bayIds.push(num);
        const step = Math.min(60, 640 / p.baysPerDepot);
        sensors.push({
          id: `D${d}-B${num}`, depositoId: depId, numero: num, label: `Baia ${num}`,
          tipo: "baia", tipoLabel: "Contatto Magnetico Baia", zonaATS: num,
          x: Math.round(220 + i * step), y: 760, area: "Area Baie Carico (Sud)",
          note: `Portone baia ${num}`,
        });
      }
      const add = (tipo, tipoLabel, label, x, y, area, note) => {
        const num = counter++;
        sensors.push({
          id: `D${d}-${tipo.slice(0, 2).toUpperCase()}${num}`, depositoId: depId, numero: num,
          label: label.replace("#", num), tipo, tipoLabel, zonaATS: num, x, y, area, note,
        });
      };
      add("centralina", "Quadro Centrale", "Centrale #", 130, 400, "Parete Ovest", "Quadro di zona");
      add("barriera", "Barriera Fascio Alto", "# ALTA", 500, 250, "Parete Nord", "Barriera perimetrale fascio alto");
      add("barriera", "Barriera Fascio Basso", "# BASSA", 540, 275, "Parete Nord", "Barriera perimetrale fascio basso");
      for (let k = 0; k < 4; k++) {
        add("perimetrale", "Contatto Perimetrale", "Sensore #", 250 + k * 170, 300, "Parete Nord", "Contatto perimetrale");
      }
      add("volumetrico", "Infrarosso Uffici", "Sensore #", 860, 620, "Uffici", "Sensore volumetrico uffici");
      add("porta", "Porta Accesso", "Sensore #", 880, 660, "Uffici", "Porta di accesso agli uffici");

      depositi[depId] = {
        id: depId,
        name: `Deposito ${d}`,
        subtitle: `${p.siteName} - Deposito ${d}`,
        baieRange: `${bayIds[0]} - ${bayIds[bayIds.length - 1]}`,
        color: DEPOT_COLORS[(d - 1) % DEPOT_COLORS.length],
        description: `Baie ${bayIds[0]}-${bayIds[bayIds.length - 1]}, barriere e sensori di zona (dati di esempio modificabili).`,
      };
      if (first === counter) counter++;
    }

    // --- Operatori e turni ---
    const operators = p.operators.map((name, i) => {
      const id = "op" + (i + 1);
      return {
        id, name, role: i === 0 ? "Responsabile reperibilità" : "Operatore reperibile",
        phone: "", email: "", color: OP_COLORS[i % OP_COLORS.length],
        isDefaultUser: i === 0, notes: "",
      };
    });
    const start = p.startDate ? mondayOf(new Date(p.startDate)) : mondayOf(new Date());
    const shifts = [];
    for (let w = 0; w < p.weeks; w++) {
      const s = new Date(start); s.setDate(s.getDate() + w * 7);
      const e = new Date(s); e.setDate(e.getDate() + 6);
      shifts.push({
        id: `S${iso(s)}`, startDate: iso(s), endDate: iso(e),
        techId: operators[w % operators.length].id, location: p.siteName, note: "Turno ordinario",
      });
    }

    return {
      company: { name: p.companyName, siteName: p.siteName, alarmSystem: p.alarmSystem },
      depositi, sensors, operators, shifts,
    };
  }

  window.buildDefaultCompany = buildDefaultCompany;
})();
