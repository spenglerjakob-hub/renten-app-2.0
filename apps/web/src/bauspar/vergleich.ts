import type { AvdParameter } from '@renten/engine';

/**
 * BAUSPARVERTRAG ODER ALTERSVORSORGEDEPOT — der Rechenkern der Vergleichsseite.
 *
 * Beide Vertraege sind ab 2027 gleich gefoerdert: derselbe Eigenbeitrag,
 * dieselbe Zulage. Der Altersvorsorge-Bausparvertrag (Eigenheimrente) bringt
 * wenig Zins, dafuer ein guenstiges Darlehen; das Depot bringt Rendite und
 * schwankt. Die Frage der Seite: Welche Depotrendite ist noetig, damit das
 * Depot den Bausparvertrag SAMT Darlehensvorteil einholt — und ab welcher
 * Laufzeit kippt der Vergleich?
 *
 * Verglichen wird der Wert am Tag der Verwendung fuers Eigenheim, nach der
 * spaeteren Steuer aufs Wohnfoerderkonto (Barwert), beim Bausparvertrag
 * zuzueglich des Barwerts der ersparten Darlehenszinsen.
 *
 * WAS DAS MODELL NICHT KENNT, steht auf der Seite unter „So rechnet das
 * Modell“: Kontogebuehren, Beitraege nach der Entnahme, den Fall ohne
 * Immobilienkauf und eine spaetere Zuteilung. Der Sonderausgabenabzug ist in
 * beiden Wegen gleich und bleibt deshalb aussen vor.
 *
 * Alle Saetze als Dezimalzahl (0.05 = 5 %), Betraege in Euro. Die Saetze der
 * Zulage kommen aus dem Rechtsstand (`AvdParameter`) — dieselben Zahlen wie
 * auf der Seite zum Altersvorsorgedepot, eine Quelle.
 */

/** Beginn der Auszahlungsphase, wenn nichts anderes vereinbart ist. */
export const RENTENBEGINN = 67;
/** Abzinsung der spaeteren Steuer auf den Tag der Entnahme. */
export const KALKULATIONSZINS = 0.02;
/** Die Steuer aufs Wohnfoerderkonto verteilt sich auf so viele Jahresraten. */
export const STEUER_RATEN = 5;

export interface Annahmen {
  /** Eigenbeitrag im Jahr */
  eigenbeitrag: number;
  /** Kinder, fuer die es ueber die ganze Laufzeit Kinderzulage gibt */
  kinder: number;
  /** Alter heute — bestimmt, wie weit die Steuer in der Zukunft liegt, und den Einstiegsbonus */
  alter: number;
  /** Jahre bis zur Verwendung fuers Eigenheim */
  jahre: number;
  /** Depotrendite vor Kosten */
  rendite: number;
  /** Laufende Kosten des Depots im Jahr */
  kosten: number;
  /** Kurseinbruch kurz vor der Entnahme — Stresstest */
  kurseinbruch: number;
  guthabenzins: number;
  /** Abschlussgebuehr als Anteil der Bausparsumme */
  abschlussgebuehr: number;
  /** Anteil der Bausparsumme, der bei Zuteilung angespart ist */
  ansparquote: number;
  /** Sollzins des Bauspardarlehens */
  darlehenszins: number;
  /** Laufzeit des Bauspardarlehens in Jahren */
  darlehenJahre: number;
  /** Bauzins am Markt bei Zuteilung */
  marktzins: number;
  /** Steuersatz im Ruhestand */
  steuersatz: number;
}

export interface Weg {
  eigen: number;
  zulagen: number;
  /** Zinsen und Ertraege — beim Depot nach Kosten und nach dem Kurseinbruch */
  ertrag: number;
  /** Kapital am Tag der Verwendung */
  kapital: number;
  /** Steuer im Ruhestand, abgezinst auf den Tag der Verwendung */
  steuer: number;
  /** Der Wert, der verglichen wird */
  gesamt: number;
}

export interface BausparWeg extends Weg {
  /** Abschlussgebuehr samt der Zinsen, die auf sie entgangen sind */
  gebuehr: number;
  /** Die Abschlussgebuehr selbst: ihr Satz mal die Bausparsumme */
  abschlussgebuehr: number;
  /** Die Zinsen, die das Guthaben ohne die Gebuehr bis zur Verwendung gebracht haette */
  zinsverlust: number;
  bausparsumme: number;
  darlehen: number;
  /** Monatsrate des Bauspardarlehens */
  rate: number;
  /** So viel Darlehen gaebe es am Markt fuer dieselbe Monatsrate und Laufzeit */
  darlehenAmMarkt: number;
  /** Monatsrate eines Marktdarlehens gleicher Hoehe und Laufzeit */
  rateAmMarkt: number;
  /** Barwert der ersparten Zinsen gegenueber einem Marktdarlehen */
  zinsvorteil: number;
}

export interface Vergleich {
  bauspar: BausparWeg;
  depot: Weg;
  /** Depot minus Bausparvertrag — positiv: Depot vorn */
  vorsprungDepot: number;
  /** Die Depotrendite nach Kosten, mit der gerechnet wurde */
  renditeNetto: number;
}

/**
 * Die Zulage eines Sparjahres. `sparjahr` zaehlt ab 1 — nur im ersten gibt es
 * den Einstiegsbonus. Unter dem Mindesteigenbeitrag entfaellt die Foerderung
 * ganz, nicht anteilig.
 */
export function zulage(eigenbeitrag: number, kinder: number, alter: number, sparjahr: number, p: AvdParameter): number {
  if (eigenbeitrag < p.mindesteigenbeitragJahr) return 0;
  const grund = p.stufe1Satz * Math.min(eigenbeitrag, p.stufe1Grenze)
    + p.stufe2Satz * Math.max(0, Math.min(eigenbeitrag, p.stufe2Grenze) - p.stufe1Grenze);
  const kind = kinder * Math.min(p.kinderzulage, eigenbeitrag);
  const bonus = sparjahr === 1 && alter < p.berufseinsteigerAlterMax ? p.berufseinsteigerbonus : 0;
  return grund + kind + bonus;
}

/** Endwert eines Sparplans: der Eigenbeitrag monatlich nachschuessig, die Zulage zum Jahresende. */
export function endwert(a: Pick<Annahmen, 'eigenbeitrag' | 'kinder' | 'alter'>, jahre: number, zins: number, p: AvdParameter) {
  const monat = Math.pow(1 + zins, 1 / 12) - 1;
  const monate = 12 * jahre;
  const faktor = Math.abs(monat) < 1e-10 ? monate : (Math.pow(1 + monat, monate) - 1) / monat;
  let wert = (a.eigenbeitrag / 12) * faktor;
  let zulagen = 0;
  for (let t = 1; t <= jahre; t++) {
    const z = zulage(a.eigenbeitrag, a.kinder, a.alter, t, p);
    zulagen += z;
    wert += z * Math.pow(1 + zins, jahre - t);
  }
  return { wert, eigen: a.eigenbeitrag * jahre, zulagen };
}

/**
 * Barwertvorteil eines Bauspardarlehens gegenueber einem Marktdarlehen
 * gleicher Hoehe und Laufzeit, abgezinst mit dem Marktzins. Liegt der
 * Marktzins unter dem Sollzins des Bauspardarlehens, zaehlt der Vorteil null.
 */
export function zinsvorteil(darlehen: number, sollzins: number, marktzins: number, jahre: number) {
  const monate = 12 * jahre;
  const jB = sollzins / 12;
  const jM = marktzins / 12;
  const rate = jB === 0 ? darlehen / monate : (darlehen * jB) / (1 - Math.pow(1 + jB, -monate));
  // Was die Raten des Bauspardarlehens am Markt wert sind: so viel Darlehen gaebe es dort fuer dieselbe Rate.
  const barwert = jM === 0 ? rate * monate : (rate * (1 - Math.pow(1 + jM, -monate))) / jM;
  // Zum Vergleich in den Erklaertexten: die Rate, die ein Marktdarlehen gleicher Hoehe kostete.
  const rateMarkt = jM === 0 ? darlehen / monate : (darlehen * jM) / (1 - Math.pow(1 + jM, -monate));
  return { rate, rateMarkt, barwert, vorteil: Math.max(0, darlehen - barwert) };
}

/**
 * Die Steuer aufs Wohnfoerderkonto als Anteil am entnommenen Kapital: fuenf
 * Jahresraten ab dem Jahr nach Rentenbeginn, abgezinst auf den Tag der Entnahme.
 */
export function steuerFaktor(steuersatz: number, alter: number, jahre: number): number {
  const bisRente = Math.max(0, RENTENBEGINN - alter - jahre);
  let barwert = 0;
  for (let k = 1; k <= STEUER_RATEN; k++) barwert += Math.pow(1 + KALKULATIONSZINS, -(bisRente + k));
  return (steuersatz * barwert) / STEUER_RATEN;
}

/**
 * Dieselbe Steuer in Zahlen zum Nachrechnen: was auf das entnommene Kapital
 * insgesamt anfaellt, die einzelne Jahresrate und wann die erste und die
 * letzte faellig sind — in Jahren ab der Entnahme.
 */
export function steuerRaten(kapital: number, steuersatz: number, alter: number, jahre: number) {
  const bisRente = Math.max(0, RENTENBEGINN - alter - jahre);
  const nominal = kapital * steuersatz;
  return {
    nominal,
    rate: nominal / STEUER_RATEN,
    ersteNachJahren: bisRente + 1,
    letzteNachJahren: bisRente + STEUER_RATEN,
    barwert: kapital * steuerFaktor(steuersatz, alter, jahre),
  };
}

/**
 * Beide Wege nebeneinander. Ohne `renditeNetto` rechnet das Depot mit der
 * angenommenen Rendite abzueglich der Kosten.
 */
export function vergleiche(a: Annahmen, p: AvdParameter, renditeNetto?: number): Vergleich {
  const netto = renditeNetto === undefined ? a.rendite - a.kosten : renditeNetto;
  const steuer = steuerFaktor(a.steuersatz, a.alter, a.jahre);

  /*
    DIE BAUSPARSUMME ist so gewaehlt, dass das Guthaben am Tag der Verwendung
    genau die Ansparquote erreicht. Die Abschlussgebuehr haengt an der
    Bausparsumme und geht von den ersten Einzahlungen ab — bis zur Zuteilung
    fehlen also die Gebuehr und ihre Zinsen: Kapital = Sparplan − Gebuehr × (1+i)^n,
    mit Gebuehr = Satz × Kapital / Quote. Nach dem Kapital aufgeloest.
  */
  const sparplanB = endwert(a, a.jahre, a.guthabenzins, p);
  const aufgezinst = Math.pow(1 + a.guthabenzins, a.jahre);
  const kapitalB = sparplanB.wert / (1 + (a.abschlussgebuehr * aufgezinst) / a.ansparquote);
  const bausparsumme = kapitalB / a.ansparquote;
  const darlehen = bausparsumme - kapitalB;
  const zv = zinsvorteil(darlehen, a.darlehenszins, a.marktzins, a.darlehenJahre);
  const bauspar: BausparWeg = {
    eigen: sparplanB.eigen,
    zulagen: sparplanB.zulagen,
    ertrag: sparplanB.wert - sparplanB.eigen - sparplanB.zulagen,
    gebuehr: sparplanB.wert - kapitalB,
    abschlussgebuehr: a.abschlussgebuehr * bausparsumme,
    zinsverlust: sparplanB.wert - kapitalB - a.abschlussgebuehr * bausparsumme,
    kapital: kapitalB,
    steuer: kapitalB * steuer,
    bausparsumme,
    darlehen,
    rate: zv.rate,
    darlehenAmMarkt: zv.barwert,
    rateAmMarkt: zv.rateMarkt,
    zinsvorteil: zv.vorteil,
    gesamt: kapitalB * (1 - steuer) + zv.vorteil,
  };

  const sparplanD = endwert(a, a.jahre, netto, p);
  const kapitalD = sparplanD.wert * (1 - a.kurseinbruch);
  const depot: Weg = {
    eigen: sparplanD.eigen,
    zulagen: sparplanD.zulagen,
    ertrag: kapitalD - sparplanD.eigen - sparplanD.zulagen,
    kapital: kapitalD,
    steuer: kapitalD * steuer,
    gesamt: kapitalD * (1 - steuer),
  };

  return { bauspar, depot, vorsprungDepot: depot.gesamt - bauspar.gesamt, renditeNetto: netto };
}

/**
 * Die Depotrendite NACH Kosten, bei der beide Wege gleich viel wert sind —
 * per Intervallhalbierung. Der Wert des Depots steigt mit der Rendite, der
 * des Bausparvertrags haengt nicht an ihr.
 */
export function breakEven(a: Annahmen, p: AvdParameter): number {
  const ziel = vergleiche(a, p, 0).bauspar.gesamt;
  let unten = -0.9;
  let oben = 3;
  for (let i = 0; i < 60; i++) {
    const mitte = (unten + oben) / 2;
    if (vergleiche(a, p, mitte).depot.gesamt < ziel) unten = mitte; else oben = mitte;
  }
  return (unten + oben) / 2;
}

export interface LaufzeitZeile {
  jahre: number;
  /** Break-even-Rendite nach Kosten bei dieser Laufzeit */
  breakEven: number;
  bauspar: number;
  depot: number;
  vorsprungDepot: number;
}

/** Je Laufzeit von 1 bis `maxJahre`: die Break-even-Rendite und beide Werte bei der angenommenen Rendite. */
export function laufzeiten(a: Annahmen, p: AvdParameter, maxJahre: number): LaufzeitZeile[] {
  const zeilen: LaufzeitZeile[] = [];
  for (let jahre = 1; jahre <= maxJahre; jahre++) {
    const fall = { ...a, jahre };
    const v = vergleiche(fall, p);
    zeilen.push({
      jahre, breakEven: breakEven(fall, p),
      bauspar: v.bauspar.gesamt, depot: v.depot.gesamt, vorsprungDepot: v.vorsprungDepot,
    });
  }
  return zeilen;
}

/** Die erste Laufzeit, ab der das Depot bei der angenommenen Rendite vorn liegt — oder null, wenn bis `maxJahre` nie. */
export function kipppunkt(a: Annahmen, p: AvdParameter, maxJahre: number): number | null {
  for (let jahre = 1; jahre <= maxJahre; jahre++) {
    if (vergleiche({ ...a, jahre }, p).vorsprungDepot >= 0) return jahre;
  }
  return null;
}
