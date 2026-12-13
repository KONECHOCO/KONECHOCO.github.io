/**
 * MAP RENDERER - VETTORIALE SVG INTERATTIVO SENSORI
 * REPERIBILITÀ PLANNER (DEPOSITI 1, 2, 3, 4)
 */

class MapRenderer {
  constructor(svgElementId, onSensorSelectCallback) {
    this.svg = document.getElementById(svgElementId);
    this.onSensorSelect = onSensorSelectCallback;
    this.currentDeposito = Object.keys(DEPOSITI_CONFIG)[0];
    this.currentFilter = "all";
    this.selectedSensorId = null;

    // Pan & Zoom State
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.startX = 0;
    this.startY = 0;

    this.initEvents();
  }

  initEvents() {
    if (!this.svg) return;
    const container = this.svg.parentElement;

    // Pan events
    container.addEventListener("mousedown", (e) => {
      // Don't pan if clicking an interactive node directly
      if (e.target.closest(".svg-interactive")) return;
      this.isPanning = true;
      this.startX = e.clientX - this.panX;
      this.startY = e.clientY - this.panY;
    });

    window.addEventListener("mousemove", (e) => {
      if (!this.isPanning) return;
      this.panX = e.clientX - this.startX;
      this.panY = e.clientY - this.startY;
      this.applyTransform();
    });

    window.addEventListener("mouseup", () => {
      this.isPanning = false;
    });

    // Zoom on wheel
    container.addEventListener("wheel", (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.88;
      this.zoom(zoomFactor);
    }, { passive: false });

    // Touch support
    let lastTouchX = 0;
    let lastTouchY = 0;
    container.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        this.isPanning = true;
        lastTouchX = e.touches[0].clientX - this.panX;
        lastTouchY = e.touches[0].clientY - this.panY;
      }
    });

    container.addEventListener("touchmove", (e) => {
      if (!this.isPanning || e.touches.length !== 1) return;
      this.panX = e.touches[0].clientX - lastTouchX;
      this.panY = e.touches[0].clientY - lastTouchY;
      this.applyTransform();
    });

    container.addEventListener("touchend", () => {
      this.isPanning = false;
    });
  }

  zoom(factor) {
    const newScale = Math.min(Math.max(0.6, this.scale * factor), 4.5);
    this.scale = newScale;
    this.applyTransform();
  }

  resetView() {
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyTransform();
  }

  applyTransform() {
    const contentGroup = this.svg.getElementById("mapContentGroup");
    if (contentGroup) {
      contentGroup.setAttribute(
        "transform",
        `translate(${this.panX}, ${this.panY}) scale(${this.scale})`
      );
    }
  }

  setDeposito(depositoId) {
    this.currentDeposito = depositoId;
    this.render();
  }

  setFilter(filterType) {
    this.currentFilter = filterType;
    this.render();
  }

  focusSensor(sensorId) {
    this.selectedSensorId = sensorId;
    const sensor = SENSORS_DB.find(s => s.id === sensorId);
    if (!sensor) return;

    if (sensor.depositoId !== this.currentDeposito) {
      this.currentDeposito = sensor.depositoId;
    }

    this.render();

    // Center view on sensor
    const svgWidth = 1000;
    const svgHeight = 900;
    this.scale = 1.6;
    this.panX = (svgWidth / 2) - (sensor.x * this.scale);
    this.panY = (svgHeight / 2) - (sensor.y * this.scale);
    this.applyTransform();

    if (this.onSensorSelect) {
      this.onSensorSelect(sensor);
    }
  }

  render() {
    if (!this.svg) return;
    const depConfig = DEPOSITI_CONFIG[this.currentDeposito] || Object.values(DEPOSITI_CONFIG)[0];
    const sensors = SENSORS_DB.filter(s => s.depositoId === this.currentDeposito);

    let filteredSensors = sensors;
    if (this.currentFilter !== "all") {
      filteredSensors = sensors.filter(s => s.tipo === this.currentFilter);
    }

    // Build SVG structure
    this.svg.setAttribute("viewBox", "0 0 1050 950");
    this.svg.innerHTML = `
      <defs>
        <!-- Griglie e Pattern -->
        <pattern id="gridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.03)" stroke-width="1"/>
        </pattern>
        <!-- Filtro Neon Glow -->
        <filter id="neonGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" result="coloredBlur"/>
          <feMerge>
            <feMergeNode in="coloredBlur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
        <filter id="radarPulseGlow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="6" result="coloredBlur"/>
          <feMerge>
            <feMergeNode in="coloredBlur"/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>

      <g id="mapContentGroup">
        <!-- Sfondo griglia magazzino -->
        <rect x="0" y="0" width="1050" height="950" fill="#0c121e" />
        <rect x="0" y="0" width="1050" height="950" fill="url(#gridPattern)" />

        <!-- Titolo e coordinate planimetria -->
        <g id="planHeader" opacity="0.85">
          <text x="525" y="80" text-anchor="middle" fill="#94a3b8" font-size="18" font-weight="800" letter-spacing="4">
            ${depConfig.subtitle.toUpperCase()}
          </text>
          <text x="525" y="110" text-anchor="middle" fill="#64748b" font-size="12" font-weight="600" letter-spacing="2">
            ZONA MAGAZZINO • BAIE CARICO ${depConfig.baieRange} • SUPERVISIONE CENTRALE ATS
          </text>
        </g>

        <!-- Perimetro Magazzino Principale -->
        <rect x="100" y="170" width="850" height="660" rx="14" fill="#131d2e" stroke="${depConfig.color}" stroke-width="3" opacity="0.9" />

        <!-- Linea Barriera Nord (Alta / Bassa) -->
        <line x1="120" y1="210" x2="930" y2="210" stroke="rgba(244,63,94,0.4)" stroke-width="2" stroke-dasharray="6,4" />
        <text x="130" y="200" fill="#f43f5e" font-size="10" font-weight="700">LINEA BARRIERE PERIMETRALI NORD</text>

        <!-- Strutture Interne & Pilastri -->
        ${this.renderStructuralPillars()}

        <!-- Blocco Uffici & Locali Tecnici -->
        ${this.renderOfficesBlock(this.currentDeposito)}

        <!-- Rendering Baie di Carico (Dock Gates) -->
        <g id="dockBaysGroup">
          ${this.renderDockBays(filteredSensors.filter(s => s.tipo === "baia"))}
        </g>

        <!-- Rendering Sensori Volumetrici, Barriere e Centraline -->
        <g id="sensorsGroup">
          ${this.renderSensors(filteredSensors.filter(s => s.tipo !== "baia"))}
        </g>
      </g>
    `;

    this.applyTransform();
    this.attachSvgEvents();
  }

  renderStructuralPillars() {
    // Render interior warehouse pillars (griglia pilastri)
    let pillars = "";
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 6; col++) {
        const px = 220 + col * 125;
        const py = 290 + row * 120;
        pillars += `<rect x="${px-4}" y="${py-4}" width="8" height="8" fill="#334155" rx="1" opacity="0.6"/>`;
      }
    }
    return pillars;
  }

  renderOfficesBlock(depId) {
    const preset = (DEPOSITI_CONFIG[depId] || {}).layoutPreset;
    if (preset === 1) {
      return `
        <!-- Uffici Deposito 1 (Sud-Est) -->
        <g class="svg-office-block">
          <rect x="700" y="670" width="220" height="150" fill="#1e293b" stroke="#475569" stroke-width="2" rx="4" />
          <line x1="770" y1="670" x2="770" y2="820" stroke="#334155" stroke-width="1.5" />
          <line x1="700" y1="740" x2="920" y2="740" stroke="#334155" stroke-width="1.5" />
          <text x="810" y="735" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">BLOCCO UFFICI D1</text>
        </g>
      `;
    } else if (preset === 2) {
      return `
        <!-- Locale Tecnico & Uffici Deposito 2 (Sud-Ovest) -->
        <g class="svg-office-block">
          <rect x="120" y="660" width="230" height="160" fill="#1e293b" stroke="#475569" stroke-width="2" rx="4" />
          <line x1="220" y1="660" x2="220" y2="820" stroke="#334155" stroke-width="1.5" />
          <line x1="120" y1="730" x2="350" y2="730" stroke="#334155" stroke-width="1.5" />
          <text x="235" y="730" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">CENTRALE C1 / UFFICI</text>
          <!-- Locale Tecnico Sud-Est -->
          <rect x="800" y="720" width="120" height="100" fill="#1e293b" stroke="#475569" stroke-width="1.5" rx="3" />
          <text x="860" y="775" fill="#64748b" font-size="9" font-weight="700" text-anchor="middle">VANO TECNICO</text>
        </g>
      `;
    } else if (preset === 3) {
      return `
        <!-- Uffici Deposito 3 (Sud-Est) -->
        <g class="svg-office-block">
          <rect x="740" y="680" width="180" height="140" fill="#1e293b" stroke="#475569" stroke-width="2" rx="4" />
          <line x1="820" y1="680" x2="820" y2="820" stroke="#334155" stroke-width="1.5" />
          <text x="830" y="750" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">UFFICI D3</text>
        </g>
      `;
    } else if (preset !== 4) {
      return `
        <!-- Blocco uffici generico -->
        <g class="svg-office-block">
          <rect x="800" y="560" width="150" height="170" fill="#1e293b" stroke="#475569" stroke-width="2" rx="4" />
          <line x1="800" y1="645" x2="950" y2="645" stroke="#334155" stroke-width="1.5" />
          <text x="875" y="600" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">UFFICI</text>
        </g>
      `;
    } else {
      return `
        <!-- Uffici Deposito 4 (Sud-Ovest & Sud-Est) -->
        <g class="svg-office-block">
          <!-- Uffici Sud-Ovest -->
          <rect x="140" y="680" width="190" height="140" fill="#1e293b" stroke="#475569" stroke-width="2" rx="4" />
          <text x="235" y="750" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">UFFICI D4</text>
          <!-- Locali Tecnici Sud-Est -->
          <rect x="850" y="580" width="90" height="170" fill="#1e293b" stroke="#475569" stroke-width="2" rx="4" />
          <line x1="850" y1="640" x2="940" y2="640" stroke="#334155" stroke-width="1.5" />
          <text x="895" y="620" fill="#94a3b8" font-size="9" font-weight="700" text-anchor="middle">QUADRI</text>
          <text x="895" y="695" fill="#64748b" font-size="9" font-weight="700" text-anchor="middle">VANO 230</text>
        </g>
      `;
    }
  }

  renderDockBays(bays) {
    return bays.map(bay => {
      const isSelected = bay.id === this.selectedSensorId;
      const bayWidth = 20;
      const bayHeight = 44;
      const highlightClass = isSelected ? "highlighted" : "";

      return `
        <g class="svg-bay svg-interactive ${highlightClass}" data-sensor-id="${bay.id}" transform="translate(${bay.x - bayWidth/2}, ${bay.y - bayHeight/2})">
          <!-- Portone Baia di Carico -->
          <rect width="${bayWidth}" height="${bayHeight}" rx="4" />
          <!-- Linee serranda portone -->
          <line x1="2" y1="10" x2="${bayWidth-2}" y2="10" stroke="#334155" stroke-width="1"/>
          <line x1="2" y1="20" x2="${bayWidth-2}" y2="20" stroke="#334155" stroke-width="1"/>
          <line x1="2" y1="30" x2="${bayWidth-2}" y2="30" stroke="#334155" stroke-width="1"/>
          <!-- Numero Baia -->
          <text x="${bayWidth/2}" y="${bayHeight/2 + 4}" fill="#f8fafc" font-size="9" font-weight="800" font-family="monospace" text-anchor="middle">
            ${bay.numero}
          </text>
          ${isSelected ? `
            <circle cx="${bayWidth/2}" cy="${bayHeight/2}" r="22" fill="none" stroke="#f97316" stroke-width="2" opacity="0.8" />
          ` : ""}
        </g>
      `;
    }).join("");
  }

  renderSensors(sensors) {
    return sensors.map(s => {
      const isSelected = s.id === this.selectedSensorId;
      let nodeColor = "#38bdf8"; // default cyan
      let nodeIcon = "●";

      if (s.tipo === "barriera") {
        nodeColor = s.label.includes("ALTA") ? "#ef4444" : "#f59e0b"; // Alta rosso, Bassa ambra
        nodeIcon = "▲";
      } else if (s.tipo === "centralina") {
        nodeColor = "#a855f7"; // viola
        nodeIcon = "■";
      } else if (s.tipo === "volumetrico") {
        nodeColor = "#10b981"; // verde
        nodeIcon = "◆";
      } else if (s.tipo === "porta") {
        nodeColor = "#06b6d4"; // ciano
        nodeIcon = "🚪";
      }

      const highlightClass = isSelected ? "highlighted" : "";

      return `
        <g class="svg-sensor-node svg-interactive ${highlightClass}" data-sensor-id="${s.id}" transform="translate(${s.x}, ${s.y})">
          <!-- Effetto radar se selezionato -->
          ${isSelected ? `
            <circle cx="0" cy="0" r="28" fill="none" stroke="${nodeColor}" stroke-width="2" opacity="0.7">
              <animate attributeName="r" values="16;38" dur="1.4s" repeatCount="indefinite"/>
              <animate attributeName="opacity" values="0.8;0" dur="1.4s" repeatCount="indefinite"/>
            </circle>
          ` : ""}

          <!-- Sfondo del nodo -->
          <circle cx="0" cy="0" r="${s.tipo === 'centralina' ? 14 : 11}" fill="#111827" stroke="${nodeColor}" stroke-width="2.5" />
          
          <!-- Icona tipo -->
          <text x="0" y="4" fill="${nodeColor}" font-size="${s.tipo === 'centralina' ? 12 : 9}" font-weight="900" text-anchor="middle">
            ${nodeIcon}
          </text>

          <!-- Etichetta numero -->
          <g transform="translate(0, -16)">
            <rect x="-24" y="-12" width="48" height="14" rx="4" fill="rgba(15, 23, 42, 0.9)" stroke="${nodeColor}" stroke-width="1" />
            <text x="0" y="-2" fill="#f8fafc" font-size="8.5" font-weight="800" font-family="monospace" text-anchor="middle">
              ${s.label}
            </text>
          </g>
        </g>
      `;
    }).join("");
  }

  attachSvgEvents() {
    const nodes = this.svg.querySelectorAll(".svg-interactive");
    nodes.forEach(node => {
      node.addEventListener("click", (e) => {
        e.stopPropagation();
        const sensorId = node.getAttribute("data-sensor-id");
        this.focusSensor(sensorId);
      });
    });
  }
}
