import type { Annahmen } from './vergleich';

/**
 * DIE REGLER DER VERGLEICHSSEITE — Spanne, Schritt und Vorgabe je Annahme.
 *
 * Die Werte stehen so, wie sie am Regler stehen: Saetze in PROZENT (6 = 6 %),
 * Betraege in Euro, Laufzeiten in Jahren. So bleibt ein Schritt von 0,05 ein
 * sauberes 0,05 und wird nicht zu 0,0005000000000000001; erst `annahmenAus`
 * rechnet in die Dezimalzahlen des Rechenkerns um.
 */
export interface ReglerSpanne {
  min: number;
  max: number;
  schritt: number;
  vorgabe: number;
}

export const REGLER = {
  jahre: { min: 1, max: 30, schritt: 1, vorgabe: 10 },
  rendite: { min: 0, max: 10, schritt: 0.1, vorgabe: 6 },
  // 120 € ist der Mindesteigenbeitrag, 6.840 € der hoechste Beitrag eines Jahres (570 € im Monat).
  eigenbeitrag: { min: 120, max: 6840, schritt: 60, vorgabe: 1800 },
  kinder: { min: 0, max: 5, schritt: 1, vorgabe: 0 },
  alter: { min: 18, max: 60, schritt: 1, vorgabe: 35 },
  guthabenzins: { min: 0, max: 3, schritt: 0.05, vorgabe: 0.5 },
  abschlussgebuehr: { min: 0, max: 2, schritt: 0.1, vorgabe: 1 },
  ansparquote: { min: 30, max: 60, schritt: 5, vorgabe: 40 },
  darlehenszins: { min: 0.5, max: 6, schritt: 0.05, vorgabe: 2.5 },
  darlehenJahre: { min: 5, max: 20, schritt: 1, vorgabe: 10 },
  kosten: { min: 0, max: 2, schritt: 0.05, vorgabe: 0.5 },
  kurseinbruch: { min: 0, max: 50, schritt: 1, vorgabe: 0 },
  marktzins: { min: 0.5, max: 8, schritt: 0.05, vorgabe: 4 },
  steuersatz: { min: 0, max: 42, schritt: 1, vorgabe: 20 },
} as const satisfies Record<string, ReglerSpanne>;

export type ReglerId = keyof typeof REGLER;
export type Eingaben = Record<ReglerId, number>;

export const REGLER_IDS = Object.keys(REGLER) as ReglerId[];

/** Die Annahmen, mit denen die Seite beginnt und zu denen „Zurücksetzen“ zurueckkehrt. */
export const VORGABE: Eingaben = Object.fromEntries(
  REGLER_IDS.map((id) => [id, REGLER[id].vorgabe]),
) as Eingaben;

const nachkommastellen = (schritt: number) => (String(schritt).split('.')[1] ?? '').length;

/**
 * Ein Wert auf dem Raster des Reglers: in die Spanne geholt, auf den Schritt
 * gerundet (vom unteren Ende aus gezaehlt, wie der Regler des Browsers) und
 * von Rechenrauschen befreit — 0,1 + 0,2 ergaebe sonst 0,30000000000000004.
 */
export function aufSchritt(id: ReglerId, wert: number): number {
  const { min, max, schritt, vorgabe } = REGLER[id];
  if (!Number.isFinite(wert)) return vorgabe;
  const gerastert = min + Math.round((wert - min) / schritt) * schritt;
  return Number(Math.min(max, Math.max(min, gerastert)).toFixed(nachkommastellen(schritt)));
}

/** Einen Schritt hoch oder runter — fuer die Knoepfe neben dem Regler. */
export function schrittweise(id: ReglerId, wert: number, richtung: 1 | -1): number {
  return aufSchritt(id, wert + richtung * REGLER[id].schritt);
}

/** Die Eingaben der Regler als Annahmen des Rechenkerns: Prozent werden Dezimalzahlen. */
export function annahmenAus(e: Eingaben): Annahmen {
  return {
    eigenbeitrag: e.eigenbeitrag,
    kinder: e.kinder,
    alter: e.alter,
    jahre: e.jahre,
    rendite: e.rendite / 100,
    kosten: e.kosten / 100,
    kurseinbruch: e.kurseinbruch / 100,
    guthabenzins: e.guthabenzins / 100,
    abschlussgebuehr: e.abschlussgebuehr / 100,
    ansparquote: e.ansparquote / 100,
    darlehenszins: e.darlehenszins / 100,
    darlehenJahre: e.darlehenJahre,
    marktzins: e.marktzins / 100,
    steuersatz: e.steuersatz / 100,
  };
}
