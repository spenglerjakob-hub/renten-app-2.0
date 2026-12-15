import { FREI_STUFEN_MAX, type FirmenAngebot, type FirmenModellDaten } from '@renten/schema';

/**
 * Die Versorgungsordnung lesen — Mustererkennung, ohne KI und ohne Server.
 *
 * Aus dem Text der PDF (im Browser gelesen, `lib/pdf-text.ts`) wird ein
 * VORSCHLAG fuer das Angebot der Firma: das Modell mit Zuschuss, Deckel und
 * Staffel, der Durchfuehrungsweg und der Versicherer. Mehr nicht — der
 * Berater sieht die Saetze, aus denen der Vorschlag stammt, und uebernimmt
 * ihn oder nicht. Was sich nicht sicher lesen laesst, bleibt leer.
 *
 * WIE GELESEN WIRD. Der Text wird in Saetze geteilt. Nur Saetze, die vom
 * Beitrag des Arbeitgebers handeln (Zuschuss, Arbeitgeberbeitrag, bezuschusst
 * …), zaehlen. Darin bekommt jeder Betrag und jeder Prozentsatz eine Rolle —
 * nach den Worten davor und danach:
 *   - Schwelle: was der Mitarbeiter mindestens umwandelt („mindestens 50 €“,
 *     „ab 70 € Umwandlung“);
 *   - Zuschuss: was der Arbeitgeber gibt („Zuschuss von 50 €“, „erhöht sich
 *     auf 70 €“);
 *   - Deckel: die Obergrenze eines Anteils („höchstens 100 €“);
 *   - Anteil: Prozent der Umwandlung — ausser sie beziehen sich auf die
 *     Beitragsbemessungsgrenze, und 15 % nur, wenn nicht vom gesetzlichen
 *     Zuschuss die Rede ist.
 * Schwellen und Zuschuesse eines Satzes werden der Reihe nach gepaart. Aus
 * allem zusammen ergibt sich das Modell: nur ein Anteil ist das
 * Zuschussmodell, ein fester Betrag der Festbetrag, mehrere Stufen oder
 * Anteil und Stufen das individuelle Modell.
 *
 * GRENZEN. Frei formulierte Regeln, Tabellen ohne Worte und gescannte Seiten
 * (ohne Text) erkennt das nicht. Das Matching ueber die Unterstuetzungskasse
 * wird nicht vorgeschlagen, nur als Hinweis genannt.
 */

export interface VoFund {
  /** Was erkannt wurde, z. B. „Zuschuss 50,00 € ab 50,00 € Umwandlung“ */
  was: string;
  /** Der Satz aus der Versorgungsordnung, gekuerzt */
  stelle: string;
}

export interface VoVorschlag {
  modell: FirmenModellDaten | null;
  durchfuehrungsweg: FirmenAngebot['durchfuehrungsweg'] | null;
  versicherer: string | null;
  funde: VoFund[];
  hinweise: string[];
  /** Die PDF hatte keinen lesbaren Text — vermutlich ein Scan */
  ohneText: boolean;
}

const euro = (n: number) => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`;
const prozent = (q: number) => `${(Math.round(q * 1000) / 10).toLocaleString('de-DE')}\u00a0%`;

/** Abkuerzungen, hinter deren Punkt kein Satz endet — der Punkt wird fuers Teilen versteckt. */
const ABKUERZUNGEN = [
  'Abs', 'Nr', 'Art', 'Ziff', 'lit', 'S', 'z', 'B', 'i', 'H', 'v', 'd', 'h', 'u', 'a', 'o', 'g', 'e', 'V', 'G', 'mtl', 'monatl', 'max', 'min', 'mind',
  'ca', 'bzw', 'ggf', 'inkl', 'zzgl', 'vgl', 'lt', 'gem', 'Dr', 'Co', 'Str', 'Tel', 'evtl', 'sog', 'usw', 'etc', 'jährl', 'p',
];
const PUNKT = '\u2024'; // ein Ersatzzeichen, das im Text nicht vorkommt
const MONATE = 'Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember';

/** Der Text als Saetze: Zeilenumbrueche und Trennstriche der PDF entfernt, Abkuerzungen geschuetzt. */
export function saetzeAus(text: string): string[] {
  let t = text
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    // Trennung am Zeilenende: „Entgeltum-“ / „wandlung“ — nur vor einem Kleinbuchstaben. PDFs setzen dafuer den
    // Trennstrich U+2010 oder den weichen U+00AD. Nicht vor „und“/„oder“: „steuer-“ / „und sozialversicherungsfrei“.
    .replace(/([a-zäöüß])[-\u2010\u2011\u00ad]\s*\n\s*(?!(?:und|oder|bzw)\b)([a-zäöü])/g, '$1$2')
    .replace(/[\u00ad\u200b]/g, '')
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[ \t]+/g, ' ');
  // „1. Januar“ und „§ 1a Abs. 1a“: der Punkt gehoert zur Zahl bzw. zur Abkuerzung
  t = t.replace(new RegExp(`(\\d)\\.(\\s+(?:${MONATE}))`, 'g'), `$1${PUNKT}$2`);
  t = t.replace(new RegExp(`\\b(${ABKUERZUNGEN.join('|')})\\.`, 'g'), `$1${PUNKT}`);
  return t
    .split(/(?<=[.!?;])\s+(?=[A-ZÄÖÜ0-9§„"(•–-])/)
    .map((s) => s.split(PUNKT).join('.').trim())
    .filter((s) => s.length > 0);
}

/** Ein Satz handelt vom Beitrag des Arbeitgebers. */
const ARBEITGEBER = /zuschuss|zusch[uü]sse|bezuschuss|arbeitgeberbeitrag|arbeitgeberanteil|arbeitgeberfinanziert|ag-(?:beitrag|anteil|zuschuss)|förderbetrag|förderbeitrag|festbetrag/i;
/** Ein Satz handelt von der Umwandlung des Mitarbeiters. */
const UMWANDLUNG = /wandel|wandl|entgeltumwandlung|eigenbeitrag|eigenanteil/i;
const GESETZLICH = /gesetzlich|§\s?1a|brsg|betriebsrentenstärkungsgesetz|pflichtzuschuss|sozialversicherungsbeiträge\s+(?:ein)?spar/i;

interface Marke { art: 'betrag' | 'prozent'; wert: number; von: number; bis: number }

/** „€ 50,00“, „50,00 €“, „50 Euro“, „EUR 50,-“, „1.000,00 €“ — und „20 %“, „20 Prozent“, „20 v. H.“ */
const BETRAG_DAVOR = /(?:€|EUR)\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}|-{1,2}|–))?/g;
const BETRAG_DANACH = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}|-{1,2}|–))?\s?(?:€|EUR\b|Euro\b)/g;
const PROZENT = /(\d{1,3}(?:,\d{1,2})?)\s?(?:%|Prozent\b|v\.\s?H\.)/g;

function markenIn(satz: string): Marke[] {
  const m: Marke[] = [];
  const zahl = (ganz: string, cent: string | undefined) => Number(ganz.replace(/\./g, '')) + (cent && /^\d{2}$/.test(cent) ? Number(cent) / 100 : 0);
  for (const muster of [BETRAG_DAVOR, BETRAG_DANACH]) {
    muster.lastIndex = 0;
    for (let x = muster.exec(satz); x; x = muster.exec(satz)) {
      const von = x.index; const bis = x.index + x[0].length;
      // „€ 50,00 €“ nicht doppelt
      if (!m.some((y) => von < y.bis && bis > y.von)) m.push({ art: 'betrag', wert: zahl(x[1]!, x[2]), von, bis });
    }
  }
  PROZENT.lastIndex = 0;
  for (let x = PROZENT.exec(satz); x; x = PROZENT.exec(satz)) {
    m.push({ art: 'prozent', wert: Number(x[1]!.replace(',', '.')) / 100, von: x.index, bis: x.index + x[0].length });
  }
  return m.sort((a, b) => a.von - b.von);
}

type Rolle = 'schwelle' | 'zuschuss' | 'deckel' | 'anteil' | 'gesetzlich' | null;

const VOR_DECKEL = /(?:höchstens|maximal|max\.|begrenzt auf|gedeckelt auf|bis zu(?: einem betrag von)?|nicht mehr als|obergrenze(?: von)?|höchstbetrag(?: von)?)\s*(?:jedoch\s+)?(?:monatlich\s+)?(?:insgesamt\s+)?$/i;
const VOR_SCHWELLE = new RegExp([
  '(?:mindestens|mind\\.|wenigstens)\\s+(?:(?:einen?|einem)\\s+)?(?:(?:monatlichen?|eigenen?)\\s+)*(?:(?:betrag|eigenbeitrag|eigenanteil|beitrag|umwandlungsbetrag)\\s+)?(?:(?:in höhe\\s+)?von\\s+)?(?:monatlich\\s+)?$',
  '\\bab\\s+(?:(?:einem|einer)\\s+)?(?:(?:monatlichen?|eigenen?)\\s+)*(?:(?:eigenbeitrag|eigenanteil|umwandlungsbetrag|entgeltumwandlung|umwandlung|beitrag|betrag)\\s+)?(?:(?:in höhe\\s+)?von\\s+)?(?:mindestens\\s+)?(?:monatlich\\s+)?$',
  '(?:entgeltumwandlung|umwandlung|umwandlungsbetrag|eigenbeitrag|eigenanteil)\\s+(?:in höhe\\s+)?von\\s+(?:monatlich\\s+)?$',
].join('|'), 'i');
const NACH_SCHWELLE = /^\s*(?:monatlich\s+|mtl\.\s+|im monat\s+)?(?:(?:von (?:seinem|ihrem|meinem|dem) (?:entgelt|gehalt|bruttoentgelt|bruttogehalt)\s+)?(?:um)?wand|(?:entgelt)?umwandlung|eigenbeitrag|eigenanteil)/i;
const NACH_ZUSCHUSS = /^\s*(?:monatlich(?:en)?\s+|mtl\.\s+)?(?:arbeitgeber)?(?:zuschuss|beitrag des arbeitgebers|arbeitgeberbeitrag)/i;
const VOR_ZUSCHUSS = /zuschuss|zusch[uü]sse|bezuschuss|arbeitgeberbeitrag|arbeitgeberanteil|ag-(?:beitrag|anteil|zuschuss)|förderbetrag|förderbeitrag|festbetrag|erhöht sich|steigt/i;
const NACH_BBG = /^\s*der\s+(?:jeweiligen\s+|jeweils\s+gültigen\s+)?(?:beitragsbemessungsgrenze|bbg)/i;
const IM_JAHR = /^\s*(?:jährlich|im jahr|pro jahr|p\.\s?a\.)/i;

/** Die Rolle einer Zahl im Satz: nach den Worten zwischen der vorigen Zahl und ihr, und denen danach. */
function rolleVon(satz: string, m: Marke, vorher: Marke | undefined, nachher: Marke | undefined): Rolle {
  const davor = satz.slice(vorher ? vorher.bis : 0, m.von);
  const danach = satz.slice(m.bis, nachher ? nachher.von : satz.length).slice(0, 70);
  if (m.art === 'prozent') {
    if (NACH_BBG.test(danach)) return null;
    if (Math.abs(m.wert - 0.15) < 1e-9 && GESETZLICH.test(satz)) return 'gesetzlich';
    return m.wert > 0 && m.wert <= 1 ? 'anteil' : null;
  }
  if (VOR_DECKEL.test(davor)) return 'deckel';
  if (VOR_SCHWELLE.test(davor) || NACH_SCHWELLE.test(danach)) return 'schwelle';
  if (VOR_ZUSCHUSS.test(davor) || NACH_ZUSCHUSS.test(danach)) return 'zuschuss';
  return null;
}

const kurz = (satz: string) => (satz.length > 240 ? `${satz.slice(0, 237).trimEnd()}…` : satz);

interface Stufe { abMonat: number; betragMonat: number }

interface Gelesen { rolle: Rolle; wert: number; art: Marke['art'] }

/**
 * Schwellen und Zuschuesse eines Satzes der Reihe nach gepaart; ein Zuschuss
 * ohne Schwelle gilt ab 0. In einer Aufzaehlung fehlt beim zweiten Mal das
 * Wort: „… beträgt der Zuschuss 50 €, bei mindestens 70 € Umwandlung 70 €“ —
 * ein Betrag ohne Rolle hinter einer offenen Schwelle ist dann ihr Zuschuss.
 */
function stufenAus(rollen: Gelesen[]): Stufe[] {
  const stufen: Stufe[] = [];
  const offen: number[] = [];
  let letzte: Stufe | null = null;
  for (const r of rollen) {
    if (r.rolle === 'schwelle') {
      // „Zuschuss 50 € ab 50 € Umwandlung“: Die Schwelle steht hinter ihrem Zuschuss
      if (letzte && letzte.abMonat === 0 && offen.length === 0) { letzte.abMonat = r.wert; letzte = null; } else offen.push(r.wert);
    } else if (r.rolle === 'zuschuss' || (r.rolle === null && r.art === 'betrag' && offen.length > 0 && stufen.length > 0)) {
      letzte = { abMonat: offen.shift() ?? 0, betragMonat: r.wert };
      stufen.push(letzte);
      if (letzte.abMonat > 0) letzte = null;
    }
  }
  return stufen;
}

const WEGE: [FirmenAngebot['durchfuehrungsweg'], RegExp][] = [
  ['direktversicherung', /direktversicherung/gi],
  ['pensionskasse', /pensionskasse/gi],
  ['pensionsfonds', /pensionsfonds/gi],
];

const TRAEGER = '(?:Lebensversicherungs?-?\\s?(?:AG|Aktiengesellschaft|gesellschaft)|Lebensversicherung|Versicherungs?-?\\s?(?:AG|Aktiengesellschaft|gruppe)|Versicherung|Pensionskasse|Pensionsfonds)';
const RECHTSFORM = '(?:\\s+(?:AG|SE|a\\.\\s?G\\.|VVaG|Aktiengesellschaft|eG|auf Gegenseitigkeit))*';
const VERSICHERER = [
  new RegExp(`(?:bei|mit|über)\\s+(?:der|dem|die)\\s+((?:[A-ZÄÖÜ][\\wÄÖÜäöüß&.+\\-]*\\s+){1,4}?${TRAEGER}${RECHTSFORM})`),
  new RegExp(`(?:Versicherer|Versorgungsträger|Versicherungsgesellschaft|Vertragspartner)\\s*(?:ist|:)\\s*(?:die|der)?\\s*((?:[A-ZÄÖÜ][\\wÄÖÜäöüß&.+\\-]*\\s+){1,4}?${TRAEGER}${RECHTSFORM})`),
];
/** „bei der betrieblichen Altersversorgung“ ist kein Versicherer: Das erste Wort darf kein Allerweltswort sein. */
const KEIN_NAME = /^(?:Betrieblichen?|Gesetzlichen?|Privaten?|Jeweiligen?|Bestehenden?|Abgeschlossenen?|Gewählten?|Genannten?|Eine[rn]?|Diese[rn]?|Ihre[rn]?|Seine[rn]?)\s/;

export function versorgungsordnungLesen(text: string): VoVorschlag {
  const leer: VoVorschlag = { modell: null, durchfuehrungsweg: null, versicherer: null, funde: [], hinweise: [], ohneText: false };
  if (text.replace(/\s/g, '').length < 40) return { ...leer, ohneText: true };

  const saetze = saetzeAus(text);
  const funde: VoFund[] = [];
  const hinweise: string[] = [];

  // --- Der Beitrag des Arbeitgebers
  let anteil: number | null = null;
  let deckelMonat = 0;
  let gesetzlich = false;
  let jahresbetraege = false;
  const stufen: Stufe[] = [];
  // „Der Mitarbeiter wandelt mindestens 50 € um. Hierfür erhält er einen Zuschuss von 50 €.“ — die Schwelle steht
  // im Satz davor, der vom Arbeitgeber noch nicht spricht. Sie gilt nur fuer den unmittelbar folgenden Satz.
  let schwelleDavor: number | null = null;
  for (const satz of saetze) {
    const marken = markenIn(satz);
    const rollen: Gelesen[] = marken.map((m, i) => {
      const rolle = rolleVon(satz, m, marken[i - 1], marken[i + 1]);
      // Jahresbetraege auf den Monat
      const jahr = m.art === 'betrag' && IM_JAHR.test(satz.slice(m.bis, m.bis + 20));
      if (jahr && rolle) jahresbetraege = true;
      return { rolle, art: m.art, wert: jahr ? Math.round((m.wert / 12) * 100) / 100 : m.wert };
    });
    if (!ARBEITGEBER.test(satz)) {
      const schwellen = UMWANDLUNG.test(satz) ? rollen.filter((r) => r.rolle === 'schwelle') : [];
      schwelleDavor = schwellen.length === 1 ? schwellen[0]!.wert : null;
      continue;
    }
    const davor = schwelleDavor;
    schwelleDavor = null;
    if (marken.length === 0) continue;
    const hier = rollen.find((r) => r.rolle === 'anteil');
    if (hier && anteil === null) {
      anteil = hier.wert;
      const d = rollen.find((r) => r.rolle === 'deckel');
      if (d) deckelMonat = d.wert;
      funde.push({ was: `Zuschuss ${prozent(hier.wert)} der Umwandlung${d ? `, höchstens ${euro(d.wert)} im Monat` : ''}`, stelle: kurz(satz) });
    }
    if (rollen.some((r) => r.rolle === 'gesetzlich') && !gesetzlich) {
      gesetzlich = true;
      if (!hier) funde.push({ was: 'Gesetzlicher Zuschuss von 15 %', stelle: kurz(satz) });
    }
    const hierStufen = stufenAus(rollen);
    const ohneSchwelle = hierStufen.find((s) => s.abMonat === 0);
    if (ohneSchwelle && davor !== null) ohneSchwelle.abMonat = davor;
    for (const s of hierStufen) {
      if (s.betragMonat <= 0 || stufen.some((x) => x.abMonat === s.abMonat)) continue;
      stufen.push(s);
      funde.push({ was: s.abMonat > 0 ? `Zuschuss ${euro(s.betragMonat)} ab ${euro(s.abMonat)} Umwandlung` : `Zuschuss ${euro(s.betragMonat)} im Monat`, stelle: kurz(satz) });
    }
  }
  stufen.sort((a, b) => a.abMonat - b.abMonat);
  if (jahresbetraege) hinweise.push('Beträge im Jahr sind auf den Monat umgerechnet.');
  if (stufen.length > FREI_STUFEN_MAX) {
    stufen.length = FREI_STUFEN_MAX;
    hinweise.push(`Die Staffel hat mehr Stufen, als das Modell fasst — übernommen sind die ersten ${FREI_STUFEN_MAX}.`);
  }

  let modell: FirmenModellDaten | null = null;
  const einzige = stufen.length === 1 ? stufen[0] : undefined;
  if (anteil !== null && stufen.length > 0) modell = { art: 'frei', quote: anteil, deckelMonat, stufen };
  else if (anteil !== null) modell = { art: 'zuschuss', quote: anteil, deckelMonat };
  else if (einzige) modell = { art: 'festbetrag', festbetragMonat: einzige.betragMonat, mindestUmwandlungMonat: einzige.abMonat };
  else if (stufen.length > 1) modell = { art: 'frei', quote: 0, deckelMonat: 0, stufen };
  else if (gesetzlich) modell = { art: 'frei', quote: 0, deckelMonat: 0, stufen: [] };

  // --- Der Durchfuehrungsweg: der meistgenannte
  const ganz = saetze.join(' ');
  const zahl = WEGE.map(([weg, muster]) => [weg, (ganz.match(muster) ?? []).length] as const).sort((a, b) => b[1] - a[1]);
  const erster = zahl[0];
  const durchfuehrungsweg = erster && erster[1] > 0 && erster[1] > (zahl[1]?.[1] ?? 0) ? erster[0] : null;
  if (durchfuehrungsweg) {
    const satz = saetze.find((s) => new RegExp(durchfuehrungsweg, 'i').test(s));
    if (satz) funde.push({ was: `Durchführungsweg: ${durchfuehrungsweg === 'direktversicherung' ? 'Direktversicherung' : durchfuehrungsweg === 'pensionskasse' ? 'Pensionskasse' : 'Pensionsfonds'}`, stelle: kurz(satz) });
  }
  if (/unterstützungskasse/i.test(ganz)) {
    hinweise.push('Die Versorgungsordnung nennt eine Unterstützungskasse. Ein Matching-Modell wird nicht automatisch vorgeschlagen — bitte das Modell prüfen.');
  }

  // --- Der Versicherer
  let versicherer: string | null = null;
  for (const satz of saetze) {
    for (const muster of VERSICHERER) {
      const name = muster.exec(satz)?.[1]?.replace(/\s+/g, ' ').trim();
      if (name && !KEIN_NAME.test(`${name} `) && name.length <= 120) { versicherer = name; funde.push({ was: `Versicherer: ${name}`, stelle: kurz(satz) }); break; }
    }
    if (versicherer) break;
  }

  return { modell, durchfuehrungsweg, versicherer, funde, hinweise, ohneText: false };
}

/** Hat das Lesen etwas ergeben, das sich uebernehmen laesst? */
export const vorschlagLeer = (v: VoVorschlag) => v.modell === null && v.durchfuehrungsweg === null && v.versicherer === null;

/**
 * Den Vorschlag ins Angebot setzen — nur, was erkannt wurde; alles andere
 * bleibt, wie der Berater es eingetragen hat.
 */
export function vorschlagUebernehmen(a: FirmenAngebot, v: VoVorschlag): FirmenAngebot {
  return {
    ...a,
    ...(v.modell ? { modell: v.modell } : {}),
    ...(v.durchfuehrungsweg ? { durchfuehrungsweg: v.durchfuehrungsweg } : {}),
    ...(v.versicherer ? { versicherer: v.versicherer } : {}),
  };
}
