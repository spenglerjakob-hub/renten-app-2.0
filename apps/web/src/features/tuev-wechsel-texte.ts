import type { Kennzahlen } from '@renten/engine';
import { euro, euroGenau, prozent } from '../components/Feld';
import { LOESUNG_KURZ, laufzeitText, type TuevPosition } from './tuev-berechnung';

/**
 * BISHER, KUENFTIG UND DER NEUE VERTRAG — die Zeilen und Saetze dazu, einmal
 * fuer Bildschirm (`TuevWechsel.tsx`) und Gutachten (`druck/TuevBogen.tsx`).
 *
 * Hier wird nichts gerechnet: Die Zahlen kommen aus `tuevPositionen`. Zwei
 * Stellen, die dieselbe Tabelle je fuer sich zusammensetzen, zeigten frueher
 * oder spaeter verschiedene Zeilen.
 *
 * Ohne Anrede geschrieben — die Saetze stehen im Rechner (Du) und koennen so
 * auch dort stehen, wo gesiezt wird.
 */

/** Eine Zeile einer Gegenueberstellung mit zwei Spalten; `stark` nennt die bessere. */
export interface VergleichsZeile {
  text: string;
  links: string;
  rechts: string;
  stark?: 'links' | 'rechts';
}

const ohneGeld = (k: Kennzahlen) => k.summeEinzahlung < 0.005;

const hebelText = (k: Kennzahlen) => (ohneGeld(k) ? '—'
  : `${k.nettoHebel.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ×`);

/** Ohne Einzahlung oder ohne Auszahlung gibt es keinen Zinssatz, der die Reihe aufgehen laesst. */
const renditeText = (k: Kennzahlen) => (ohneGeld(k) || k.summeAuszahlung <= 0 ? '—' : prozent(k.rendite, 2));

const jeMonat = (betrag: number) => `${euro(betrag)} / Mon.`;

const besser = (links: number, rechts: number): VergleichsZeile['stark'] => (
  Math.abs(links - rechts) < 0.005 ? undefined : links > rechts ? 'links' : 'rechts'
);

/**
 * „Bisher eingezahlt (10 Jahre): 18.149 € — im Schnitt 151,24 € im Monat."
 * Mit Anfangsbeitrag dazu, welche Steigerung im Jahr daraus folgt. Null,
 * solange noch nichts geflossen ist.
 */
export function bisherText(pos: TuevPosition): string | null {
  const t = pos.ergebnis.teilung;
  if (!t || t.bisher.monate <= 0) return null;
  const steigerung = t.dynamikBisher !== null
    ? `, das sind ${prozent(t.dynamikBisher, 1)} ${t.dynamikBisher >= 0 ? 'Erhöhung' : 'Veränderung'} im Jahr`
    : '';
  return `Bisher eingezahlt (${laufzeitText(t.bisher.monate)}): ${euro(t.bisher.beitragSumme)} — im Schnitt `
    + `${euroGenau(t.beitragSchnittMonat)} im Monat${steigerung}.`;
}

/** Kopf der Tabelle „bisher und künftig". */
export const BISHER_KUENFTIG_KOPF = ['Bisher', 'Künftig'] as const;

/** Das schon Gezahlte gegen die beitragsfreie Leistung, das Kuenftige gegen das, was es mehr bringt. */
export function bisherKuenftigZeilen(pos: TuevPosition): VergleichsZeile[] {
  const b = pos.beitragsfrei;
  if (!b) return [];
  const r = pos.ergebnis;
  const kapital = pos.istKapital;
  return [
    { text: 'Eingezahlt (netto)', links: euro(b.bisher.summeEinzahlung), rechts: euro(b.kuenftig.summeEinzahlung) },
    kapital
      ? { text: 'Dafür netto', links: euro(b.nettoKapital), rechts: euro(r.nettoKapital - b.nettoKapital) }
      : { text: 'Dafür netto', links: jeMonat(b.nettoRenteMonat), rechts: jeMonat(r.nettoRenteMonat - b.nettoRenteMonat) },
    ...(kapital ? [] : [{
      text: 'Über die Laufzeit', links: euro(b.bisher.summeAuszahlung), rechts: euro(b.kuenftig.summeAuszahlung),
    }]),
    { text: 'Netto-Hebel', links: hebelText(b.bisher), rechts: hebelText(b.kuenftig) },
    {
      text: 'Nettorendite', links: renditeText(b.bisher), rechts: renditeText(b.kuenftig),
      stark: ohneGeld(b.bisher) || ohneGeld(b.kuenftig) ? undefined : besser(b.bisher.rendite, b.kuenftig.rendite),
    },
  ];
}

/** Der Satz unter der Tabelle: was die beiden Spalten bedeuten. */
export function bisherKuenftigSatz(pos: TuevPosition): string {
  const b = pos.beitragsfrei;
  if (!b) return '';
  const was = pos.istKapital ? 'das beitragsfreie Kapital' : 'die beitragsfreie Rente';
  const mehr = pos.istKapital ? 'mehr Kapital' : 'mehr Rente';
  return `Bisher: was schon gezahlt ist, gegen ${was} — das bleibt, gleich wie es weitergeht. Künftig: was noch `
    + `gezahlt wird, gegen das, was der Vertrag dadurch ${mehr} bringt. An der rechten Spalte misst sich jeder andere Vertrag.`;
}

/** Kopf der Tabelle „weiterzahlen oder neu abschließen". */
export const WECHSEL_KOPF = ['Weiterzahlen', 'Neuer Vertrag'] as const;

/** Wie der neue Vertrag heisst: Anbieter und Tarif, sonst die Art. */
export const neuerVertragName = (pos: TuevPosition) =>
  (pos.wechsel ? pos.wechsel.angaben.name.trim() || LOESUNG_KURZ[pos.wechsel.angaben.loesung] : '');

/** Die kuenftigen Beitraege im alten Vertrag gegen dieselbe Zeit im neuen. */
export function wechselZeilen(pos: TuevPosition): VergleichsZeile[] {
  const b = pos.beitragsfrei;
  const w = pos.wechsel;
  if (!b || !w) return [];
  const r = pos.ergebnis;
  const neu: Kennzahlen = {
    summeEinzahlung: w.neu.summeEinzahlung, summeAuszahlung: w.neu.summeAuszahlung, nettoHebel: w.neu.nettoHebel,
    rendite: w.neu.rendite, echterGewinn: w.neu.echterGewinn, amortisationsJahre: w.neu.amortisationsJahre,
  };
  return [
    { text: 'Netto-Aufwand', links: jeMonat(b.aufwandMonat), rechts: jeMonat(w.neu.echterAufwandMonat) },
    { text: 'Noch einzuzahlen (netto)', links: euro(b.kuenftig.summeEinzahlung), rechts: euro(neu.summeEinzahlung) },
    {
      text: 'Dafür netto',
      links: pos.istKapital ? euro(r.nettoKapital - b.nettoKapital) : jeMonat(r.nettoRenteMonat - b.nettoRenteMonat),
      rechts: jeMonat(w.neu.nettoRenteMonat),
    },
    {
      text: 'Netto-Gewinn', links: euro(b.kuenftig.echterGewinn), rechts: euro(neu.echterGewinn),
      stark: besser(b.kuenftig.echterGewinn, neu.echterGewinn),
    },
    {
      text: 'Nettorendite', links: renditeText(b.kuenftig), rechts: renditeText(neu),
      stark: w.besser === 'gleich' ? undefined : w.besser === 'neu' ? 'rechts' : 'links',
    },
    ...(w.nettoRenteMonat ? [{
      text: 'Rente im Ruhestand (netto)',
      links: jeMonat(w.nettoRenteMonat.weiterzahlen),
      rechts: jeMonat(w.nettoRenteMonat.neu),
      stark: besser(w.nettoRenteMonat.weiterzahlen, w.nettoRenteMonat.neu),
    }] : []),
  ];
}

/**
 * Das Ergebnis des Vergleichs in einem Satz. Gemessen wird an der
 * Nettorendite des KUENFTIGEN Geldes — die Beitraege beider Wege koennen
 * verschieden sein, die Rente allein sagte dann nichts.
 */
export function wechselUrteil(pos: TuevPosition): string {
  const b = pos.beitragsfrei;
  const w = pos.wechsel;
  if (!b || !w) return '';
  const alt = renditeText(b.kuenftig);
  const neu = prozent(w.neu.rendite, 2);
  const kern = w.besser === 'gleich'
    ? `Beide Wege verzinsen das künftige Geld etwa gleich (${neu} im Jahr).`
    : w.besser === 'neu'
      ? `Das künftige Geld bringt im neuen Vertrag mehr: ${neu} im Jahr gegen ${alt} bei Weiterzahlung.`
      : `Weiterzahlen bringt mehr: ${alt} im Jahr auf das künftige Geld gegen ${neu} im neuen Vertrag.`;

  // Was im Ruhestand ankommt — und, wenn der Aufwand deutlich abweicht, um wie viel.
  let rente = '';
  if (w.nettoRenteMonat) {
    const mehr = w.nettoRenteMonat.neu - w.nettoRenteMonat.weiterzahlen;
    const aufwand = w.neu.echterAufwandMonat - b.aufwandMonat;
    const beiAufwand = Math.abs(aufwand) >= Math.max(1, 0.03 * b.aufwandMonat)
      ? ` — bei ${euro(Math.abs(aufwand))} ${aufwand > 0 ? 'mehr' : 'weniger'} Aufwand im Monat`
      : ' — bei etwa gleichem Aufwand';
    rente = Math.abs(mehr) < 0.5
      ? ` Im Ruhestand kommt mit beiden Wegen netto etwa dasselbe an${beiAufwand}.`
      : ` Im Ruhestand kämen mit dem neuen Vertrag netto ${euro(Math.abs(mehr))} im Monat `
        + `${mehr > 0 ? 'mehr' : 'weniger'} an${beiAufwand}.`;
  }
  return kern + rente;
}

/**
 * Was die Rechnung NICHT sieht. Steht unter jedem Vergleich: Die Zahl allein
 * entscheidet einen Wechsel nicht.
 */
export const WECHSEL_VORBEHALT = 'Geprüft ist nur die Rechnung. Ein älterer Vertrag hat oft Zusagen, die es heute '
  + 'nicht mehr gibt — einen höheren Garantiezins, einen festen Rentenfaktor, eine eingeschlossene Absicherung bei '
  + 'Berufsunfähigkeit. Mit der Beitragsfreistellung können sie ganz oder teilweise entfallen; der neue Vertrag hat '
  + 'eigene Abschlusskosten, die in der Rente des Angebots schon stecken sollten. Das steht in den Bedingungen '
  + 'der Verträge, nicht in dieser Rechnung.';
