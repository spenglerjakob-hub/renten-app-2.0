import type { MitarbeiterBav, MitarbeiterVertrag } from '@renten/engine';
import type { FirmenAngebot } from '@renten/schema';
import type { Auftritt } from '../features/auftritt';
import { WEG_NAME, freiStufen, prozentText } from './texte';

/**
 * Die Saetze des Beratungsprotokolls — der Erklaerung auf einer Seite, die der
 * Mitarbeiter unterschreibt.
 *
 * Der Aufbau folgt einem Protokoll aus der Praxis: Der Mitarbeiter bestaetigt
 * die Beratung und die ausgehaendigte Versorgungsordnung, nimmt das Angebot
 * an und erklaert in der Ich-Form, was er umwandelt und was der Arbeitgeber
 * dazugibt — oder er verzichtet. Die Rechnung dahinter steht in den
 * Gespraechsunterlagen.
 *
 * Rein, ohne Oberflaeche: Aus dem Angebot der Firma und dem Ergebnis der
 * Beratung werden Punkte mit Unterpunkten, die `druck.tsx` nur noch setzt.
 * Jedes Modell der Firma bekommt hier seine Saetze; das Muster kannte nur die
 * Staffel mit festen Betraegen.
 */

/** Ein Punkt der Erklaerung mit seinen Unterpunkten. */
export interface ProtokollPunkt {
  text: string;
  unter?: ProtokollPunkt[];
}

/** Die Linie fuer einen Betrag, den jemand von Hand eintraegt. */
export const BETRAG_LEER = '______________\u00a0€';

const betragFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Betraege einer Erklaerung immer mit Cent: „50,00 €“. */
export const betragText = (n: number) => betragFormat.format(Math.round(n * 100) / 100);

type Fall = 'unbestimmt' | 'bestimmt' | 'mein';

/** Der Artikel im Akkusativ — „in eine Direktversicherung“, „in einen Pensionsfonds“. */
const ARTIKEL: Record<Fall, { f: string; m: string }> = {
  unbestimmt: { f: 'eine', m: 'einen' },
  bestimmt: { f: 'die', m: 'den' },
  mein: { f: 'meine', m: 'meinen' },
};

/** Die Art des Vertrags ohne Artikel und Traeger: „Direktversicherung“, „Unterstützungskasse“. */
export const vertragsArt = (weg: MitarbeiterVertrag['weg'], a: FirmenAngebot): string =>
  (weg === 'ukasse' ? 'Unterstützungskasse' : WEG_NAME[a.durchfuehrungsweg]);

/**
 * Der Vertrag im Satz, nach „in“: „eine Direktversicherung bei Muster Leben“.
 * Den Versicherer ohne Artikel — sein Geschlecht kennt die App nicht. Die
 * Unterstuetzungskasse traegt ihren Namen direkt dahinter und ist die des
 * Arbeitgebers: Sie heisst nie „meine“ und mit Namen nie „eine“.
 */
export function vertragImSatz(weg: MitarbeiterVertrag['weg'], a: FirmenAngebot, fall: Fall, mitTraeger = true): string {
  const art = vertragsArt(weg, a);
  if (weg === 'ukasse') {
    const name = mitTraeger ? a.ukasse.trim() : '';
    const artikel = fall === 'mein' || name ? ARTIKEL.bestimmt.f : ARTIKEL[fall].f;
    return name ? `${artikel} ${art} ${name}` : `${artikel} ${art}`;
  }
  const artikel = a.durchfuehrungsweg === 'pensionsfonds' ? ARTIKEL[fall].m : ARTIKEL[fall].f;
  const versicherer = mitTraeger ? a.versicherer.trim() : '';
  return versicherer ? `${artikel} ${art} bei ${versicherer}` : `${artikel} ${art}`;
}

/** Wohin die Umwandlung fliesst: nur beim Matching ganz in die Unterstuetzungskasse. */
export const umwandlungsWeg = (a: FirmenAngebot): MitarbeiterVertrag['weg'] =>
  (a.modell.art === 'matching' && a.modell.weg === 'ukasse' ? 'ukasse' : 'direkt');

/**
 * Wer beraten hat, nach „von“: „Max Beispiel (Muster Finanz GmbH)“. Ohne
 * Auftritt eine Linie zum Eintragen.
 */
export function beratenVon(auftritt: Pick<Auftritt, 'firma' | 'berater'> | null | undefined): string {
  const firma = auftritt?.firma.trim() ?? '';
  const berater = auftritt?.berater.trim() ?? '';
  if (berater && firma) return `${berater} (${firma})`;
  if (berater) return berater;
  return firma ? `der Firma ${firma}` : '__________________________';
}

const FREI_VON_ABGABEN = 'Diese Entgeltumwandlung ist steuer- und sozialversicherungsfrei bis zur Höhe der gesetzlich vorgegebenen Grenzen.';
/** Der Zuschuss der Firma zaehlt auf den gesetzlichen an — und unterschreitet ihn nie (so rechnet `bavMitarbeiter`). */
const ERSETZT_PFLICHT = 'Dieser ersetzt die Verpflichtung des Arbeitgebers nach dem Betriebsrentenstärkungsgesetz (BRSG) und beträgt '
  + 'mindestens den gesetzlichen Zuschuss.';
const UNTER_DER_SCHWELLE = 'Unterhalb dieses Betrags erhalte ich den gesetzlichen Zuschuss des Arbeitgebers.';

const erreicht = (umwandlungMonat: number | null, schwelle: number) => umwandlungMonat === null || umwandlungMonat + 0.005 >= schwelle;

/**
 * Das Angebot der Firma in der Ich-Form — die Punkte vor der eigenen
 * Erklaerung. `umwandlungMonat` ist der gewaehlte Betrag; `null` steht fuer
 * das leere Formular. Wer weniger umwandelt, als die Regel fuer ihren Zuschuss
 * verlangt, liest die Schwelle als Bedingung („Sofern ich mindestens …“) statt
 * als Zusage („Ich werde mindestens …“) — sonst widerspraeche der Punkt dem
 * Betrag darunter.
 */
export function angebotPunkte(a: FirmenAngebot, umwandlungMonat: number | null): ProtokollPunkt[] {
  const m = a.modell;
  const ziel = vertragImSatz(umwandlungsWeg(a), a, 'unbestimmt');
  const irgendeinBetrag: ProtokollPunkt = {
    text: `Ich werde monatlich einen Betrag von meinem Entgelt in ${ziel} wandeln.`,
    unter: [{ text: FREI_VON_ABGABEN }],
  };
  const mindestens = (schwelle: number): ProtokollPunkt => ({
    text: `Ich werde mindestens einen Betrag in Höhe von ${betragText(schwelle)} monatlich von meinem Entgelt in ${ziel} wandeln.`,
    unter: [{ text: FREI_VON_ABGABEN }],
  });
  const anteil = (quote: number, deckelMonat: number): ProtokollPunkt => ({
    text: `Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von ${prozentText(quote)} meines `
      + `Umwandlungsbetrags${deckelMonat > 0 ? `, höchstens ${betragText(deckelMonat)} monatlich` : ''}.`,
    unter: [{ text: ERSETZT_PFLICHT }],
  });
  /** Ein fester Zuschuss ab einer Schwelle: als Zusage, wenn sie erreicht ist oder es keine gibt, sonst als Bedingung. */
  const fest = (schwelle: number, betragMonat: number): ProtokollPunkt[] => {
    if (schwelle > 0 && !erreicht(umwandlungMonat, schwelle)) {
      return [irgendeinBetrag, {
        text: `Sofern ich mindestens ${betragText(schwelle)} monatlich von meinem Entgelt wandle, erhalte ich in diesen Vertrag einen `
          + `Zuschuss des Arbeitgebers in Höhe von ${betragText(betragMonat)} monatlich.`,
        unter: [{ text: ERSETZT_PFLICHT }, { text: UNTER_DER_SCHWELLE }],
      }];
    }
    return [schwelle > 0 ? mindestens(schwelle) : irgendeinBetrag, {
      text: `Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von ${betragText(betragMonat)} monatlich.`,
      unter: [{ text: ERSETZT_PFLICHT }],
    }];
  };

  if (m.art === 'zuschuss') return [irgendeinBetrag, anteil(m.quote, m.deckelMonat)];

  if (m.art === 'festbetrag') return fest(m.mindestUmwandlungMonat, m.festbetragMonat);

  if (m.art === 'frei') {
    const [erste, ...weitere] = freiStufen(m);
    if (m.quote > 0) {
      const stufen: ProtokollPunkt[] = erste ? [
        {
          text: erste.abMonat > 0
            ? `Sofern ich mindestens ${betragText(erste.abMonat)} monatlich von meinem Entgelt wandle, erhalte ich zusätzlich einen `
              + `festen Zuschuss des Arbeitgebers in Höhe von ${betragText(erste.betragMonat)} monatlich.`
            : `Zusätzlich erhalte ich einen festen Zuschuss des Arbeitgebers in Höhe von ${betragText(erste.betragMonat)} monatlich.`,
        },
        ...weitere.map((s) => ({
          text: `Sofern ich mindestens ${betragText(s.abMonat)} monatlich von meinem Entgelt wandle, erhöht sich der feste Zuschuss `
            + `des Arbeitgebers auf ${betragText(s.betragMonat)} monatlich.`,
        })),
      ] : [];
      return [irgendeinBetrag, anteil(m.quote, m.deckelMonat), ...stufen];
    }
    if (!erste) {
      return [irgendeinBetrag, {
        text: 'Deshalb erhalte ich in diesen Vertrag den gesetzlichen Zuschuss des Arbeitgebers: 15 % meines Umwandlungsbetrags, '
          + 'soweit der Arbeitgeber dadurch Sozialabgaben spart.',
      }];
    }
    return [
      ...fest(erste.abMonat, erste.betragMonat),
      ...weitere.map((s) => ({
        text: `Sofern ich mindestens ${betragText(s.abMonat)} monatlich von meinem Entgelt wandle, erhöht sich der Zuschuss des `
          + `Arbeitgebers auf ${betragText(s.betragMonat)} monatlich.`,
      })),
    ];
  }

  // Matching: Der Arbeitgeber zahlt in die Unterstuetzungskasse — die Umwandlung dorthin oder in die Direktversicherung.
  const kasse = vertragImSatz('ukasse', a, 'bestimmt');
  if (m.weg === 'ukasse') {
    return [irgendeinBetrag, {
      text: `Deshalb erhalte ich dorthin einen Beitrag des Arbeitgebers in Höhe von ${betragText(m.matchingMonat)} monatlich.`,
    }];
  }
  const meineDirekt = vertragImSatz('direkt', a, 'mein', false);
  // Der Name der Kasse steht nie am Satzende: „… e. V.“ braechte dort zwei Punkte.
  if (m.zuschussImMatching) {
    return [irgendeinBetrag, {
      text: `Deshalb erhalte ich einen Beitrag des Arbeitgebers in Höhe von insgesamt ${betragText(m.matchingMonat)} monatlich.`,
      unter: [{
        text: `Davon fließt der gesetzliche Zuschuss in ${meineDirekt}; den übrigen Betrag zahlt der Arbeitgeber in ${kasse} ein.`,
      }],
    }];
  }
  return [irgendeinBetrag, {
    text: `Deshalb erhalte ich in ${kasse} einen Beitrag des Arbeitgebers in Höhe von ${betragText(m.matchingMonat)} monatlich.`,
    unter: [{ text: `Den gesetzlichen Zuschuss erhalte ich zusätzlich in ${meineDirekt}.` }],
  }];
}

/** Ein Vorteil des Angebots fuer die Kacheln oben auf dem Protokoll: wofuer die Zahl steht, die Zahl, und was dazu gilt. */
export interface ProtokollVorteil {
  titel: string;
  wert: string;
  klein: string;
}

/** So viele Kacheln nimmt der Zuschuss hoechstens ein — daneben steht immer die zu Steuer und Sozialabgaben. */
const VORTEILE_MAX = 2;

/**
 * Was der Arbeitgeber dazugibt, als Kacheln — fuer das Formular ohne
 * Entscheidung, auf dem noch kein eigener Betrag steht. Eine Staffel mit
 * mehr Stufen, als Kacheln Platz haben, wird zu einer: „bis 70,00 €“. Die
 * Titel sind kurz: In der Kachel stehen sie in Versalien auf einer Zeile.
 */
export function angebotVorteile(a: FirmenAngebot): ProtokollVorteil[] {
  const m = a.modell;
  const anteil = (quote: number, deckelMonat: number): ProtokollVorteil => ({
    titel: 'Zuschuss des Arbeitgebers',
    wert: prozentText(quote),
    klein: `meiner Umwandlung${deckelMonat > 0 ? `, höchstens ${betragText(deckelMonat)} im Monat` : ''}`,
  });
  const fest = (betragMonat: number, abMonat: number, titel = 'Zuschuss des Arbeitgebers'): ProtokollVorteil => ({
    titel,
    wert: betragText(betragMonat),
    klein: abMonat > 0 ? `im Monat, ab ${betragText(abMonat)} Umwandlung` : 'im Monat',
  });

  if (m.art === 'zuschuss') return [anteil(m.quote, m.deckelMonat)];
  if (m.art === 'festbetrag') return [fest(m.festbetragMonat, m.mindestUmwandlungMonat)];
  if (m.art === 'frei') {
    const stufen = freiStufen(m);
    const teile: ProtokollVorteil[] = m.quote > 0 ? [anteil(m.quote, m.deckelMonat)] : [];
    const festTitel = m.quote > 0 ? 'Fester Zuschuss zusätzlich' : 'Zuschuss des Arbeitgebers';
    const erste = stufen[0];
    if (!erste) {
      return teile.length > 0 ? teile : [{
        titel: 'Gesetzlicher Zuschuss', wert: prozentText(0.15), klein: 'meiner Umwandlung, soweit der Arbeitgeber Sozialabgaben spart',
      }];
    }
    if (stufen.length <= VORTEILE_MAX - teile.length) return [...teile, ...stufen.map((s) => fest(s.betragMonat, s.abMonat, festTitel))];
    const hoechste = stufen.reduce((x, s) => Math.max(x, s.betragMonat), 0);
    return [...teile, {
      titel: festTitel,
      wert: `bis ${betragText(hoechste)}`,
      klein: erste.abMonat > 0 ? `im Monat, gestaffelt ab ${betragText(erste.abMonat)} Umwandlung` : 'im Monat, gestaffelt nach der Umwandlung',
    }];
  }
  return [{
    titel: 'Beitrag des Arbeitgebers',
    wert: betragText(m.matchingMonat),
    klein: m.weg === 'ukasse' ? 'im Monat in die Unterstützungskasse'
      : m.zuschussImMatching ? 'im Monat, einschließlich des gesetzlichen Zuschusses' : 'im Monat in die Unterstützungskasse, dazu der gesetzliche Zuschuss',
  }];
}

/** Die Kachel zu Steuer und Sozialabgaben — neben dem Zuschuss, auf dem Formular ohne eigenen Betrag. */
export const VORTEIL_ABGABEN: ProtokollVorteil = {
  titel: 'Meine Umwandlung', wert: 'steuerfrei', klein: 'und sozialversicherungsfrei bis zu den gesetzlichen Grenzen',
};

/** Der Vorteil bei Steuer und Sozialabgaben in einem Satz — auf jedem Protokoll, mit oder ohne Betrag. */
export const FREI_BIS_ZUR_GRENZE = 'Steuer- und sozialversicherungsfrei bis zur Höhe der gesetzlich vorgegebenen Grenzen';

/**
 * Was die Umwandlung netto kostet, fuer die Kachel „Ich wandle um“ — der
 * Vorteil bei Steuer und Sozialabgaben als Zahl. Der Nettoaufwand ist die
 * genaeherte Rechnung der Beratung, deshalb „rund“ und auf ganze Euro. Null,
 * wo die Umwandlung netto nichts spart oder nichts umgewandelt wird: Dann
 * waere die Zeile kein Vorteil.
 */
export function nettoZeile(r: Pick<MitarbeiterBav, 'umwandlungMonat' | 'nettoAufwandMonat'>): string | null {
  const netto = Math.round(r.nettoAufwandMonat);
  if (r.umwandlungMonat <= 0.005 || netto <= 0 || netto >= Math.round(r.umwandlungMonat)) return null;
  return `kostet mich netto rund ${netto.toLocaleString('de-DE')}\u00a0€`;
}

/**
 * Die eigene Erklaerung: der Betrag, den der Mitarbeiter umwandelt, und was
 * damit im Monat in den Vertrag fliesst. Ohne Ergebnis (`null`) mit Linien
 * zum Eintragen, wie das Formular auf Papier. `beginn` als TT.MM.JJJJ.
 */
export function erklaerungPunkt(a: FirmenAngebot, r: Pick<MitarbeiterBav, 'umwandlungMonat' | 'arbeitgeberMonat' | 'vertraege'> | null, beginn?: string): ProtokollPunkt {
  const weg = umwandlungsWeg(a);
  const ziel = vertragImSatz(weg, a, 'bestimmt');
  const mein = vertragImSatz(weg, a, 'mein', false);
  const matchingMitDirekt = a.modell.art === 'matching' && a.modell.weg === 'dv';
  const KEINE_WEITERE = 'Eine weitere Bezuschussung durch den Arbeitgeber findet hierfür nicht statt.';

  if (!r) {
    return {
      text: `Ich werde einen Betrag in Höhe von ${BETRAG_LEER} monatlich von meinem Entgelt in ${ziel} wandeln.`,
      unter: [{
        text: `Somit fließen ${BETRAG_LEER} monatlich gesamt in ${mein}`
          + `${matchingMitDirekt ? `; der Beitrag des Arbeitgebers in ${vertragImSatz('ukasse', a, 'bestimmt', false)} kommt hinzu` : ''}.`,
        unter: [{ text: KEINE_WEITERE }],
      }],
    };
  }

  const eigen = r.vertraege.find((v) => v.weg === weg);
  const kasse = weg === 'direkt' ? r.vertraege.find((v) => v.weg === 'ukasse') : undefined;
  const gesamt = eigen?.beitragMonat ?? r.umwandlungMonat;
  const vomArbeitgeber = eigen?.arbeitgeberMonat ?? 0;
  const aufteilung = vomArbeitgeber > 0.005
    ? ` (${betragText(r.umwandlungMonat)} von meinem Entgelt und ${betragText(vomArbeitgeber)} vom Arbeitgeber)` : '';
  const inDieKasse = kasse && kasse.beitragMonat > 0.005
    ? ` Dazu zahlt der Arbeitgeber ${betragText(kasse.beitragMonat)} monatlich in ${vertragImSatz('ukasse', a, 'bestimmt', false)}.` : '';
  return {
    text: `Ich werde${beginn ? ` ab dem ${beginn}` : ''} einen Betrag in Höhe von ${betragText(r.umwandlungMonat)} monatlich von meinem `
      + `Entgelt in ${ziel} wandeln.`,
    unter: [{
      text: `Somit fließen ${betragText(gesamt)} monatlich gesamt in ${mein}${aufteilung}.${inDieKasse}`,
      unter: [{
        text: r.arbeitgeberMonat > 0.005 ? KEINE_WEITERE : 'Eine Bezuschussung durch den Arbeitgeber findet hierfür nicht statt.',
      }],
    }],
  };
}

/**
 * Der Verzicht. In Klammern, worauf verzichtet wird: beim Matching der
 * Beitrag in die Unterstuetzungskasse, sonst der Zuschuss zum Vertrag.
 */
export function verzichtText(a: FirmenAngebot): string {
  const leistung = a.modell.art === 'matching' ? 'Arbeitgeberbeitrag Unterstützungskasse' : `Arbeitgeberzuschuss ${vertragsArt('direkt', a)}`;
  return 'Hiermit verzichte ich auf die Einrichtung dieser Sozialleistung. Mir ist bekannt, dass ich die Möglichkeit habe, diese '
    + `Sozialleistung (${leistung}) zu einem späteren Zeitpunkt zu beantragen.`;
}

/** „Musterstadt, den 08.12.2026“ — fehlt etwas, eine Linie zum Eintragen; das Jahr steht dann schon da. */
export function ortUndDatum(ort: string, datum: string, heute = new Date()): string {
  const o = ort.trim() || '________________';
  const d = datum.trim() || `___.___.${heute.getFullYear()}`;
  return `${o}, den ${d}`;
}
