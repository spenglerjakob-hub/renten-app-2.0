import { euro } from '../components/Feld';
import type { Vergleich } from './vergleich';

/**
 * WAS DIE VERGLEICHSSEITE SAGT — Zahlen in Worten und der Kernsatz des
 * Ergebnisses, ohne Oberflaeche, damit es sich pruefen laesst.
 */

/* Geschuetztes Leerzeichen und echtes Minus — ueber den Zeichencode, damit die Quelldatei keine unsichtbaren Zeichen traegt. */
const FEST = String.fromCharCode(160);
/** Das echte Minuszeichen — fuer Rechnungen in Erklaertexten */
export const MINUS = String.fromCharCode(8722);

/** Bis zu dieser Laufzeit sucht die Seite den Kipppunkt — zehn Jahre ueber den Regler hinaus. */
export const KIPPPUNKT_BIS = 40;
/** Ab hier nennt die Seite keine Break-even-Rendite mehr, sondern „über 50 %“. */
const BREAK_EVEN_GRENZE = 0.5;

/** Ein Satz in Prozent, aus der Dezimalzahl: 0.055 wird „5,5 %“. */
export function prozentText(anteil: number, stellen = 1): string {
  const zahl = (Number.isFinite(anteil) ? anteil * 100 : 0)
    .toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
  // Ein gerundetes „-0,0“ ist eine Null.
  return `${/^-0(,0+)?$/.test(zahl) ? zahl.slice(1) : zahl.replace('-', MINUS)}${FEST}%`;
}

/** Ein Betrag mit Vorzeichen — fuer Posten, die dazukommen oder abgehen. */
export function euroMitVorzeichen(betrag: number): string {
  const gerundet = Math.round(betrag);
  return `${gerundet >= 0 ? '+' : MINUS}${euro(Math.abs(gerundet))}`;
}

/** „1 Jahr“, „10 Jahre“ */
export const jahreText = (n: number) => `${n}${FEST}${n === 1 ? 'Jahr' : 'Jahre'}`;
/** „bei 1 Jahr“, „bei 10 Jahren“ */
export const jahreDativ = (n: number) => `${n}${FEST}${n === 1 ? 'Jahr' : 'Jahren'}`;

/** Die Break-even-Rendite in Worten; jenseits von 50 % ist die Zahl ohne Aussage. */
export const breakEvenText = (rendite: number, stellen = 1) =>
  (rendite > BREAK_EVEN_GRENZE ? `über 50${FEST}%` : prozentText(rendite, stellen));

export type Sieger = 'depot' | 'bauspar' | 'gleich';

export interface Ergebnis {
  sieger: Sieger;
  siegerText: string;
  breakEven: string;
  /** „10 Jahren“ — fuer den Satz „bei … bis zur Verwendung“ */
  jahre: string;
  vorsprungEtikett: string;
  vorsprung: string;
  vorsprungZusatz: string;
  /** Der Vorsprung fuer die Leiste am oberen Rand — leer bei Gleichstand */
  vorsprungKurz: string;
  kipppunkt: string;
  kipppunktZusatz: string;
}

/** Wer liegt vorn? Unter 50 Cent Unterschied gilt als gleichauf. */
export function siegerVon(v: Vergleich): Sieger {
  if (Math.abs(v.vorsprungDepot) < 0.5) return 'gleich';
  return v.vorsprungDepot > 0 ? 'depot' : 'bauspar';
}

/**
 * Das Ergebnis in Worten.
 * `kipppunkt`: die erste Laufzeit, ab der das Depot vorn liegt — 1 heisst
 * „von Anfang an“, null „bis zur Suchgrenze nie“.
 */
export function ergebnisTexte(v: Vergleich, breakEven: number, kipppunkt: number | null, jahre: number): Ergebnis {
  const sieger = siegerVon(v);
  const netto = prozentText(v.renditeNetto);
  const betrag = euro(Math.abs(v.vorsprungDepot));
  return {
    sieger,
    siegerText: sieger === 'gleich' ? 'Gleichstand' : sieger === 'depot' ? 'Depot vorn' : 'Bausparvertrag vorn',
    breakEven: breakEvenText(breakEven),
    jahre: jahreDativ(jahre),
    vorsprungEtikett: `Vorsprung bei ${netto} Depotrendite nach Kosten`,
    vorsprung: betrag,
    vorsprungZusatz: sieger === 'gleich' ? 'beide gleichauf' : sieger === 'depot' ? 'für das Depot' : 'für den Bausparvertrag',
    vorsprungKurz: sieger === 'gleich' ? '' : `+${betrag}`,
    ...(kipppunkt === 1
      ? { kipppunkt: 'sofort', kipppunktZusatz: 'Depot bei jeder Laufzeit vorn' }
      : kipppunkt === null
        ? { kipppunkt: 'keiner', kipppunktZusatz: `Bausparvertrag bis ${KIPPPUNKT_BIS} Jahre vorn` }
        : { kipppunkt: `ab ${jahreDativ(kipppunkt)}`, kipppunktZusatz: `liegt das Depot bei ${netto} nach Kosten vorn` }),
  };
}
