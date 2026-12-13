/**
 * SIMULATORE TASTIERA CENTRALE CENTRALE ATS
 * Con sintesi audio Web Audio API, display LCD a matrice di punti e macchina a stati
 */

class KeypadSimulator {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    
    // State
    this.line1 = "ALLARMI ASSENTI IN QUESTA AREA";
    this.line2 = "COD. : ";
    this.buffer = "";
    this.currentMode = "IDLE"; // IDLE, PIN_ENTRY, MENU_SELECT, EXCLUDE_ZONE, INCLUDE_ZONE, DISARM, ARM, ALARM_HISTORY
    this.bypassedZones = [104, 125]; // Di default zone note Magazzino
    this.activeAlarm = false;
    this.guidedProcedure = null;
    this.guidedStepIndex = 0;

    this.initAudio();
    this.render();
  }

  initAudio() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContext();
    } catch (e) {
      this.audioCtx = null;
    }
  }

  playBeep(freq = 1200, duration = 0.08) {
    if (!this.audioCtx) return;
    try {
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume();
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + duration);
    } catch (e) {
      // Audio not supported or blocked
    }
  }

  playErrorBeep() {
    this.playBeep(400, 0.25);
  }

  playSuccessBeep() {
    this.playBeep(1600, 0.12);
    setTimeout(() => this.playBeep(2000, 0.15), 100);
  }

  startGuidedProcedure(procedureId, targetZone = null) {
    this.guidedProcedure = procedureId;
    this.guidedStepIndex = 0;
    this.targetZone = targetZone;

    if (procedureId === "escludi") {
      this.setLcd("GUIDA ESCLUSIONE", "PREMI TASTO MENU*");
      this.highlightKey("MENU*");
    } else if (procedureId === "riabilita") {
      this.setLcd("GUIDA RIABILITA", "PREMI TASTO MENU*");
      this.highlightKey("MENU*");
    } else if (procedureId === "disinserisci") {
      this.setLcd("GUIDA DISINSERISCI", "PREMI TASTO OFF");
      this.highlightKey("OFF");
    } else if (procedureId === "inserisci") {
      this.setLcd("GUIDA INSERIMENTO", "PREMI TASTO ON");
      this.highlightKey("ON");
    }
  }

  highlightKey(keyName) {
    if (!this.container) return;
    this.container.querySelectorAll(".ats-btn").forEach(btn => {
      btn.classList.remove("guided-glow");
      if (btn.getAttribute("data-key") === keyName) {
        btn.classList.add("guided-glow");
      }
    });
  }

  setLcd(l1, l2) {
    this.line1 = l1;
    this.line2 = l2;
    this.updateLcdDisplay();
  }

  updateLcdDisplay() {
    if (!this.container) return;
    const l1El = this.container.querySelector("#lcdLine1");
    const l2El = this.container.querySelector("#lcdLine2");
    if (l1El) l1El.textContent = this.line1;
    if (l2El) l2El.textContent = this.line2;
  }

  handleKeyPress(key) {
    this.playBeep(1100 + (key.charCodeAt ? key.charCodeAt(0) * 10 : 0), 0.06);

    // Gestione Tasto CLEAR
    if (key === "CLEAR") {
      this.buffer = "";
      this.currentMode = "IDLE";
      this.setLcd(
        this.bypassedZones.length > 0 ? "ZONE ESCLUSE IN QUESTA AREA" : "ALLARMI ASSENTI IN QUESTA AREA",
        "COD. : "
      );
      this.highlightKey(null);
      return;
    }

    // Gestione Tasto MENU*
    if (key === "MENU*" || key === "*") {
      this.currentMode = "PIN_FOR_MENU";
      this.buffer = "";
      this.setLcd("INSERIRE CODICE PER ACCESSO MENU", "COD. : ");
      this.highlightKey("ENTER");
      return;
    }

    // Gestione Tasto OFF (Disinserimento)
    if (key === "OFF") {
      this.currentMode = "PIN_FOR_DISARM";
      this.buffer = "";
      this.setLcd("DISINSERIMENTO SISTEMA", "COD. : ");
      this.highlightKey("ENTER");
      return;
    }

    // Gestione Tasto ON (Inserimento)
    if (key === "ON") {
      this.currentMode = "PIN_FOR_ARM";
      this.buffer = "";
      this.setLcd("INSERIMENTO SISTEMA", "COD. : ");
      this.highlightKey("ENTER");
      return;
    }

    // Gestione Tasti Numerici (0-9)
    if (/^[0-9]$/.test(key)) {
      this.buffer += key;
      if (this.currentMode.startsWith("PIN")) {
        this.setLcd(this.line1, "COD. : " + "*".repeat(this.buffer.length));
      } else if (this.currentMode === "MENU_SELECT") {
        this.setLcd("0-ESCI, ENTER-GIU, *-SU", "MENU : " + this.buffer);
      } else if (this.currentMode === "EXCLUDE_ZONE") {
        this.setLcd("ESCLUSIONE ZONA", "ZONA N. : " + this.buffer);
      } else if (this.currentMode === "INCLUDE_ZONE") {
        this.setLcd("REINCLUDI ZONA", "ZONA N. : " + this.buffer);
      }
      return;
    }

    // Gestione Tasto ENTER
    if (key === "ENTER") {
      this.processEnterKey();
    }
  }

  processEnterKey() {
    if (this.currentMode === "IDLE") {
      // Doppio enter per storico allarmi
      this.currentMode = "ALARM_HISTORY";
      this.setLcd("MEMORIA ALLARMI", "14:22 D2-101 BARRIERA");
      this.playSuccessBeep();
      return;
    }

    if (this.currentMode === "PIN_FOR_MENU") {
      this.currentMode = "MENU_SELECT";
      this.buffer = "";
      this.setLcd("0-ESCI, ENTER-GIU, *-SU", "MENU : ");
      this.playSuccessBeep();
      if (this.guidedProcedure === "escludi") {
        this.setLcd("DIGITA '10' E PREMI ENTER", "MENU : ");
      } else if (this.guidedProcedure === "riabilita") {
        this.setLcd("DIGITA '11' E PREMI ENTER", "MENU : ");
      }
      return;
    }

    if (this.currentMode === "MENU_SELECT") {
      const menuNum = this.buffer;
      this.buffer = "";
      if (menuNum === "10") {
        this.currentMode = "EXCLUDE_ZONE";
        const prefill = this.targetZone ? this.targetZone : "";
        this.setLcd("ESCLUSIONE ZONA", `ZONA N. : ${prefill}`);
        if (prefill) this.buffer = String(prefill);
      } else if (menuNum === "11") {
        this.currentMode = "INCLUDE_ZONE";
        const prefill = this.bypassedZones.length > 0 ? this.bypassedZones[0] : "";
        this.setLcd("ZONE DISABILITATE", `REINCLUDI ZONA : ${prefill}`);
        if (prefill) this.buffer = String(prefill);
      } else {
        this.setLcd("MENU " + menuNum, "PREMERE CLEAR PER USCIRE");
      }
      return;
    }

    if (this.currentMode === "EXCLUDE_ZONE") {
      const zoneNum = parseInt(this.buffer, 10);
      if (!isNaN(zoneNum)) {
        if (!this.bypassedZones.includes(zoneNum)) {
          this.bypassedZones.push(zoneNum);
        }
        this.playSuccessBeep();
        this.setLcd(`ZONA ${zoneNum} ESCLUSA!`, "PREMERE CLEAR PER USCIRE");
        this.highlightKey("CLEAR");
      } else {
        this.playErrorBeep();
      }
      return;
    }

    if (this.currentMode === "INCLUDE_ZONE") {
      const zoneNum = parseInt(this.buffer, 10);
      if (!isNaN(zoneNum)) {
        this.bypassedZones = this.bypassedZones.filter(z => z !== zoneNum);
        this.playSuccessBeep();
        this.setLcd(`ZONA ${zoneNum} REINCLUSA!`, "PREMERE CLEAR PER USCIRE");
        this.highlightKey("CLEAR");
      } else {
        this.playErrorBeep();
      }
      return;
    }

    if (this.currentMode === "PIN_FOR_DISARM") {
      this.currentMode = "IDLE";
      this.playSuccessBeep();
      this.setLcd("IMPIANTO DISINSERITO", "TUTTE LE AREE APERTE");
      return;
    }

    if (this.currentMode === "PIN_FOR_ARM") {
      this.currentMode = "IDLE";
      this.playSuccessBeep();
      this.setLcd("IMPIANTO INSERITO!", "USCITA ENTRO 60s");
      return;
    }
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="ats-physical-keypad">
        <!-- Logo e Modello -->
        <div class="ats-brand-logo">
          <span class="brand">ATS</span>
          <span class="model">ADVISOR MASTER • ATS1110</span>
        </div>

        <!-- Barra LED di Stato -->
        <div class="ats-leds-bar">
          <div class="led-indicator">
            <div class="led-bulb green-on" id="ledMains"></div>
            <span class="led-label">RETE 230V</span>
          </div>
          <div class="led-indicator">
            <div class="led-bulb ${this.bypassedZones.length > 0 ? 'yellow-on' : ''}" id="ledFault"></div>
            <span class="led-label">GUASTO/ESCL</span>
          </div>
          <div class="led-indicator">
            <div class="led-bulb ${this.activeAlarm ? 'red-on' : ''}" id="ledAlarm"></div>
            <span class="led-label">ALLARME</span>
          </div>
          <div class="led-indicator">
            <div class="led-bulb green-on" id="ledArea"></div>
            <span class="led-label">STATO AREE</span>
          </div>
        </div>

        <!-- Schermo LCD Retroilluminato 2x16 -->
        <div class="ats-lcd-display">
          <div class="ats-lcd-line" id="lcdLine1">${this.line1}</div>
          <div class="ats-lcd-line cursor" id="lcdLine2">${this.line2}</div>
        </div>

        <!-- Tastiera in Gomma con Tasti Realistici -->
        <div class="ats-keys-grid">
          <button class="ats-btn btn-action-on" data-key="ON">
            ON<span class="sub">INSERISCI</span>
          </button>
          <button class="ats-btn btn-action-off" data-key="OFF">
            OFF<span class="sub">DISINSERISCI</span>
          </button>
          <button class="ats-btn btn-action-menu" data-key="MENU*">
            MENU*<span class="sub">OPZIONI</span>
          </button>

          <button class="ats-btn" data-key="1">1</button>
          <button class="ats-btn" data-key="2">2</button>
          <button class="ats-btn" data-key="3">3</button>

          <button class="ats-btn" data-key="4">4</button>
          <button class="ats-btn" data-key="5">5</button>
          <button class="ats-btn" data-key="6">6</button>

          <button class="ats-btn" data-key="7">7</button>
          <button class="ats-btn" data-key="8">8</button>
          <button class="ats-btn" data-key="9">9</button>

          <button class="ats-btn" data-key="CLEAR" style="color: #f87171;">
            CLEAR<span class="sub">ANNULLA</span>
          </button>
          <button class="ats-btn" data-key="0">0</button>
          <button class="ats-btn btn-action-enter" data-key="ENTER">
            ENTER<span class="sub">CONFERMA</span>
          </button>
        </div>
      </div>
    `;

    // Attach button listeners
    this.container.querySelectorAll(".ats-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-key");
        btn.classList.add("pressed");
        setTimeout(() => btn.classList.remove("pressed"), 120);
        this.handleKeyPress(key);
      });
    });
  }
}
