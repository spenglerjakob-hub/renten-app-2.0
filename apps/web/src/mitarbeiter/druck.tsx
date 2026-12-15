import type { CSSProperties, ReactNode } from 'react';
import type { MitarbeiterBav } from '@renten/engine';
import type { BeratungDaten } from '@renten/schema';
import type { Firma, UnterschriftPerson } from '../lib/bav-beratung';
import { akzentVariablen, fusszeileCss, type Auftritt } from '../features/auftritt';
import { DeckblattKopf } from '../druck/DeckblattKopf';
import { laufzeitText } from '../features/tuev-berechnung';
import { LueckenRing, RENTENZIEL_RING } from '../components/LueckenRing';
import { KRANKENKASSEN } from '../features/krankenkassen';
import { euroGenau } from '../components/Feld';
import {
  P, beginnDatum, belastungJeVertrag, grvVon, hochrechnung, lueckeMitBetriebsrente, monatsgehalt, probeabrechnung, rentenbeginnVon,
  spaeterBeginnen,
  type AuszahlungsWerte, type BelastungsTreppe, type KennzahlenErgebnis, type KennzahlenWeg, type Leistung, type Versorgungsluecke,
} from './rechnung';
import {
  KLASSE_ROEMISCH, MODELL_NAME, STEUERKLASSE_OPTIONEN, fazitText, festePunkte, firmenHinweise, gehaelterText, lohnsteuerHinweis,
  mindestzuschussText, regelFuerVereinbarung, regelText, traegerText, vertragName, WEG_NAME,
} from './texte';
import {
  FREI_BIS_ZUR_GRENZE, VORTEIL_ABGABEN, angebotPunkte, angebotVorteile, beratenVon, betragText, erklaerungPunkt, nettoZeile, ortUndDatum,
  umwandlungsWeg, vertragImSatz, verzichtText, type ProtokollPunkt,
} from './protokoll-texte';
import { namensTeile } from '../lib/namen';
import {
  AUFGESTOCKT_TEXT, STATUS_TEXT, anzahlText, belastungsZeilen, durchdringung, durchdringungText, quoteText, satzText,
  type UebersichtSummen, type UebersichtZeile,
} from './uebersicht-daten';

/**
 * Die Unterlagen der Mitarbeiterberatung — fuer `window.print` (DruckBereich).
 *
 * Das PROTOKOLL ist die Erklaerung des Mitarbeiters auf einer Seite: Er
 * bestaetigt die Beratung, nimmt das Angebot an und erklaert, was er
 * umwandelt — oder er verzichtet. Oben das Logo der Firma, unten das des
 * Beraters. Die Rechnung dazu steht in den GESPRAECHSUNTERLAGEN, dem
 * Dokument des Beraters mit seinem Briefkopf. VEREINBARUNG und VERZICHT
 * schliessen Arbeitgeber und Mitarbeiter: Sie tragen die Firma im Kopf.
 * Protokoll, Vereinbarung und Verzicht sind als Muster gekennzeichnet — die
 * Texte muss vor der Verwendung jemand rechtlich pruefen. Die UEBERSICHT fuer
 * den Arbeitgeber kommt wieder vom Berater.
 */
export interface DokumentProps {
  firma: Firma;
  logo: string | null;
  daten: BeratungDaten;
  r: MitarbeiterBav;
  leistung: Leistung | null;
  auftritt: Auftritt | null;
  /** Nur fuer die Gespraechsunterlagen; fehlen sie, entfallen die Abschnitte */
  luecke?: Versorgungsluecke | null;
  kennzahlen?: KennzahlenErgebnis | null;
}

const LINIE = '__________________________';

function Abschnitt({ titel, children, umbruch = false, teilbar = false }: {
  titel: string; children: ReactNode; umbruch?: boolean;
  /** Lange Abschnitte duerfen ueber die Seite laufen; ihre Teile halten dann selbst zusammen */
  teilbar?: boolean;
}) {
  return (
    <section className={`mt-5 ${teilbar ? '' : 'break-inside-avoid'} ${umbruch ? 'break-before-page' : ''}`}>
      <h2 className="border-b border-[color:var(--akzent-linie,rgb(var(--ui-tinte)))] pb-0.5 text-[12pt] font-medium text-[color:var(--akzent-titel,rgb(var(--ui-tinte)))]">{titel}</h2>
      <div className="mt-2 text-[10pt] leading-snug">{children}</div>
    </section>
  );
}

/**
 * Ein Ganzes und seine Teile als Balken mit Legende — wie `Anteile` am
 * Bildschirm (Hochrechnung), mit denselben Farben. Die Legende steht in zwei
 * Spalten wie Belastung und Hochrechnung darueber; frei fliessend brach ein
 * Teil allein in die naechste Zeile.
 */
function AnteileDruck({ titel, teile }: { titel: string; teile: { text: string; wert: number; farbe: string }[] }) {
  const summe = teile.reduce((x, t) => x + Math.max(0, t.wert), 0);
  return (
    <div>
      <p className="font-medium">{titel}</p>
      <div className="mt-1 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {teile.map((t) => (
          <div key={t.text} className={t.farbe} style={{ width: `${summe > 0 ? (Math.max(0, t.wert) / summe) * 100 : 0}%` }} />
        ))}
      </div>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-8">
        {teile.map((t) => (
          <div key={t.text} className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-1.5"><span className={`h-2 w-2 shrink-0 rounded-full ${t.farbe}`} aria-hidden />{t.text}</dt>
            <dd className="tabular-nums">{euroGenau(Math.round(t.wert))}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Paare({ zeilen }: { zeilen: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)] gap-x-4 gap-y-0.5">
      {zeilen.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ui-schiefer">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Wie `Betrag`, mit fertigem Text als Wert — fuer Rendite, Laufzeit und Datum neben Betraegen. */
function AngabeDruck({ text, wert }: { text: string; wert: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span>{text}</span><span className="tabular-nums">{wert}</span>
    </div>
  );
}

function Betrag({ text, wert, summe = false }: { text: string; wert: number; summe?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${summe ? 'border-t border-ui-tinte pt-0.5 font-medium' : ''}`}>
      <span>{text}</span><span className="tabular-nums">{euroGenau(wert)}</span>
    </div>
  );
}

/**
 * Eine Zeile zum Unterschreiben. Mit `feld` kann die Person am Bildschirm
 * unterschreiben: Der Druck der festgeschriebenen Fassung setzt Unterschrift
 * und Vermerk in die Platzhalter (festschreiben.tsx). Leer bleibt die Zeile
 * fuer Papier — wie die des Arbeitgebers.
 */
interface UnterschriftsZeile { wer: string; feld?: UnterschriftPerson }

function Unterschriften({ links, rechts, ort }: { links: UnterschriftsZeile; rechts: UnterschriftsZeile; ort: string }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-10 text-[9pt] text-ui-tinte break-inside-avoid">
      {[links, rechts].map((z) => (
        <div key={z.wer}>
          <div className="flex h-[16mm] items-end justify-between gap-3">
            <p className="shrink-0">{ort}</p>
            {z.feld && <div data-unterschrift={z.feld} className="flex h-full min-w-0 flex-1 items-end justify-end" />}
          </div>
          <p className="border-t border-ui-schiefer pt-1">Ort, Datum, Unterschrift {z.wer}</p>
          {z.feld && <p data-vermerk={z.feld} className="text-[7.5pt] leading-snug text-ui-schiefer" />}
        </div>
      ))}
    </div>
  );
}

const ortDatum = (d: BeratungDaten) => [d.entscheidung.ort.trim(), d.entscheidung.datum].filter(Boolean).join(', ');

/** Was jede Unterlage als Kopf traegt, wenn sie nicht vom Berater kommt: die Firma. */
export function FirmenKopf({ firma, logo }: { firma: Firma; logo: string | null }) {
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-ui-tinte pb-3">
      <div>
        <p className="ui-titel text-[14pt] font-medium">{firma.name}</p>
        {firma.angebot.anschrift && <p className="whitespace-pre-line text-[9pt] text-ui-schiefer">{firma.angebot.anschrift}</p>}
      </div>
      {logo && <img src={logo} alt="" className="h-14 max-w-[12rem] object-contain" />}
    </div>
  );
}

function Muster() {
  return (
    <p className="mt-6 border-t border-ui-linie pt-1 text-[8pt] text-ui-schiefer">
      Muster, erstellt mit dem JS-Rentenplaner. Vor der Verwendung rechtlich prüfen lassen und mit der Versorgungsordnung abgleichen.
    </p>
  );
}

const WEG_IM_SATZ = (weg: 'direkt' | 'ukasse', firma: Firma) =>
  weg === 'ukasse'
    ? `die Unterstützungskasse${firma.angebot.ukasse ? ` ${firma.angebot.ukasse}` : ''}`
    : `eine ${WEG_NAME[firma.angebot.durchfuehrungsweg]}${traegerText('direkt', firma.angebot) ? ` bei ${traegerText('direkt', firma.angebot)}` : ''}`;

/* --- Beratungsprotokoll --------------------------------------------------- */

const prozentZahl = (x: number) => `${(Math.round(x * 10000) / 100).toLocaleString('de-DE')} %`;

/** Die Angaben des Mitarbeiters — im Protokoll und in den Gespraechsunterlagen dieselben Zeilen. */
function angabenZeilen(daten: BeratungDaten, firma: Firma): [string, ReactNode][] {
  const a = daten.angaben;
  const grv = grvVon(a.jahresbrutto, a.grvRente, a.geburtsdatum, rentenbeginnVon(a));
  const kasse = KRANKENKASSEN.find((k) => k.name === a.krankenkasse);
  const kinder = a.kinder.length === 0 ? 'keine' : `${a.kinder.length} (Geburtsjahre ${a.kinder.map((k) => k.geburtsjahr).join(', ')})`;
  // Der Kontakt nur, wenn eingetragen — Beratungen von vorher kennen ihn nicht.
  const kontakt: [string, ReactNode][] = [];
  if (a.email.trim()) kontakt.push(['E-Mail', <span className="break-words">{a.email.trim()}</span>]);
  if (a.telefon.trim()) kontakt.push(['Telefon', a.telefon.trim()]);
  return [
    ['Geburtsdatum', a.geburtsdatum || '—'],
    ...kontakt,
    ['Bruttogehalt', a.gehaelter === 12
      ? `${euroGenau(monatsgehalt(a))} im Monat (${euroGenau(a.jahresbrutto)} im Jahr)`
      : `${euroGenau(monatsgehalt(a))} im Monat × ${gehaelterText(a.gehaelter)} = ${euroGenau(a.jahresbrutto)} im Jahr`],
    ['Bundesland', a.bundesland || firma.angebot.bundesland],
    ['Steuerklasse', STEUERKLASSE_OPTIONEN.find((o) => o.wert === String(a.steuerklasse))?.text ?? KLASSE_ROEMISCH[a.steuerklasse]],
    ['Kirchensteuer', a.kirchensteuer ? 'ja' : 'nein'],
    ['Kinder', kinder],
    ['Krankenversicherung', a.kv === 'privat'
      ? `privat, ${euroGenau(a.pkvPraemieMonat)} im Monat`
      : `gesetzlich${kasse ? `, ${kasse.name}` : ''}, Zusatzbeitrag ${prozentZahl(a.zusatzbeitrag)}`],
    ['Gesetzliche Rente', grv.monat > 0
      ? `${euroGenau(grv.monat)} im Monat nach heutigem Stand (${grv.geschaetzt ? 'aus dem Gehalt geschätzt' : 'eingetragen'})`
      : 'nicht angegeben'],
    ['Rentenbeginn', rentenbeginnVon(a) ?? '—'],
    ['Bestehende Betriebsrente', a.bavBestandMonat > 0 ? `${euroGenau(a.bavBestandMonat)} Beitrag im Monat` : 'keine'],
  ];
}

/**
 * Wie viel der Versorgungsluecke die Betriebsrente schliesst — ein Satz im
 * Abschnitt zur Versorgungsluecke, im Protokoll und in den
 * Gespraechsunterlagen. Dort hat er Platz und schliesst den Gedanken: erst was
 * fehlt, dann was das Angebot davon traegt.
 */
function lueckeSatz(luecke: Versorgungsluecke | null | undefined, leistung: Leistung | null, daten: BeratungDaten): string | null {
  const x = lueckeMitBetriebsrente(luecke ?? null, leistung, daten);
  if (!x) return null;
  const haupt = x.prognose ?? x.garantiert!;
  const art = x.prognose ? (x.geschaetzt ? 'Prognose, geschätzt' : 'Prognose') : 'garantiert';
  const betrag = euroGenau(Math.round(Math.min(haupt.betriebsrenteMonat, x.lueckeMonat)));
  if (haupt.anteil >= 1) return `Die Betriebsrente schließt diese Lücke ganz (${art}): ${betrag} im Monat, netto in heutiger Kaufkraft.`;
  return `Die Betriebsrente schließt davon ${haupt.prozent}\u00a0% (${art}): ${betrag} von ${euroGenau(Math.round(x.lueckeMonat))} im Monat, `
    + `netto in heutiger Kaufkraft${x.prognose && x.garantiert ? `; mit der garantierten Rente ${x.garantiert.prozent}\u00a0%` : ''}.`;
}

/** Woher die Leistung stammt — je Vertrag aus dem Angebot oder aus der geschaetzten Hochrechnung. */
function quelleDerLeistung(ausHochrechnung: boolean[]): string {
  if (ausHochrechnung.every(Boolean)) return 'laut geschätzter Hochrechnung';
  return ausHochrechnung.some(Boolean) ? 'laut Angebot und geschätzter Hochrechnung' : 'laut Angebot';
}

function LeistungsZeile({ titel, w }: { titel: string; w: AuszahlungsWerte | null }) {
  if (!w) return null;
  return (
    <div className="mt-1">
      <p className="font-medium">{titel}</p>
      <Betrag text="Rente brutto" wert={w.bruttoMonat} />
      <Betrag text="− Kranken- und Pflegeversicherung" wert={w.kvPvMonat} />
      <Betrag text="− Steuer" wert={w.steuerMonat} />
      <Betrag text="= netto im Monat" wert={w.nettoMonat} summe />
    </div>
  );
}

/*
 * DAS PROTOKOLL — eine Seite, zwei Ebenen: oben, gross und in der
 * Hervorhebung des Stils, was der Mitarbeiter davon hat (Kacheln); darunter
 * ruhig die Erklaerung, die er unterschreibt. Die Akzentfarbe des Beraters
 * faerbt wie ueberall nur Linien und Titel.
 */

/** Betraege und Prozente im Satz: Auf sie kommt es an, sie stehen kraeftiger. Linien zum Eintragen bleiben, wie sie sind. */
const BETRAG_IM_SATZ = /(\d[\d.]*(?:,\d{2})?[\u00a0\u202f ]€|\d+(?:,\d+)?[\u00a0\u202f ]%)/;

function MitBetraegen({ text }: { text: string }) {
  return (
    <>
      {/* Die Teile eines Satzes haben keine andere Kennung als ihre Stelle */}
      {text.split(BETRAG_IM_SATZ).map((teil, i) => (i % 2 === 1
        ? <span key={i} className="whitespace-nowrap font-semibold">{teil}</span>
        : teil))}
    </>
  );
}

/** Der Haken vor einem Vorteil. */
function Haken() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="h-[3.6mm] w-[3.6mm] shrink-0 text-[color:var(--ui-hervor-schrift)]"
      fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="8" cy="8" r="6.9" strokeWidth="1.3" />
      <path d="M4.9 8.3 7.1 10.5 11.2 5.9" />
    </svg>
  );
}

/** Die kleine Zeile in Versalien ueber einem Feld, einer Kachel oder einem Kasten. */
const MARKE = 'text-[7.5pt] font-medium uppercase leading-tight tracking-[0.06em]';

/**
 * Eine Kachel: klein, wofuer die Zahl steht, gross die Zahl, darunter was dazu
 * gilt. `haupt` ist der Vorteil — in der Hervorhebung des Stils; `kleinHervor`
 * hebt nur die untere Zeile hervor (der Nettoaufwand unter der Umwandlung).
 */
function ProtokollKachel({ titel, wert, klein, haupt = false, kleinHervor = false }: {
  titel: string; wert: string; klein: string; haupt?: boolean; kleinHervor?: boolean;
}) {
  return (
    <div className={`min-w-0 flex-1 rounded-[10px] px-3.5 py-2.5 ${haupt ? 'bg-[color:var(--ui-hervor-flaeche)]' : 'border border-ui-linie bg-ui-innen'}`}>
      <p className={`${MARKE} ${haupt ? 'text-[color:var(--ui-marke-schrift)]' : 'text-ui-schiefer'}`}>{titel}</p>
      <p className={`ui-titel mt-1.5 whitespace-nowrap text-[19pt] font-medium leading-none tabular-nums ${haupt ? 'text-[color:var(--ui-hervor-schrift)]' : ''}`}>{wert}</p>
      <p className={`mt-1 text-[8pt] leading-tight ${haupt ? 'text-[color:var(--ui-marke-schrift)]' : kleinHervor ? 'font-medium text-[color:var(--ui-hervor-schrift)]' : 'text-ui-schiefer'}`}>
        {klein}
      </p>
    </div>
  );
}

/** Plus und Gleich zwischen den Kacheln. */
function Rechenzeichen({ zeichen }: { zeichen: string }) {
  return <span aria-hidden className="ui-titel shrink-0 self-center text-[15pt] leading-none text-ui-schiefer">{zeichen}</span>;
}

/**
 * Die Vorteile auf einen Blick. Mit Entscheidung die Rechnung des
 * Mitarbeiters: Umwandlung plus Arbeitgeber gleich Gesamtbeitrag — unter der
 * Umwandlung, was sie netto kostet. Ohne Entscheidung das Angebot: was der
 * Arbeitgeber dazugibt, daneben Steuer und Sozialabgaben.
 */
function ProtokollVorteile({ angebot, r }: { angebot: Firma['angebot']; r: MitarbeiterBav | null }) {
  if (!r) {
    return (
      <div className="mt-4 flex items-stretch gap-2 break-inside-avoid">
        {angebotVorteile(angebot).map((v) => <ProtokollKachel key={`${v.titel}${v.wert}${v.klein}`} haupt {...v} />)}
        <ProtokollKachel {...VORTEIL_ABGABEN} />
      </div>
    );
  }
  const netto = nettoZeile(r);
  return (
    <div className="mt-4 break-inside-avoid">
      <div className="flex items-stretch gap-2">
        <ProtokollKachel titel="Ich wandle um" wert={betragText(r.umwandlungMonat)} klein={netto ?? 'jeden Monat aus dem Brutto'} kleinHervor={netto !== null} />
        <Rechenzeichen zeichen="+" />
        <ProtokollKachel titel="Mein Arbeitgeber gibt dazu" wert={betragText(r.arbeitgeberMonat)} klein="jeden Monat zusätzlich" />
        <Rechenzeichen zeichen="=" />
        <ProtokollKachel haupt titel="Für meine Betriebsrente" wert={betragText(r.gesamtMonat)} klein="jeden Monat" />
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[9pt]"><Haken />{FREI_BIS_ZUR_GRENZE}</p>
    </div>
  );
}

/** Die Punkte der Erklaerung: der Satz, darunter eingerueckt an einer Linie, was dazu gilt. */
function ProtokollPunkte({ punkte }: { punkte: ProtokollPunkt[] }) {
  return (
    <ul className="mt-2 space-y-1.5">
      {punkte.map((p) => (
        <li key={p.text} className="flex gap-2.5 break-inside-avoid">
          <span aria-hidden className="mt-[0.45em] h-[1.6mm] w-[1.6mm] shrink-0 rounded-full bg-[color:var(--akzent-linie,rgb(var(--ui-tinte)))]" />
          <div className="min-w-0 flex-1">
            <p><MitBetraegen text={p.text} /></p>
            {p.unter?.map((u) => <ProtokollAnmerkung key={u.text} punkt={u} />)}
          </div>
        </li>
      ))}
    </ul>
  );
}

function ProtokollAnmerkung({ punkt }: { punkt: ProtokollPunkt }) {
  return (
    <div className="mt-0.5 border-l-2 border-ui-linie pl-2.5 text-[9pt]">
      <p><MitBetraegen text={punkt.text} /></p>
      {punkt.unter?.map((u) => <ProtokollAnmerkung key={u.text} punkt={u} />)}
    </div>
  );
}

/** Name und Vorname: klein das Feld, darunter der Eintrag auf seiner Linie — leer bleibt die Linie zum Eintragen. */
function ProtokollName({ feld, wert }: { feld: string; wert: string }) {
  return (
    <div className="min-w-0">
      <p className={`${MARKE} text-ui-schiefer`}>{feld}</p>
      <p className="break-words border-b border-ui-tinte pb-0.5 pt-0.5 text-[11pt] font-medium">{wert.trim() || '\u00a0'}</p>
    </div>
  );
}

/**
 * Ort und Datum, die Unterschrift auf ihrer Linie, darunter wer. Mit `feld`
 * setzt der Druck der festgeschriebenen Fassung Unterschrift und Vermerk ein
 * (festschreiben.tsx) — und zwar in JEDES Feld der Person. Im Protokoll
 * traegt deshalb nur die Zeile ein Feld, die zur Entscheidung gehoert.
 * `flach` ist die Zeile fuer die Unterschrift von Hand: Sie braucht weniger Hoehe.
 */
function ProtokollUnterschrift({ ort, wer, feld, flach = false }: { ort: string; wer: string; feld?: UnterschriftPerson; flach?: boolean }) {
  return (
    <div className="min-w-0 break-inside-avoid text-[9pt]">
      <div className={`flex items-end justify-between gap-3 border-b border-ui-tinte pb-0.5 ${flach ? 'h-[10mm]' : 'h-[13mm]'}`}>
        <p className="shrink-0">{ort}</p>
        {feld && <div data-unterschrift={feld} className="flex h-full min-w-0 flex-1 items-end justify-end" />}
      </div>
      <p className="pt-0.5 text-ui-schiefer">Ort, Datum, Unterschrift {wer}</p>
      {feld && <p data-vermerk={feld} className="text-[7.5pt] leading-snug text-ui-schiefer" />}
    </div>
  );
}

/** Ein Kasten des Formulars ohne Entscheidung: Annahme oder Verzicht, mit der Zeile zum Unterschreiben von Hand. */
function ProtokollWahl({ titel, text, ort, breit = false }: { titel: string; text: string; ort: string; breit?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-col justify-between gap-1 rounded-[10px] border border-ui-linie px-3.5 py-2.5 ${breit ? 'flex-[3]' : 'flex-[2]'}`}>
      <div>
        <p className={`${MARKE} text-ui-schiefer`}>{titel}</p>
        <p className="mt-1 text-[9pt]">{text}</p>
      </div>
      <ProtokollUnterschrift ort={ort} wer="Mitarbeiter" flach />
    </div>
  );
}

export function Protokoll({ firma, logo, daten, r, auftritt }: DokumentProps) {
  const e = daten.entscheidung;
  const angebot = firma.angebot;
  const fussCss = fusszeileCss(auftritt);
  const { vorname, nachname } = namensTeile(daten.angaben.name, daten.angaben.vorname, daten.angaben.nachname);
  // Ohne Entscheidung das Formular wie auf Papier: Annahme mit Linien fuer die Betraege und der Verzicht, jedes zum
  // Unterschreiben von Hand — auch der Tag bleibt dann offen, unterschrieben wird spaeter.
  const offen = e.status === 'offen';
  const verzicht = e.status === 'verzicht';
  const ort = ortUndDatum(e.ort, offen ? '' : e.datum);
  const punkte = verzicht ? [] : [
    ...angebotPunkte(angebot, offen ? null : r.umwandlungMonat),
    erklaerungPunkt(angebot, offen ? null : r, offen ? undefined : beginnDatum(daten, angebot)),
  ];
  const beraterLogo = auftritt?.logo ?? null;
  const beraterBild = (klasse: string) => beraterLogo && (
    <img src={beraterLogo} alt={auftritt?.firma.trim() || 'Logo'} data-auftritt-logo="" className={klasse} />
  );
  const empfehlung = e.empfehlung.trim() && (
    <p className="mt-3 whitespace-pre-line text-[9pt]"><span className="text-ui-schiefer">Empfehlung des Beraters:</span> {e.empfehlung.trim()}</p>
  );

  return (
    <article className="text-[10pt] leading-snug text-ui-tinte" style={akzentVariablen(auftritt) as CSSProperties}>
      {fussCss && <style>{fussCss}</style>}
      {/* Der Kopf: links, worum es geht, rechts die Firma, um deren Betriebsrente es geht */}
      <div className="flex items-end justify-between gap-6 border-b-2 border-[color:var(--akzent-linie,rgb(var(--ui-tinte)))] pb-3">
        <div className="min-w-0">
          <p className="break-words text-[8pt] font-medium uppercase tracking-[0.1em] text-ui-schiefer">Betriebliche Altersversorgung · {firma.name}</p>
          <h1 className="ui-titel mt-1 text-[22pt] font-medium leading-tight text-[color:var(--akzent-titel,rgb(var(--ui-tinte)))]">
            Beratungsprotokoll Betriebsrente
          </h1>
        </div>
        {logo && <img src={logo} alt={firma.name} className="max-h-[18mm] max-w-[48mm] shrink-0 object-contain object-right" />}
      </div>

      {!verzicht && <ProtokollVorteile angebot={angebot} r={offen ? null : r} />}

      {/* Der Satz laeuft durch die Felder: „Hiermit bestaetige ich — Name, Vorname —, dass ich …“ */}
      <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] items-end gap-x-6">
        <p className="pb-0.5">Hiermit bestätige ich</p>
        <ProtokollName feld="Name" wert={nachname} />
        <ProtokollName feld="Vorname" wert={vorname} />
      </div>
      <p className="mt-2">
        dass ich von {beratenVon(auftritt)} zum o.&nbsp;g. Thema beraten wurde. Die Versorgungsordnung, in der die Inhalte der
        Betriebsrente von {firma.name} geregelt sind, wurde mir ausgehändigt.
        {!verzicht && ' Ich nehme das Angebot des Arbeitgebers an und erkläre verbindlich Folgendes:'}
      </p>

      {!verzicht && <ProtokollPunkte punkte={punkte} />}

      {verzicht && (
        <>
          <div className="mt-3 rounded-[10px] border border-ui-linie bg-ui-innen px-3.5 py-2.5">
            <p className={`${MARKE} text-ui-schiefer`}>Das Angebot meines Arbeitgebers</p>
            <p className="mt-1">
              Der Arbeitgeber bietet mir an, einen Teil meines Entgelts in {vertragImSatz(umwandlungsWeg(angebot), angebot, 'unbestimmt')} zu
              wandeln. <MitBetraegen text={regelFuerVereinbarung(angebot.modell)} />
            </p>
          </div>
          <p className="mt-4 text-[11pt] font-medium">{verzichtText(angebot)}</p>
          {e.grund.trim() && <p className="mt-2"><span className="text-ui-schiefer">Grund (freiwillig):</span> {e.grund.trim()}</p>}
        </>
      )}

      {offen ? (
        <>
          {/* Zwei Erklaerungen nebeneinander — unterschrieben wird eine, von Hand. Darunter der Berater: sein Logo
              neben seiner Unterschrift. */}
          <div className="break-inside-avoid">
            <p className="mt-3 text-[8pt] text-ui-schiefer">Bitte nur eine der beiden Erklärungen unterschreiben.</p>
            <div className="mt-1 flex items-stretch gap-2">
              <ProtokollWahl titel="Annahme" text="Ich nehme das Angebot an, mit dem oben eingetragenen Betrag." ort={ort} />
              <ProtokollWahl breit titel="Verzicht" text={verzichtText(angebot)} ort={ort} />
            </div>
          </div>
          <div className="break-inside-avoid">
            {empfehlung}
            <div className="mt-2 flex items-end gap-2">
              <div className="flex-[2] px-3.5">{beraterBild('max-h-[13mm] max-w-[48mm] object-contain object-left')}</div>
              <div className="flex-[3] px-3.5"><ProtokollUnterschrift ort={ort} wer="Berater" flach /></div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="break-inside-avoid">
            {/* Der Teil des Beraters: seine Empfehlung, wenn er eine eingetragen hat, und seine Unterschrift — sie
                deckt das Protokoll (unterschrift-daten.ts) */}
            {empfehlung}
            <div className="mt-2 grid grid-cols-2 gap-10">
              <ProtokollUnterschrift ort={ort} wer="Mitarbeiter" feld="mitarbeiter" />
              <ProtokollUnterschrift ort={ort} wer="Berater" feld="berater" />
            </div>
          </div>
          {beraterBild('mx-auto mt-5 max-h-[13mm] max-w-[60mm] object-contain')}
        </>
      )}
      <Muster />
    </article>
  );
}

/* --- Gespraechsunterlagen ------------------------------------------------- */

const heuteText = () => new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

function AbrechnungsZeileDruck({ text, ohne, mit, summe = false }: { text: string; ohne: number | null; mit: number; summe?: boolean }) {
  return (
    <tr className={summe ? 'border-t border-ui-tinte font-medium' : ''}>
      <td className="py-0.5 pr-2">{text}</td>
      <td className="py-0.5 pl-2 text-right">{ohne === null ? '—' : euroGenau(ohne)}</td>
      <td className="py-0.5 pl-2 text-right">{euroGenau(mit)}</td>
    </tr>
  );
}

function BelastungDruck({ t }: { t: BelastungsTreppe }) {
  return (
    <div className="max-w-[22rem]">
      <Betrag text="Gesamtbeitrag" wert={t.zufluss} />
      {t.zeilen.map((z) => <Betrag key={z.text} text={z.text} wert={z.betrag} summe={z.art === 'summe'} />)}
      <Betrag text="Kostet Sie wirklich" wert={t.aufwand} summe />
    </div>
  );
}

const WEG_SPALTE: Record<KennzahlenWeg['art'], string> = { garantiert: 'Garantiert', prognose: 'Prognose', kapital: 'Kapital' };

/**
 * Die Unterlagen zum Mitnehmen — fuer den Mitarbeiter geschrieben, vor allem
 * fuer den, der es sich noch ueberlegt. Sie zeichnen das Gespraech Schritt fuer
 * Schritt nach, mit seinen Angaben und Zahlen, so wie am Bildschirm: Angebot,
 * Angaben, Versorgungsluecke, Rechnung mit Probeabrechnung und Belastung,
 * Hochrechnung, Leistung im Alter. Keine Unterschriften; am Ende steht der
 * Kontakt des Beraters. Die Abschnitte sind fortlaufend nummeriert — fehlt
 * einer (etwa die Luecke ohne Geburtsdatum), rueckt der naechste nach.
 */
export function Gespraechsunterlagen({ firma, logo, daten, r, leistung, auftritt, luecke, kennzahlen }: DokumentProps) {
  const a = daten.angaben;
  const angebot = firma.angebot;
  const fussCss = fusszeileCss(auftritt);
  const abrechnung = probeabrechnung(angebot, daten, r);
  const h = hochrechnung(angebot, daten, r);
  const spaeter = spaeterBeginnen(h, r.nettoAufwandMonat);
  const zahl = (x: number, stellen = 2) => x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
  const offen = daten.entscheidung.status === 'offen';
  const datum = daten.entscheidung.datum || heuteText();
  const belastungen = r.vertraege
    .map((v) => ({ v, t: belastungJeVertrag(v, r, a, angebot) }))
    .filter((x): x is { v: typeof x.v; t: BelastungsTreppe } => x.t !== null);
  const haupt = kennzahlen ? kennzahlen.prognose ?? kennzahlen.garantiert ?? kennzahlen.kapital : null;
  const wege = kennzahlen ? [kennzahlen.garantiert, kennzahlen.prognose, kennzahlen.kapital].filter((x): x is KennzahlenWeg => x !== null) : [];
  // Zwei Zeilen statt bis zu fuenf — wer und wie erreichbar, mit „ · “ wie die Fusszeile: So passt der Kontakt noch
  // auf die Seite von „Gut zu wissen“.
  const zeile = (xs: (string | false)[]) => xs.filter((x): x is string => !!x && x.trim() !== '').map((x) => x.trim()).join(' · ');
  const kontakt = auftritt
    ? [zeile([auftritt.berater, auftritt.firma]), zeile([auftritt.telefon && `Telefon ${auftritt.telefon}`, auftritt.email, auftritt.web])].filter(Boolean)
    : [];
  let n = 0;
  const nr = () => `${(n += 1)}. `;

  return (
    <article className="text-ui-tinte [&_strong]:font-medium" style={akzentVariablen(auftritt) as CSSProperties}>
      {fussCss && <style>{fussCss}</style>}
      <DeckblattKopf auftritt={auftritt} />
      <div className="mt-5 flex items-start justify-between gap-6">
        <div>
          <h1 className="ui-titel text-[18pt] font-normal text-[color:var(--akzent-titel,rgb(var(--ui-tinte)))]">Ihre betriebliche Altersversorgung</h1>
          <p className="mt-1 text-[11pt]">Unterlagen zu unserem Gespräch am {datum}</p>
          <p className="text-[11pt]">für {a.name || 'Sie'}, {firma.name}</p>
        </div>
        {logo && <img src={logo} alt="" className="h-12 max-w-[10rem] shrink-0 object-contain" />}
      </div>
      <p className="mt-3 text-[10.5pt] leading-relaxed">
        {offen
          ? 'Nehmen Sie sich Zeit — hier steht alles aus unserem Gespräch zum Nachlesen. Wenn Sie Fragen haben oder sich '
            + 'entschieden haben, melden Sie sich gern.'
          : 'Hier steht alles aus unserem Gespräch zum Nachlesen.'}
      </p>

      <Abschnitt titel={`${nr()}Das Angebot Ihres Arbeitgebers`}>
        {angebot.begruessung.trim() && <p className="whitespace-pre-line">{angebot.begruessung.trim()}</p>}
        <p className="mt-1 font-medium">{regelText(angebot.modell)}</p>
        <ul className="mt-1 list-disc pl-5">
          {r.vertraege.map((v) => (
            <li key={v.weg}>{vertragName(v.weg, angebot)}{traegerText(v.weg, angebot) ? `: ${traegerText(v.weg, angebot)}` : ''}</li>
          ))}
        </ul>
        {firmenHinweise(angebot).length > 0 && (
          <>
            <p className="mt-2 font-medium">Was {firma.name} dazu festgelegt hat</p>
            <ul className="list-disc pl-5">{firmenHinweise(angebot).map((x) => <li key={x}>{x}</li>)}</ul>
          </>
        )}
      </Abschnitt>

      <Abschnitt titel={`${nr()}Ihre Angaben`}>
        <Paare zeilen={angabenZeilen(daten, firma)} />
      </Abschnitt>

      {luecke && (
        <Abschnitt titel={`${nr()}Ihre Versorgungslücke`}>
          <div className="flex items-center gap-6">
            <LueckenRing ganz={luecke.zielMonat} gedeckt={luecke.rente.nettoMonat} luecke={luecke.lueckeMonat}
              gedecktProzent={luecke.renteProzent} lueckeProzent={luecke.lueckeProzent} texte={RENTENZIEL_RING} />
            <div className="min-w-0 flex-1">
              <Paare zeilen={[
                ['Ihr Nettolohn heute', `${euroGenau(luecke.lohn.nettoMonat)} im Monat`],
                ['Ihr Rentenziel', `${euroGenau(luecke.zielMonat)} im Monat — ${luecke.zielProzent} %`],
                [`Gesetzliche Rente netto ${luecke.rentenbeginnJahr}`, `${euroGenau(luecke.rente.nettoMonat)} im Monat — ${luecke.renteProzent} %`],
                ['Versorgungslücke', `${euroGenau(luecke.lueckeMonat)} im Monat — ${luecke.lueckeProzent} %`],
              ]} />
              {luecke.lueckeProzent > 0 && (
                <p className="mt-2 font-medium">
                  Bis zu Ihrem Rentenziel fehlen Ihnen <span className="ui-hervor whitespace-nowrap">{luecke.lueckeProzent} %</span> Ihres heutigen Nettolohns.
                </p>
              )}
              {lueckeSatz(luecke, leistung, daten) && <p className="mt-1">{lueckeSatz(luecke, leistung, daten)}</p>}
              <p className="mt-1 text-[9pt] text-ui-schiefer">
                In heutiger Kaufkraft, die Prozente vom Nettolohn. Angenommen: Inflation {zahl(luecke.inflation * 100, 1)}&nbsp;%,
                Rentenanpassung {zahl(luecke.rentenanpassung * 100, 1)}&nbsp;% im Jahr.
              </p>
            </div>
          </div>
        </Abschnitt>
      )}

      {/* Rechnung und Leistung sind die langen Abschnitte: jeweils auf einer frischen Seite statt quer ueber den Seitenrand */}
      <Abschnitt titel={`${nr()}Ihre Rechnung`} teilbar umbruch>
        <p className="break-inside-avoid">
          Sie wandeln <strong>{euroGenau(r.umwandlungMonat)}</strong> brutto im Monat um, Ihr Arbeitgeber gibt{' '}
          {euroGenau(r.arbeitgeberMonat)} dazu — in Ihre Vorsorge fließen <strong>{euroGenau(r.gesamtMonat)}</strong>. Netto kostet
          Sie das <strong>{euroGenau(r.nettoAufwandMonat)}</strong> im Monat.
          {r.mindestzuschuss?.aufgestockt ? ` ${mindestzuschussText(r.mindestzuschuss, angebot.modell)}` : ''}
        </p>
        <div className="mt-3 break-inside-avoid">
          <p className="font-medium">Probeabrechnung: Ihr Monat ohne und mit Betriebsrente</p>
          <table className="mt-1 w-full max-w-[34rem] tabular-nums">
            <thead>
              <tr className="text-[9pt] text-ui-schiefer">
                <th className="text-left font-medium" />
                <th className="pl-2 text-right font-medium">ohne bAV</th>
                <th className="pl-2 text-right font-medium">mit bAV</th>
              </tr>
            </thead>
            <tbody>
              <AbrechnungsZeileDruck text="Bruttogehalt" ohne={abrechnung.bruttoMonat} mit={abrechnung.bruttoMonat} />
              <AbrechnungsZeileDruck text="− Entgeltumwandlung" ohne={null} mit={abrechnung.umwandlungMonat} />
              <AbrechnungsZeileDruck text="Beitrag des Arbeitgebers (fließt in den Vertrag)" ohne={null} mit={abrechnung.arbeitgeberMonat} />
              <AbrechnungsZeileDruck text="Steuerpflichtiges Brutto" ohne={abrechnung.steuerBrutto.ohne} mit={abrechnung.steuerBrutto.mit} />
              <AbrechnungsZeileDruck text="Brutto für die Sozialabgaben" ohne={abrechnung.svBrutto.ohne} mit={abrechnung.svBrutto.mit} />
              <AbrechnungsZeileDruck text="− Steuern" ohne={abrechnung.steuern.ohne} mit={abrechnung.steuern.mit} />
              <AbrechnungsZeileDruck text="− Sozialabgaben" ohne={abrechnung.sv.ohne} mit={abrechnung.sv.mit} />
              <AbrechnungsZeileDruck text="= Netto" ohne={abrechnung.netto.ohne} mit={abrechnung.netto.mit} summe />
            </tbody>
          </table>
          <p className="mt-1 text-[9pt] text-ui-schiefer">
            Eigenbeteiligung aus dem Nettolohn {euroGenau(abrechnung.eigenbeteiligungMonat)} für {euroGenau(abrechnung.gesamtMonat)}{' '}
            Gesamtbeitrag. {lohnsteuerHinweis(abrechnung.steuerklasse)}
          </p>
        </div>
        {/*
          Belastung und Hochrechnung nebeneinander: Rechts von der Belastung war
          Platz frei. So passen der Balken „Woraus das Kapital besteht“ und
          „Später beginnen“ noch auf die Seite — sonst schoebe die Leistung im
          Alter, die auf einer frischen Seite beginnt, eine Seite weiter.
        */}
        {(belastungen.length > 0 || h.monate > 0) && (
          <div className="mt-3 grid grid-cols-2 items-start gap-x-8 break-inside-avoid">
            {belastungen.length > 0 && (
              <div className="space-y-3">
                {belastungen.map(({ v, t }) => (
                  <div key={v.weg}>
                    <p className="font-medium">Ihre Belastung im Monat{belastungen.length > 1 ? ` — ${vertragName(v.weg, angebot)}` : ''}</p>
                    <BelastungDruck t={t} />
                  </div>
                ))}
              </div>
            )}
            {h.monate > 0 && (
              <div>
                <p className="font-medium">Beispielhafte und geschätzte Hochrechnung</p>
                <AngabeDruck text="Angenommene Rendite" wert={`${prozentZahl(h.annahmen.renditeAnsparphase)} im Jahr`} />
                <AngabeDruck text="Bis zum Rentenbeginn" wert={laufzeitText(h.monate)} />
                {rentenbeginnVon(a) && <AngabeDruck text="Rentenbeginn" wert={rentenbeginnVon(a)!} />}
                <AngabeDruck text="Kapital bei Rentenbeginn" wert={euroGenau(Math.round(h.kapital))} />
                <AngabeDruck text="Geschätzte Rente brutto" wert={`${euroGenau(Math.round(h.renteMonat))} im Monat`} />
              </div>
            )}
          </div>
        )}
        {h.monate > 0 && (
          <div className="mt-3 break-inside-avoid">
            <AnteileDruck titel="Woraus das Kapital besteht" teile={[
              { text: 'Ihr Netto-Aufwand', wert: h.nettoSumme, farbe: 'bg-ui-tinte' },
              { text: 'Steuer- und SV-Ersparnis', wert: h.ersparnisSumme, farbe: 'bg-ui-daten-2' },
              { text: 'Arbeitgeber', wert: h.arbeitgeberSumme, farbe: 'bg-ui-daten-3' },
              { text: 'Erträge', wert: h.ertrag, farbe: 'bg-ui-luecke' },
            ]} />
            <p className="mt-1 text-[9pt] text-ui-schiefer">
              Beispielhafte und geschätzte Hochrechnung mit der angenommenen Rendite und gleichbleibenden Beiträgen — keine Zusage.
              Die tatsächliche Leistung hängt von der Wertentwicklung und vom Tarif ab; die Rente ist brutto, vor Kranken- und
              Pflegeversicherung und Steuer. Verbindlich ist allein das Angebot des Versicherers.
            </p>
          </div>
        )}
        {spaeter.length > 1 && (
          <div className="mt-3 break-inside-avoid">
            <p className="font-medium">Später beginnen? Was das kostet</p>
            <table className="mt-1 w-full max-w-[34rem] tabular-nums">
              <thead>
                <tr className="text-[9pt] text-ui-schiefer">
                  <th className="text-left font-medium">Beginn</th>
                  <th className="pl-2 text-right font-medium">Kapital</th>
                  <th className="pl-2 text-right font-medium">Rente im Monat</th>
                  <th className="pl-2 text-right font-medium">weniger Kapital</th>
                </tr>
              </thead>
              <tbody>
                {spaeter.map((z) => (
                  <tr key={z.jahre} className="border-t border-ui-linie">
                    <td className="py-0.5">{z.jahre === 0 ? 'wie geplant' : `${z.jahre} ${z.jahre === 1 ? 'Jahr' : 'Jahre'} später`}</td>
                    <td className="py-0.5 pl-2 text-right">{euroGenau(Math.round(z.kapital))}</td>
                    <td className="py-0.5 pl-2 text-right">{euroGenau(Math.round(z.renteMonat))}</td>
                    <td className="py-0.5 pl-2 text-right">{z.jahre === 0 ? '—' : `− ${euroGenau(Math.round(z.wenigerKapital))}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1">
              Ein Jahr warten spart Ihnen {euroGenau(Math.round(spaeter[1]!.nettoGespart))} netto — und kostet{' '}
              {euroGenau(Math.round(spaeter[1]!.wenigerKapital))} Kapital: Mit dem Netto-Aufwand fehlen auch Arbeitgeberbeitrag,
              Steuer- und Sozialabgabenersparnis und die Erträge dieser Jahre.
            </p>
          </div>
        )}
      </Abschnitt>

      {leistung && leistung.vertraege.length > 0 && (
        <Abschnitt titel={`${nr()}Ihre Leistung im Alter ${quelleDerLeistung(leistung.vertraege.map((l) => daten.versicherer[l.weg].ausHochrechnung))}`} teilbar umbruch>
          <p className="text-[9pt] text-ui-schiefer">
            Im ersten Rentenjahr {leistung.rentenbeginnJahr}, nach Kranken- und Pflegeversicherung und Steuer.
          </p>
          {leistung.vertraege.map((l) => {
            const w = daten.versicherer[l.weg];
            return (
              <div key={l.weg} className="mt-2 break-inside-avoid">
                <p className="font-medium">{vertragName(l.weg, angebot)}{traegerText(l.weg, angebot) ? ` — ${traegerText(l.weg, angebot)}` : ''}</p>
                <div className="max-w-[22rem]">
                  <LeistungsZeile titel={w.ausHochrechnung ? 'Prognose (geschätzt)' : 'Prognose'} w={l.prognose} />
                </div>
                {l.kapital && (
                  <p className="mt-1">
                    Oder als Kapital ({w.ausHochrechnung ? 'geschätzt' : 'Prognose'}): {euroGenau(l.kapital.brutto)} brutto, nach Steuer und
                    Kranken- und Pflegeversicherung {euroGenau(l.kapital.netto)}.
                  </p>
                )}
              </div>
            );
          })}
          {kennzahlen && haupt && (
            <div className="mt-3 break-inside-avoid">
              <p className="font-medium">Kennzahlen (Vertrag allein, Rente bis {kennzahlen.lebenserwartung})</p>
              <p>
                Netto-Hebel {zahl(haupt.nettoHebel)} × · Nettorendite {zahl(haupt.rendite * 100)} % p. a. · Netto-Gewinn{' '}
                {euroGenau(Math.round(haupt.echterGewinn))}
                {haupt.art !== 'kapital' ? ` · Amortisation ${zahl(haupt.amortisationsJahre, 1)} Jahre ab Rentenbeginn` : ''}
              </p>
              {wege.length > 1 && (
                <table className="mt-1 w-full max-w-[34rem] tabular-nums">
                  <thead>
                    <tr className="text-[9pt] text-ui-schiefer">
                      <th className="text-left font-medium" />
                      {wege.map((x) => <th key={x.art} className="pl-2 text-right font-medium">{WEG_SPALTE[x.art]}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {([
                      ['Netto', (x: KennzahlenWeg) => (x.art === 'kapital' ? euroGenau(Math.round(x.netto)) : `${euroGenau(Math.round(x.netto))} / Mon.`)],
                      ['Netto-Hebel', (x: KennzahlenWeg) => `${zahl(x.nettoHebel)} ×`],
                      ['Nettorendite', (x: KennzahlenWeg) => `${zahl(x.rendite * 100)} %`],
                      ['Netto-Gewinn', (x: KennzahlenWeg) => euroGenau(Math.round(x.echterGewinn))],
                      ['Amortisation', (x: KennzahlenWeg) => (x.art === 'kapital' ? '—' : `${zahl(x.amortisationsJahre, 1)} J.`)],
                    ] as const).map(([text, wert]) => (
                      <tr key={text} className="border-t border-ui-linie">
                        <td className="py-0.5">{text}</td>
                        {wege.map((x) => <td key={x.art} className="py-0.5 pl-2 text-right">{wert(x)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-2">Fazit: {fazitText(kennzahlen)}</p>
            </div>
          )}
        </Abschnitt>
      )}

      <Abschnitt titel={`${nr()}Gut zu wissen`}>
        <ul className="list-disc space-y-0.5 pl-5">
          {festePunkte(angebot).map((x) => <li key={x}>{x}</li>)}
          <li>Prognosen sind nicht garantiert. Verbindlich sind das Angebot und die Bedingungen des Versorgungsträgers.</li>
        </ul>
      </Abschnitt>

      {/* Kontakt und Schlusshinweis bleiben zusammen — und nie allein auf einer letzten Seite: Passen sie nicht mehr,
          geht „Gut zu wissen“ mit auf die neue Seite (break-before-avoid). */}
      <div className="break-inside-avoid break-before-avoid">
        <Abschnitt titel="Ihre Fragen beantworte ich gern">
          {kontakt.length > 0
            ? kontakt.map((z) => <p key={z}>{z}</p>)
            : <p>Sprechen Sie mich jederzeit an.</p>}
        </Abschnitt>

        <p className="mt-6 text-[8pt] text-ui-schiefer">
          Modellrechnung zum Rechtsstand {P.jahr}, keine Steuer- oder Rechtsberatung. Steuer und Krankenversicherung im Alter sind
          mit den Regeln von heute fortgeschrieben.
        </p>
      </div>
    </article>
  );
}

/* --- Entgeltumwandlungsvereinbarung (Muster) ----------------------------- */

export function Vereinbarung({ firma, logo, daten, r }: DokumentProps) {
  const a = daten.angaben;
  const e = daten.entscheidung;
  const m = firma.angebot.modell;
  const direkt = r.vertraege.find((v) => v.weg === 'direkt');
  const ukasse = r.vertraege.find((v) => v.weg === 'ukasse');
  const umwandlungIn = m.art === 'matching' && m.weg === 'ukasse' ? 'ukasse' : 'direkt';

  return (
    <article className="text-[10.5pt] leading-relaxed text-ui-tinte [&_strong]:font-medium">
      <FirmenKopf firma={firma} logo={logo} />
      <h1 className="ui-titel mt-6 text-[16pt] font-normal">Vereinbarung über Entgeltumwandlung</h1>
      <p className="mt-3">
        zwischen <strong>{firma.name}</strong>{firma.angebot.anschrift ? `, ${firma.angebot.anschrift.replace(/\n+/g, ', ')}` : ''} — Arbeitgeber —
      </p>
      <p>
        und <strong>{a.name || LINIE}</strong>, geboren am {a.geburtsdatum || LINIE} — Arbeitnehmer —
      </p>

      <h2 className="mt-5 font-medium">1. Entgeltumwandlung</h2>
      <p>
        Der Arbeitnehmer wandelt ab dem {beginnDatum(daten, firma.angebot)} monatlich <strong>{euroGenau(r.umwandlungMonat)}</strong> seines
        Bruttoentgelts in einen Beitrag zur betrieblichen Altersversorgung um (§ 1a BetrAVG). Bei Teilzahlungsmonaten gilt
        der Betrag anteilig.
      </p>

      <h2 className="mt-4 font-medium">2. Durchführung</h2>
      <p>
        Der umgewandelte Betrag fließt in {WEG_IM_SATZ(umwandlungIn, firma)}. Der Arbeitgeber schließt den Vertrag ab und zahlt
        die Beiträge; versorgungsberechtigt ist der Arbeitnehmer.
      </p>

      <h2 className="mt-4 font-medium">3. Beitrag des Arbeitgebers</h2>
      <p>{regelFuerVereinbarung(m)}</p>
      <p className="mt-1">
        Bei der vereinbarten Umwandlung sind das {euroGenau(r.arbeitgeberMonat)} im Monat
        {direkt && direkt.arbeitgeberMonat > 0.005 ? ` (${euroGenau(direkt.arbeitgeberMonat)} in die ${WEG_NAME[firma.angebot.durchfuehrungsweg]})` : ''}
        {ukasse && ukasse.arbeitgeberMonat > 0.005 ? ` (${euroGenau(ukasse.arbeitgeberMonat)} in die Unterstützungskasse)` : ''}.
        {r.pflichtzuschussMonat > 0.005 ? ` Darin enthalten ist der Zuschuss nach § 1a Abs. 1a BetrAVG von ${euroGenau(r.pflichtzuschussMonat)}.` : ''}
      </p>

      <h2 className="mt-4 font-medium">4. Änderung und Ende</h2>
      <p>
        Höhe und Ende der Umwandlung kann der Arbeitnehmer für die Zukunft ändern; Einzelheiten und Fristen regelt die
        Versorgungsordnung. Änderungen bedürfen der Textform.
      </p>

      <h2 className="mt-4 font-medium">5. Hinweise</h2>
      <p>
        Die Anwartschaft aus der Entgeltumwandlung ist sofort unverfallbar (§ 1b Abs. 5 BetrAVG). Die Umwandlung mindert das
        beitragspflichtige Entgelt; daraus können sich geringere Leistungen der gesetzlichen Sozialversicherung ergeben.
      </p>

      <Unterschriften links={{ wer: 'Arbeitgeber' }} rechts={{ wer: 'Arbeitnehmer', feld: 'mitarbeiter' }} ort={ortDatum(daten)} />
      <Muster />
    </article>
  );
}

/* --- Verzichtserklaerung (Muster) ------------------------------------------ */

export function Verzicht({ firma, logo, daten, r }: DokumentProps) {
  const a = daten.angaben;
  const e = daten.entscheidung;
  return (
    <article className="text-[10.5pt] leading-relaxed text-ui-tinte [&_strong]:font-medium">
      <FirmenKopf firma={firma} logo={logo} />
      <h1 className="ui-titel mt-6 text-[16pt] font-normal">Erklärung zum Verzicht auf die Entgeltumwandlung</h1>
      <p className="mt-4">
        Ich, <strong>{a.name || LINIE}</strong>, geboren am {a.geburtsdatum || LINIE}, wurde{e.datum ? ` am ${e.datum}` : ''} über mein
        Recht auf Entgeltumwandlung nach § 1a BetrAVG und über das Angebot von {firma.name} informiert:
      </p>
      <p className="mt-2 rounded-[8px] border border-ui-linie px-3 py-2">{regelText(firma.angebot.modell)}</p>
      {r.umwandlungMonat > 0 && (
        <p className="mt-2">
          In der Beratung wurde mir gezeigt: Bei einer Umwandlung von {euroGenau(r.umwandlungMonat)} im Monat gibt der
          Arbeitgeber {euroGenau(r.arbeitgeberMonat)} dazu, und mich kostet sie netto rund {euroGenau(r.nettoAufwandMonat)}.
        </p>
      )}
      <p className="mt-3">
        Ich nehme das Angebot derzeit nicht in Anspruch. Mir ist bekannt, dass ich mich jederzeit später für eine
        Entgeltumwandlung entscheiden kann; einen Zuschuss für die Zeit bis dahin gibt es nicht.
      </p>
      {e.grund.trim() && <p className="mt-3"><span className="text-ui-schiefer">Grund (freiwillig):</span> {e.grund.trim()}</p>}

      <Unterschriften links={{ wer: 'Arbeitnehmer', feld: 'mitarbeiter' }} rechts={{ wer: 'Arbeitgeber (Kenntnisnahme)' }} ort={ortDatum(daten)} />
      <Muster />
    </article>
  );
}

/* --- Uebersicht fuer den Arbeitgeber ----------------------------------------- */

/**
 * Was der Berater der Personalabteilung gibt: wer teilnimmt, mit welchem
 * Betrag und ab wann. Ein Dokument des Beraters — mit seinem Briefkopf.
 * Unter den Summen, was die Beitraege den Arbeitgeber netto kosten, und die
 * Durchdringungsquote — wie am Bildschirm.
 */
export function UebersichtDruck({ firma, logo, zeilen, summen, auftritt }: {
  firma: Firma; logo: string | null; zeilen: readonly UebersichtZeile[]; summen: UebersichtSummen; auftritt: Auftritt | null;
}) {
  const fussCss = fusszeileCss(auftritt);
  const zelle = 'border-b border-ui-linie px-1.5 py-1 align-top';
  const zahl = `${zelle} text-right tabular-nums`;
  const belastung = belastungsZeilen(summen.belastung, firma.angebot);
  const netto = belastung[belastung.length - 1]!;
  const quote = durchdringung(summen, firma.angebot.belegschaft);
  const f = firma.angebot;
  return (
    <article className="text-ui-tinte [&_strong]:font-medium" style={akzentVariablen(auftritt) as CSSProperties}>
      {fussCss && <style>{fussCss}</style>}
      <DeckblattKopf auftritt={auftritt} />
      <div className="mt-5 flex items-start justify-between gap-6">
        <div>
          <h1 className="ui-titel text-[18pt] font-normal text-[color:var(--akzent-titel,rgb(var(--ui-tinte)))]">Betriebliche Altersversorgung: Stand der Beratungen</h1>
          <p className="mt-1 text-[11pt]">{firma.name}</p>
          <p className="text-[9pt] text-ui-schiefer">
            {MODELL_NAME[firma.angebot.modell.art]}: {regelText(firma.angebot.modell)} Stand {new Date().toLocaleDateString('de-DE')}.
          </p>
        </div>
        {logo && <img src={logo} alt="" className="h-12 max-w-[10rem] shrink-0 object-contain" />}
      </div>

      <p className="mt-4 text-[10pt]">
        {[anzahlText('teilnahme', summen.teilnahmen), anzahlText('verzicht', summen.verzichte), anzahlText('offen', summen.offen)].join(' · ')}
      </p>

      <table className="mt-2 w-full border-collapse text-[9.5pt]">
        <thead>
          <tr className="text-left text-[8.5pt] text-ui-schiefer [&_th]:font-medium">
            <th className={zelle}>Name</th>
            <th className={zelle}>Entscheidung</th>
            <th className={`${zelle} text-right`}>Umwandlung</th>
            <th className={`${zelle} text-right`}>Arbeitgeber</th>
            <th className={`${zelle} text-right`}>Beitrag gesamt</th>
            <th className={zelle}>Beginn</th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={`${z.name}-${i}`} className="break-inside-avoid">
              <td className={zelle}>{z.name}</td>
              <td className={zelle}>{STATUS_TEXT[z.status]}</td>
              <td className={zahl}>{z.status === 'teilnahme' ? euroGenau(z.umwandlungMonat) : ''}</td>
              <td className={zahl}>{z.status === 'teilnahme' ? `${euroGenau(z.arbeitgeberMonat)}${z.aufgestockt ? '*' : ''}` : ''}</td>
              <td className={zahl}>{z.status === 'teilnahme' ? euroGenau(z.gesamtMonat) : ''}</td>
              <td className={zelle}>{z.beginn}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="font-medium">
          <tr>
            <td className={zelle} colSpan={2}>Summe im Monat</td>
            <td className={zahl}>{euroGenau(summen.umwandlungMonat)}</td>
            <td className={zahl}>{euroGenau(summen.arbeitgeberMonat)}</td>
            <td className={zahl}>{euroGenau(summen.gesamtMonat)}</td>
            <td className={zelle} />
          </tr>
          <tr className="text-ui-schiefer">
            <td className={zelle} colSpan={2}>Im Jahr</td>
            <td className={zahl}>{euroGenau(summen.umwandlungMonat * 12)}</td>
            <td className={zahl}>{euroGenau(summen.arbeitgeberMonat * 12)}</td>
            <td className={zahl}>{euroGenau(summen.gesamtMonat * 12)}</td>
            <td className={zelle} />
          </tr>
        </tfoot>
      </table>

      {zeilen.some((z) => z.aufgestockt) && <p className="mt-1 text-[8.5pt] leading-snug text-ui-schiefer">{AUFGESTOCKT_TEXT}</p>}

      {summen.teilnahmen + summen.verzichte + summen.offen > 0 && (
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)_minmax(0,13rem)] gap-8 break-inside-avoid text-[9.5pt]">
          <div>
            <p className="text-[10pt] font-medium">{netto.text.replace(/^= /, '')} des Arbeitgebers</p>
            <table className="mt-1 w-full border-collapse">
              <thead>
                <tr className="text-[8.5pt] text-ui-schiefer [&_th]:font-medium">
                  <th className="py-0.5 text-left" />
                  <th className="whitespace-nowrap py-0.5 pl-3 text-right">im Monat</th>
                  <th className="whitespace-nowrap py-0.5 pl-3 text-right">im Jahr</th>
                </tr>
              </thead>
              <tbody>
                {belastung.map((z) => (
                  <tr key={z.text} className={z.art === 'summe' ? 'border-t border-ui-tinte font-medium' : z.art === 'zwischensumme' ? 'border-t border-ui-linie' : ''}>
                    <td className="py-0.5">{z.text}</td>
                    <td className="whitespace-nowrap py-0.5 pl-3 text-right tabular-nums">{euroGenau(z.monat)}</td>
                    <td className="whitespace-nowrap py-0.5 pl-3 text-right tabular-nums">{euroGenau(z.monat * 12)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1 text-[8.5pt] leading-snug text-ui-schiefer">
              Steuersatz auf den Gewinn {satzText(f.unternehmensSteuersatz)}, {f.umlagenSatz > 0 ? `Umlagen ${satzText(f.umlagenSatz)}` : 'ohne Umlagen'}.
              {summen.teilnahmen > 1 ? ` Im Schnitt ${euroGenau(netto.monat / summen.teilnahmen)} je Teilnehmer im Monat.` : ''}
            </p>
          </div>
          <div>
            <p className="text-[10pt] font-medium">Durchdringungsquote</p>
            <p className="ui-titel mt-1 text-[22pt] leading-none tabular-nums">{quoteText(quote.quote)}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-ui-luecke" aria-hidden>
              <div className="h-full rounded-full bg-ui-tinte" style={{ width: `${Math.min(1, Math.max(0, quote.quote ?? 0)) * 100}%` }} />
            </div>
            <p className="mt-2 leading-snug">{durchdringungText(quote)}</p>
          </div>
        </div>
      )}

      <p className="mt-4 text-[8.5pt] leading-snug text-ui-schiefer">
        Beträge im Monat laut Beratung. Maßgeblich sind die unterschriebenen Vereinbarungen. Der Arbeitgeberbeitrag enthält
        den Zuschuss nach § 1a Abs. 1a BetrAVG, soweit er anfällt. Die Netto-Belastung rechnet mit den Arbeitgeberanteilen zur
        Sozialversicherung, die die beitragsfreie Umwandlung spart, und dem angegebenen Steuersatz — eine Näherung, keine
        Steuerberatung. Gehälter und weitere persönliche Angaben enthält diese Übersicht bewusst nicht.
      </p>
    </article>
  );
}
