/**
 * GUIDA TECNICA OPERATIVA CENTRALE CENTRALE ATS
 * Trascrizione fedele e sintesi operativa per reperibilità notturna
 * Sistema: ATS2000 / ATS3000 / ATS4000
 */

const ATS_MANUAL_SECTIONS = [
  {
    id: "esclusione-zona",
    title: "1. Come Escludere una Zona (Menu 10)",
    shortDesc: "Procedura per isolare un sensore o una baia in allarme continuo o difettoso senza disattivare il resto del magazzino.",
    urgency: "high",
    steps: [
      {
        step: 1,
        title: "Avvio menu",
        action: "Premere il tasto MENU*",
        lcdScreen: "INSERIRE CODICE PER ACCESSO MENU\nCOD. : ",
        tip: "La tastiera emette un segnale acustico e attende il codice operatore."
      },
      {
        step: 2,
        title: "Inserimento Codice PIN",
        action: "Digitare il proprio Codice PIN (da 4 a 10 cifre) e premere ENTER",
        lcdScreen: "0-ESCI, ENTER-GIU, *-SU\n0-ESCI, MENU : ",
        tip: "Se si sbaglia cifra, premere CLEAR per cancellare o attendere 15 secondi."
      },
      {
        step: 3,
        title: "Selezione Menu 10",
        action: "Digitare 10 e premere ENTER",
        lcdScreen: "ESCLUSIONE ZONA\nZONA N. : ",
        tip: "Sul display compare 'ESCLUSIONE ZONA' oppure la lista delle zone aperte."
      },
      {
        step: 4,
        title: "Inserimento Numero Zona / Sensore",
        action: "Digitare il numero del sensore da escludere (es. 101, 167, 49) e premere ENTER",
        lcdScreen: "ZONA ESCLUSA :\n[N. ZONA] NOME SENSORE",
        tip: "La centrale conferma l'esclusione della zona prescelta."
      },
      {
        step: 5,
        title: "Conferma ed Uscita",
        action: "Premere ENTER, quindi premere CLEAR per uscire",
        lcdScreen: "ALLARMI ASSENTI IN QUESTA AREA\nZONE ESCLUSE IN QUESTA AREA",
        tip: "Il display mostrerà la dicitura 'ZONE ESCLUSE'. Ora il sistema è pronto e protetto per tutte le altre zone!"
      }
    ],
    handwrittenNotes: "Nota dal manuale: se un sensore perimetrale o barriera continua a suonare per vento o condensa, escludere tempestivamente per evitare chiamate ripetute della vigilanza."
  },
  {
    id: "abilitazione-zona",
    title: "2. Come Riabilitare / Includere una Zona (Menu 11)",
    shortDesc: "Procedura per ripristinare e re-includere un sensore precedentemente escluso una volta risolto il problema.",
    urgency: "medium",
    steps: [
      {
        step: 1,
        title: "Avvio menu",
        action: "Premere il tasto MENU*",
        lcdScreen: "INSERIRE CODICE PER ACCESSO MENU\nCOD. : ",
        tip: "Stessa sequenza iniziale dell'esclusione."
      },
      {
        step: 2,
        title: "Inserimento Codice PIN",
        action: "Digitare il Codice PIN e premere ENTER",
        lcdScreen: "0-ESCI, ENTER-GIU, *-SU\n0-ESCI, MENU : ",
        tip: "Accesso alle opzioni autorizzate."
      },
      {
        step: 3,
        title: "Selezione Menu 11",
        action: "Digitare 11 e premere ENTER",
        lcdScreen: "ZONE DISABILITATE\nREINCLUDI ZONA N. : ",
        tip: "Verrà mostrata la lista delle zone attualmente escluse."
      },
      {
        step: 4,
        title: "Selezione Zona da Riabilitare",
        action: "Digitare il numero della zona e premere ENTER",
        lcdScreen: "ZONA INCLUSA :\n[N. ZONA] NOME SENSORE",
        tip: "Il sensore torna operativo nella normale catena di allarme."
      },
      {
        step: 5,
        title: "Uscita dal menu",
        action: "Premere ENTER, poi premere CLEAR",
        lcdScreen: "ALLARMI ASSENTI IN QUESTA AREA\nCOD. : ",
        tip: "Verificare che la scritta 'ZONE ESCLUSE' sia scomparsa dal display."
      }
    ],
    handwrittenNotes: "Note manoscritte sul manuale Magazzino: codici frequenti annotati '76', '125', '104' (barriere alte e basse)."
  },
  {
    id: "disinserimento-allarme",
    title: "3. Disinserimento Impianto in Caso di Allarme",
    shortDesc: "Come tacitazione della sirena e disinserimento aree quando si arriva sul posto dopo una chiamata.",
    urgency: "high",
    steps: [
      {
        step: 1,
        title: "Pressione Tasto OFF",
        action: "Premere il tasto OFF sulla tastiera",
        lcdScreen: "ALLARMI PRESENTI IN QUESTA AREA\nCOD. : ",
        tip: "Il LED dell'area interessata lampeggerà velocemente in rosso."
      },
      {
        step: 2,
        title: "Digitazione PIN",
        action: "Immettere il proprio codice PIN e premere ENTER",
        lcdScreen: "0-TUTTO, 1-UFFICIO, 2-MAGAZZINO\nSPEC. AREA : ",
        tip: "La sirena viene immediatamente tacitata."
      },
      {
        step: 3,
        title: "Selezione Aree",
        action: "Premere 0 per disinserire tutte le aree oppure il numero della singola area da disinserire",
        lcdScreen: "AREA DISINSERITA\nPREMERE CLEAR",
        tip: "Premere ENTER per confermare la selezione."
      },
      {
        step: 4,
        title: "Ripristino",
        action: "Premere CLEAR",
        lcdScreen: "ALLARMI ASSENTI IN QUESTA AREA\nCOD. : ",
        tip: "Verificare sul registro eventi quale sensore ha innescato l'allarme."
      }
    ],
    handwrittenNotes: "In caso di allarme confermato, non entrare mai da soli prima dell'arrivo della pattuglia di vigilanza."
  },
  {
    id: "inserimento-sistema",
    title: "4. Inserimento Impianto a Fine Intervento / Uscita",
    shortDesc: "Procedura per riarmare il magazzino e verificare che non vi siano porte o baie rimaste aperte.",
    urgency: "medium",
    steps: [
      {
        step: 1,
        title: "Premere Tasto ON",
        action: "Premere il tasto ON sulla tastiera",
        lcdScreen: "INSERIMENTO SISTEMA\nCODICE : ",
        tip: "Verificare che i LED di colore verde indichino che tutte le zone sono chiuse."
      },
      {
        step: 2,
        title: "Digitare Codice PIN",
        action: "Immettere il proprio codice PIN e premere ENTER",
        lcdScreen: "0-TUTTO, 1-UFFICI, 2-MAGAZZINO\nSPEC. AREA : ",
        tip: "Se una porta/baia è aperta, la tastiera emette 7 segnali acustici rapidi e visualizza il numero della zona aperta!"
      },
      {
        step: 3,
        title: "Conferma Inserimento",
        action: "Premere 0 (Tutte) e premere ENTER",
        lcdScreen: "INSERIMENTO ATTIVO\nUSCIRE ENTRO 60 SECONDI",
        tip: "Parte il segnale acustico intermittente del tempo di uscita. Uscire e chiudere la porta."
      }
    ],
    handwrittenNotes: "Se compare 'ZONA APERTA', consultare la mappa interattiva col numero indicato, recarsi alla baia/porta e richiuderla correttamente prima di riprovare l'inserimento."
  },
  {
    id: "storico-allarmi",
    title: "5. Consultazione Storico Allarmi Recenti",
    shortDesc: "Come capire quale sensore ha fatto scattare l'allarme prima dell'arrivo del reperibile.",
    urgency: "low",
    steps: [
      {
        step: 1,
        title: "Doppio Invio",
        action: "Premere due volte il tasto ENTER dalla schermata iniziale",
        lcdScreen: "ALLARME RECENTE :\n[ORA] [DATA] [ZONA] NOME",
        tip: "Mostra l'ultimo evento memorizzato con data, ora e numero sensore esatto."
      },
      {
        step: 2,
        title: "Scorrimento Eventi",
        action: "Premere il tasto NEXT (o tasto 1) per scorrere gli allarmi precedenti",
        lcdScreen: "EVENTO PRECEDENTE :\n[ORA] [DATA] [ZONA] NOME",
        tip: "Permette di verificare se ci sono stati scatti a cascata su più sensori lungo la parete."
      },
      {
        step: 3,
        title: "Uscita",
        action: "Premere ENTER o CLEAR per tornare alla schermata standard",
        lcdScreen: "ALLARMI ASSENTI IN QUESTA AREA\nCOD. : ",
        tip: "Memorizzare o segnare il numero di sensore nell'apposito Registro Interventi."
      }
    ],
    handwrittenNotes: "Annotare sempre l'orario e il sensore scattato per poter confrontare le registrazioni dell'impianto TVCC."
  }
];

const ATS_KEYPAD_INFO = {
  model: "Advisor Master ATS1110 / ATS1115 Keypad",
  leds: [
    { name: "Alimentazione (Mains)", color: "green", desc: "Acceso fisso quando la rete 230V è presente. Lampeggia in mancanza rete (batteria attiva)." },
    { name: "Guasto (Fault)", color: "yellow", desc: "Acceso in presenza di anomalia (fusibile, linea telefonica, tamper, guasto sensore)." },
    { name: "Allarme (Alarm)", color: "red", desc: "Lampeggia in allarme attivo, acceso fisso dopo la tacitazione per memoria allarme." },
    { name: "Aree 1-8", color: "red/green", desc: "Verde = Area disinserita. Rosso = Area inserita e protetta." }
  ],
  specialKeys: [
    { key: "MENU*", desc: "Accede al menu opzioni di configurazione ed esclusione (Menu 10/11)." },
    { key: "ON", desc: "Avvia l'inserimento dell'impianto / funge da tasto NEXT nei menu." },
    { key: "OFF", desc: "Disinserisce l'impianto e tacita gli allarmi." },
    { key: "ENTER", desc: "Conferma l'operazione, scorre in avanti o visualizza memoria allarmi." },
    { key: "CLEAR", desc: "Esce dal menu corrente, corregge un errore o annulla l'operazione." }
  ]
};
