import {
  useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode,
} from 'react';
import { ChevronDown, Minus, Plus, RotateCcw } from 'lucide-react';
import { parameterFuer } from '@renten/engine';
import { SeitenKopf } from '../components/SeitenKopf';
import { RechtsLinks } from '../components/RechtsLinks';
import { AnspracheGeben } from '../components/Ansprache';
import type { Ansprache } from '../lib/ansprache';
import { euro } from '../components/Feld';
import { AKZENT, EINLEITUNG, Hervor, KNOPF_KLEIN, Karte, Titel } from '../components/stil';
import { falldatenAnmelden } from '../lib/falldaten';
import { KipppunktKarte, KipppunktLegende, LaufzeitTabelle } from './KipppunktKarte';
import {
  REGLER, REGLER_IDS, VORGABE, annahmenAus, aufSchritt, schrittweise, type Eingaben, type ReglerId,
} from './eingaben';
import {
  KIPPPUNKT_BIS, ergebnisTexte, euroMitVorzeichen, jahreText, prozentText, type Sieger,
} from './texte';
import { rechenwege } from './rechenweg';
import { KALKULATIONSZINS, RENTENBEGINN, kipppunkt, laufzeiten, vergleiche, zulage } from './vergleich';

/** Der Rechner duzt — der Spruch der Kopfzeile folgt dem. Die Seite selbst spricht niemanden an. */
const DU: Ansprache = { form: 'du', mehrere: false, name: '' };

/** Der Punkt vor „Depot vorn“: das Depot im Blau der Hervorhebung, der Bausparvertrag in Tinte. */
const PUNKT: Record<Sieger, string> = { depot: 'bg-ui-neu', bauspar: 'bg-ui-tinte', gleich: 'bg-ui-asche' };

/** Die Kostengrenze des Standarddepots — nur als Anhalt am Regler, gerechnet wird mit dem eingestellten Wert. */
const STANDARDDEPOT_KOSTEN_MAX = 0.01;

const STUFE = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-ui-zweit-rand bg-ui-karte text-ui-tinte hover:bg-ui-hover disabled:opacity-40 print:hidden';

interface ReglerText {
  id: ReglerId;
  label: string;
  /** Der Wert in Worten, rechts neben der Beschriftung */
  wert: string;
  /** Beschriftung der Knoepfe − und + fuer Screenreader */
  minus: string;
  plus: string;
  hinweis?: ReactNode;
}

/**
 * Ein Regler mit Beschriftung, Wert und je einem Knopf fuer einen Schritt
 * runter und rauf — am Telefon trifft der Daumen den Knopf sicherer als den
 * Regler auf einen Schritt genau.
 */
function ReglerZeile({ text, wert, onChange, kopf = '' }: {
  text: ReglerText; wert: number; onChange: (id: ReglerId, n: number) => void;
  /** Klassen der Zeile mit Beschriftung und Wert — etwa eine feste Hoehe, wo zwei Regler nebeneinander stehen */
  kopf?: string;
}) {
  const id = useId();
  const { min, max, schritt } = REGLER[text.id];
  return (
    <div>
      <div className={`flex items-end justify-between gap-3 ${kopf}`}>
        <label htmlFor={id} className="text-sm text-ui-tinte">{text.label}</label>
        <output htmlFor={id} className="whitespace-nowrap text-sm font-semibold tabular-nums text-ui-tinte">{text.wert}</output>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" aria-label={text.minus} disabled={wert <= min}
          onClick={() => onChange(text.id, schrittweise(text.id, wert, -1))} className={STUFE}>
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        <input
          id={id} type="range" min={min} max={max} step={schritt} value={wert}
          onChange={(e) => onChange(text.id, Number(e.target.value))}
          aria-valuetext={text.wert}
          aria-describedby={text.hinweis ? `${id}-hinweis` : undefined}
          style={{ '--anteil': `${((wert - min) / (max - min)) * 100}%` } as CSSProperties}
          className="ui-regler block min-w-0 flex-1"
        />
        <button type="button" aria-label={text.plus} disabled={wert >= max}
          onClick={() => onChange(text.id, schrittweise(text.id, wert, 1))} className={STUFE}>
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {text.hinweis && <p id={`${id}-hinweis`} className="mt-1.5 text-xs leading-relaxed text-ui-schiefer">{text.hinweis}</p>}
    </div>
  );
}

/** Ein Balken des Vergleichs: Name, Laenge im Verhaeltnis zum groesseren Wert, der Betrag daneben. */
function Balken({ name, punkt, teile, betrag, max }: {
  name: string;
  punkt: string;
  teile: readonly { klasse: string; wert: number }[];
  betrag: number;
  max: number;
}) {
  // Ein Teil unter einem halben Prozent der Breite waere ein Strich ohne Aussage.
  const sichtbar = teile.filter((t, i) => i === 0 || t.wert / max >= 0.004);
  return (
    <div>
      <div className="flex items-center gap-2 text-sm font-medium text-ui-tinte">
        <span aria-hidden className={`h-2.5 w-2.5 rounded-[2px] ${punkt}`} />{name}
      </div>
      <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div aria-hidden>
          <div className="flex h-[22px] min-w-1 gap-0.5 overflow-hidden rounded-r" style={{ width: `${Math.max(0, (betrag / max) * 100)}%` }}>
            {sichtbar.map((t) => (
              <div key={t.klasse} className={`h-full min-w-0.5 ${t.klasse}`} style={{ flex: `${Math.max(t.wert, 0.0001)} 0 0px` }} />
            ))}
          </div>
        </div>
        <span className="text-[15px] font-semibold tabular-nums text-ui-tinte">{euro(betrag)}</span>
      </div>
    </div>
  );
}

/**
 * BAUSPARVERTRAG ODER ALTERSVORSORGEDEPOT — die Vergleichsseite.
 *
 * Beide Vertraege bekommen ab 2027 dieselbe Zulage. Die Seite zeigt, welche
 * Depotrendite noetig ist, damit das Depot den Altersvorsorge-Bausparvertrag
 * samt Darlehensvorteil einholt (Break-even), und ab welcher Laufzeit der
 * Vergleich kippt. Gerechnet wird im Browser (`vergleich.ts`); gespeichert
 * wird nichts — die Seite hat keinen Fall, nur Annahmen an Reglern.
 *
 * Hinter der Anmeldung, im Paket der Rentenplanung (main.tsx). Die Texte
 * sprechen niemanden an: Der Berater liest sie mit dem Kunden gemeinsam.
 */
export function Seite() {
  const [e, setE] = useState<Eingaben>(VORGABE);
  const setze = useCallback((id: ReglerId, wert: number) => {
    setE((alt) => ({ ...alt, [id]: aufSchritt(id, wert) }));
  }, []);

  // „Feedback geben“ kann die Annahmen mitsenden — nur Zahlen der Regler, erst auf den Haken hin.
  const stand = useRef(e);
  stand.current = e;
  useEffect(() => falldatenAnmelden(() => ({ seite: 'bausparen-oder-depot', annahmen: stand.current })), []);

  // Die Saetze der Zulage aus dem Rechtsstand — dieselben wie auf der Seite zum Altersvorsorgedepot.
  const p = useMemo(() => parameterFuer(Math.max(new Date().getFullYear(), 2027), { indexRate: 0 }).avd, []);
  const a = useMemo(() => annahmenAus(e), [e]);
  const v = useMemo(() => vergleiche(a, p), [a, p]);
  const reihe = useMemo(() => laufzeiten(a, p, REGLER.jahre.max), [a, p]);
  const kipp = useMemo(() => kipppunkt(a, p, KIPPPUNKT_BIS), [a, p]);
  const t = ergebnisTexte(v, reihe[a.jahre - 1]!.breakEven, kipp, a.jahre);
  const wege = useMemo(() => rechenwege(a, v, p), [a, v, p]);
  const B = v.bauspar;
  const D = v.depot;
  const max = Math.max(B.gesamt, D.gesamt, 1);

  /*
    DIE LEISTE AM OBEREN RAND wiederholt das Ergebnis, sobald es nach oben aus
    dem Bild gescrollt ist: Wer unten an den Annahmen dreht, sieht sonst nicht,
    was sich aendert.
  */
  const ergebnis = useRef<HTMLElement>(null);
  const [leiste, setLeiste] = useState(false);
  useEffect(() => {
    const el = ergebnis.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const waechter = new IntersectionObserver(([eintrag]) => {
      if (eintrag) setLeiste(!eintrag.isIntersecting && eintrag.boundingClientRect.top < 0);
    });
    waechter.observe(el);
    return () => waechter.disconnect();
  }, []);

  const kern: ReglerText[] = [
    {
      id: 'jahre', label: 'Jahre bis zur Verwendung fürs Eigenheim', wert: jahreText(e.jahre),
      minus: 'Ein Jahr weniger', plus: 'Ein Jahr mehr',
    },
    {
      id: 'rendite', label: 'Depotrendite vor Kosten', wert: prozentText(a.rendite),
      minus: 'Rendite senken', plus: 'Rendite erhöhen',
      hinweis: `Nach Kosten ${prozentText(v.renditeNetto, 2)} pro Jahr.`,
    },
  ];

  const gruppen: { titel: string; regler: ReglerText[] }[] = [
    {
      titel: 'Sparplan',
      regler: [
        {
          id: 'eigenbeitrag', label: 'Eigenbeitrag pro Jahr', wert: euro(e.eigenbeitrag),
          minus: 'Eigenbeitrag senken', plus: 'Eigenbeitrag erhöhen',
          hinweis: `Das sind ${euro(e.eigenbeitrag / 12)} im Monat. Zulage ${euro(zulage(a.eigenbeitrag, a.kinder, a.alter, 2, p))} pro Jahr. `
            + `Gefördert werden Eigenbeiträge bis ${euro(p.stufe2Grenze)}.`,
        },
        {
          id: 'kinder', label: 'Kinder mit Kinderzulage', wert: String(e.kinder),
          minus: 'Ein Kind weniger', plus: 'Ein Kind mehr',
          hinweis: e.kinder > 0 ? 'Gerechnet mit Kinderzulage über die ganze Laufzeit.' : undefined,
        },
        {
          id: 'alter', label: 'Alter heute', wert: jahreText(e.alter),
          minus: 'Alter senken', plus: 'Alter erhöhen',
          hinweis: `Bestimmt, wie weit die Steuer in der Zukunft liegt. Unter ${p.berufseinsteigerAlterMax} gibt es einmalig `
            + `${euro(p.berufseinsteigerbonus)} Einstiegsbonus.`,
        },
      ],
    },
    {
      titel: 'Bausparvertrag',
      regler: [
        {
          id: 'guthabenzins', label: 'Guthabenzins', wert: prozentText(a.guthabenzins, 2),
          minus: 'Guthabenzins senken', plus: 'Guthabenzins erhöhen',
        },
        {
          id: 'abschlussgebuehr', label: 'Abschlussgebühr', wert: prozentText(a.abschlussgebuehr),
          minus: 'Abschlussgebühr senken', plus: 'Abschlussgebühr erhöhen',
          hinweis: 'In Prozent der Bausparsumme. Geht von den ersten Einzahlungen ab.',
        },
        {
          id: 'ansparquote', label: 'Ansparquote bei Zuteilung', wert: prozentText(a.ansparquote, 0),
          minus: 'Ansparquote senken', plus: 'Ansparquote erhöhen',
          hinweis: `Bausparsumme ${euro(B.bausparsumme)}, davon ${euro(B.darlehen)} Darlehen.`,
        },
        {
          id: 'darlehenszins', label: 'Sollzins Bauspardarlehen', wert: prozentText(a.darlehenszins, 2),
          minus: 'Sollzins senken', plus: 'Sollzins erhöhen',
        },
        {
          id: 'darlehenJahre', label: 'Laufzeit Bauspardarlehen', wert: jahreText(e.darlehenJahre),
          minus: 'Laufzeit senken', plus: 'Laufzeit erhöhen',
        },
      ],
    },
    {
      titel: 'Depot',
      regler: [
        {
          id: 'kosten', label: 'Laufende Kosten pro Jahr', wert: prozentText(a.kosten, 2),
          minus: 'Kosten senken', plus: 'Kosten erhöhen',
          hinweis: `Im Standarddepot höchstens ${prozentText(STANDARDDEPOT_KOSTEN_MAX)} Effektivkosten.`,
        },
        {
          id: 'kurseinbruch', label: 'Kurseinbruch kurz vor der Entnahme', wert: prozentText(a.kurseinbruch, 0),
          minus: 'Kurseinbruch verringern', plus: 'Kurseinbruch erhöhen',
          hinweis: 'Stresstest für kurze Laufzeiten.',
        },
      ],
    },
    {
      titel: 'Markt und Steuer',
      regler: [
        {
          id: 'marktzins', label: 'Bauzins am Markt bei Zuteilung', wert: prozentText(a.marktzins, 2),
          minus: 'Marktzins senken', plus: 'Marktzins erhöhen',
          hinweis: 'Liegt er unter dem Bauspar-Sollzins, ist der Darlehensvorteil null.',
        },
        {
          id: 'steuersatz', label: 'Steuersatz im Ruhestand', wert: prozentText(a.steuersatz, 0),
          minus: 'Steuersatz senken', plus: 'Steuersatz erhöhen',
          hinweis: 'Auf das Wohnförderkonto, in fünf Jahresraten ab Rentenbeginn.',
        },
      ],
    },
  ];

  const veraendert = REGLER_IDS.some((id) => e[id] !== VORGABE[id]);
  // Betraege in einer Zeile; der Posten davor (erste Spalte) darf umbrechen und trennen.
  const zelle = 'whitespace-nowrap border-b border-ui-linie px-1.5 py-1.5 text-right first:hyphens-auto first:whitespace-normal first:pl-0 first:text-left last:pr-0 sm:px-2';
  const summe = 'whitespace-nowrap border-t border-ui-tinte px-1.5 pb-1.5 pt-2 text-right font-semibold first:whitespace-normal first:pl-0 first:text-left last:pr-0 sm:px-2';

  return (
    <AnspracheGeben wert={DU}>
      <div className="min-h-screen bg-ui-flaeche text-ui-tinte">
        {/* Das Ergebnis am oberen Rand, sobald die Karte darunter aus dem Bild ist. Eine Wiederholung — fuer Screenreader stumm. */}
        <div
          aria-hidden
          data-leiste={leiste ? 'an' : 'aus'}
          className={`fixed inset-x-0 top-0 z-40 border-b border-ui-linie bg-ui-karte shadow-sm transition-transform print:hidden ${
            leiste ? 'translate-y-0' : '-translate-y-full'
          }`}
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 text-sm sm:px-6">
            <span className="flex min-w-0 items-center gap-2">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${PUNKT[t.sieger]}`} />
              <span className="truncate font-semibold text-ui-tinte">{t.siegerText}</span>
              <span className="whitespace-nowrap tabular-nums text-ui-schiefer">{t.vorsprungKurz}</span>
            </span>
            <span className="whitespace-nowrap text-ui-schiefer">
              Break-even <span className="font-semibold tabular-nums text-ui-tinte">{t.breakEven}</span>
            </span>
          </div>
        </div>

        <SeitenKopf verlinkt klasse="print:hidden" />

        <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:space-y-8 sm:px-6 sm:py-10">
          <div>
            <p className="text-sm text-ui-schiefer">Geförderte Altersvorsorge ab 2027</p>
            <Titel gross klasse="mt-2">Ab wann schlägt das <Hervor>Depot</Hervor> den Bausparvertrag?</Titel>
            <p className={`mt-3 ${EINLEITUNG}`}>
              Beide Verträge bekommen dieselbe Zulage. Der Bausparvertrag bringt wenig Zins, aber ein günstiges
              Darlehen. Das Depot bringt Rendite und schwankt. Der Rechner zeigt, welche Depotrendite nötig ist, damit
              das Depot den Bausparvertrag samt Darlehensvorteil einholt.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_372px] lg:gap-x-6">
            <div className="min-w-0 space-y-5 lg:col-start-1">
              {/* --- Das Ergebnis: die eine Akzentkarte der Seite --- */}
              <section ref={ergebnis} aria-live="polite" aria-label="Ergebnis" className={`${AKZENT} p-5 sm:p-7`}>
                <span className="inline-flex items-center gap-2 rounded-full border border-ui-linie bg-ui-karte px-3 py-1 text-sm font-medium text-ui-tinte">
                  <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${PUNKT[t.sieger]}`} />
                  <span data-ergebnis="sieger">{t.siegerText}</span>
                </span>
                <p className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span data-ergebnis="break-even" className="ui-titel text-[52px] font-normal leading-none tabular-nums sm:text-[64px]">
                    <Hervor>{t.breakEven}</Hervor>
                  </span>
                  <span className="text-base text-ui-schiefer">pro Jahr</span>
                </p>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-ui-schiefer">
                  Break-even-Rendite nach Kosten bei <span className="font-medium text-ui-tinte">{t.jahre}</span> bis zur
                  Verwendung. Liegt die Depotrendite darüber, ist das Depot vorn.
                </p>
                <dl className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="ui-innen px-4 py-3">
                    <dt className="text-sm text-ui-schiefer">{t.vorsprungEtikett}</dt>
                    <dd data-ergebnis="vorsprung" className="mt-0.5 text-[28px] font-medium leading-tight tabular-nums text-ui-tinte">{t.vorsprung}</dd>
                    <dd className="text-sm text-ui-schiefer">{t.vorsprungZusatz}</dd>
                  </div>
                  <div className="ui-innen px-4 py-3">
                    <dt className="text-sm text-ui-schiefer">Kipppunkt nach Laufzeit</dt>
                    <dd data-ergebnis="kipppunkt" className="mt-0.5 text-[28px] font-medium leading-tight tabular-nums text-ui-tinte">{t.kipppunkt}</dd>
                    <dd className="text-sm text-ui-schiefer">{t.kipppunktZusatz}</dd>
                  </div>
                </dl>
              </section>

              {/* --- Die zwei Regler, um die es geht --- */}
              <section aria-label="Laufzeit und Depotrendite" className="ui-karte grid gap-6 p-5 sm:grid-cols-2 sm:p-7">
                {/* Nebeneinander (ab sm) gleich hohe Kopfzeilen: Die lange Beschriftung links bricht um, die Regler bleiben auf einer Linie. */}
                {kern.map((r) => <ReglerZeile key={r.id} text={r} wert={e[r.id]} onChange={setze} kopf="sm:min-h-10" />)}
              </section>

              <Karte titel="Kipppunkt-Karte">
                <p className="-mt-2 mb-4 text-sm leading-relaxed text-ui-schiefer">
                  Nötige Depotrendite nach Kosten in Prozent pro Jahr, je nach Laufzeit. Tippen setzt Laufzeit und Rendite.
                </p>
                <KipppunktKarte
                  reihe={reihe}
                  jahre={a.jahre}
                  renditeNetto={v.renditeNetto}
                  onWahl={(jahre, netto) => setE((alt) => ({
                    ...alt,
                    jahre: aufSchritt('jahre', jahre),
                    rendite: aufSchritt('rendite', netto * 100 + alt.kosten),
                  }))}
                  onSchritt={(was, richtung) => setE((alt) => ({ ...alt, [was]: schrittweise(was, alt[was], richtung) }))}
                />
                <div className="mt-4"><KipppunktLegende /></div>
                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer font-medium text-ui-tinte underline-offset-4 hover:underline">Werte als Tabelle</summary>
                  <div className="mt-3"><LaufzeitTabelle reihe={reihe} jahre={a.jahre} /></div>
                </details>
              </Karte>
            </div>

            {/* --- Die Annahmen: am Telefon unter der Karte, am Schreibtisch rechts daneben --- */}
            <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <Karte
                titel="Annahmen"
                rechts={(
                  <button type="button" onClick={() => setE(VORGABE)} disabled={!veraendert} className={KNOPF_KLEIN}>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Zurücksetzen
                  </button>
                )}
              >
                <div className="space-y-7">
                  {gruppen.map((g) => (
                    <div key={g.titel} role="group" aria-label={g.titel}>
                      <h3 className="border-b border-ui-linie pb-2 text-xs font-medium uppercase tracking-[0.06em] text-ui-schiefer">{g.titel}</h3>
                      <div className="mt-4 grid gap-5 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-1">
                        {g.regler.map((r) => <ReglerZeile key={r.id} text={r} wert={e[r.id]} onChange={setze} />)}
                      </div>
                    </div>
                  ))}
                </div>
              </Karte>
            </div>

            <div className="min-w-0 lg:col-start-1">
              <Karte titel="Wert zum Zeitpunkt der Verwendung">
                <p className="-mt-2 mb-5 text-sm leading-relaxed text-ui-schiefer">
                  Nach späterer Steuer, beim Bausparvertrag samt Barwert des Zinsvorteils.
                </p>
                <div className="space-y-4">
                  <Balken
                    name="Bausparvertrag" punkt="bg-ui-tinte" betrag={B.gesamt} max={max}
                    teile={[{ klasse: 'bg-ui-tinte', wert: B.kapital - B.steuer }, { klasse: 'bg-ui-daten-2', wert: B.zinsvorteil }]}
                  />
                  <Balken
                    name="Altersvorsorgedepot" punkt="bg-ui-neu" betrag={D.gesamt} max={max}
                    teile={[{ klasse: 'bg-ui-neu', wert: D.gesamt }]}
                  />
                  <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ui-schiefer">
                    <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-ui-tinte" />Guthaben nach Steuer</li>
                    <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-ui-daten-2" />Zinsvorteil Bauspardarlehen</li>
                    <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-ui-neu" />Depotwert nach Steuer</li>
                  </ul>
                </div>

                {/* Drei Spalten passen auch aufs Telefon: Die Posten brechen um, die Betraege nicht. */}
                <div className="mt-6">
                  <table data-tabelle="aufstellung" className="w-full border-collapse text-[13px] tabular-nums text-ui-tinte sm:text-sm">
                    <thead>
                      <tr className="text-ui-schiefer">
                        <th scope="col" className={`${zelle} font-medium`}>Posten</th>
                        <th scope="col" className={`${zelle} font-medium`}>Bausparvertrag</th>
                        <th scope="col" className={`${zelle} font-medium`}>Depot</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr><th scope="row" className={`${zelle} font-normal`}>Eigenbeiträge</th><td className={zelle}>{euro(B.eigen)}</td><td className={zelle}>{euro(D.eigen)}</td></tr>
                      <tr><th scope="row" className={`${zelle} font-normal`}>Zulagen</th><td className={zelle}>{euro(B.zulagen)}</td><td className={zelle}>{euro(D.zulagen)}</td></tr>
                      <tr><th scope="row" className={`${zelle} font-normal`}>Zinsen und Erträge</th><td className={zelle}>{euroMitVorzeichen(B.ertrag)}</td><td className={zelle}>{euroMitVorzeichen(D.ertrag)}</td></tr>
                      <tr><th scope="row" className={`${zelle} font-normal`}>Abschlussgebühr samt Zinsverlust</th><td className={zelle}>{euroMitVorzeichen(-B.gebuehr)}</td><td className={zelle}>–</td></tr>
                      <tr className="font-semibold"><th scope="row" className={`${zelle} font-semibold`}>Kapital bei Verwendung</th><td className={zelle}>{euro(B.kapital)}</td><td className={zelle}>{euro(D.kapital)}</td></tr>
                      <tr><th scope="row" className={`${zelle} font-normal`}>Steuer im Ruhestand, Barwert</th><td className={zelle}>{euroMitVorzeichen(-B.steuer)}</td><td className={zelle}>{euroMitVorzeichen(-D.steuer)}</td></tr>
                      <tr><th scope="row" className={`${zelle} border-b-0 font-normal`}>Zinsvorteil Bauspardarlehen</th><td className={`${zelle} border-b-0`}>{euroMitVorzeichen(B.zinsvorteil)}</td><td className={`${zelle} border-b-0`}>–</td></tr>
                      <tr><th scope="row" className={summe}>Wert im Vergleich</th><td className={summe}>{euro(B.gesamt)}</td><td className={summe}>{euro(D.gesamt)}</td></tr>
                    </tbody>
                  </table>
                </div>
                <p className="mt-4 text-[13px] leading-relaxed text-ui-schiefer">
                  Bausparsumme {euro(B.bausparsumme)}, davon {euro(B.darlehen)} Darlehen mit {euro(B.rate)} Monatsrate
                  über {jahreText(e.darlehenJahre)}.
                </p>

                {/*
                  DER RECHENWEG: wie jeder Posten der Aufstellung zustande kommt, mit den Zahlen von
                  oben (`rechenweg.ts`). Zugeklappt — wer nur das Ergebnis will, liest darueber hinweg;
                  wer dem Kunden den Zinsvorteil erklaeren muss, klappt ihn auf.
                */}
                <div className="mt-6 border-t border-ui-linie pt-5">
                  <h3 className="text-base font-medium text-ui-tinte">Rechenweg</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ui-schiefer">
                    Wie die Posten der Aufstellung zustande kommen — Schritt für Schritt, mit den Zahlen von oben.
                  </p>
                  <div className="mt-3 divide-y divide-ui-linie border-y border-ui-linie">
                    {wege.map((w) => (
                      <details key={w.id} data-rechenweg={w.id} className="group">
                        <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5 text-sm text-ui-tinte [&::-webkit-details-marker]:hidden">
                          <ChevronDown className="h-4 w-4 shrink-0 text-ui-schiefer transition-transform group-open:rotate-180" aria-hidden />
                          <span className="min-w-0 flex-1 font-medium">{w.titel}</span>
                          <span className="whitespace-nowrap tabular-nums text-ui-schiefer">{w.wert}</span>
                        </summary>
                        <ol className="list-decimal space-y-1.5 pb-4 pl-11 pr-1 text-sm leading-relaxed text-ui-schiefer marker:text-ui-asche">
                          {w.schritte.map((schritt) => <li key={schritt} className="pl-1">{schritt}</li>)}
                        </ol>
                      </details>
                    ))}
                  </div>
                </div>
              </Karte>
            </div>
          </div>

          {/* --- Was das Modell annimmt — und was es weglaesst --- */}
          <section className="max-w-[78ch]">
            <h2 className="text-lg font-medium tracking-[-0.01em] text-ui-tinte sm:text-xl">So rechnet das Modell</h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ui-schiefer">
              <Punkt titel="Gleiche Förderung.">
                Beide Verträge erhalten denselben Eigenbeitrag und dieselbe Zulage: {Math.round(p.stufe1Satz * 100)} Cent
                je Euro auf die ersten {euro(p.stufe1Grenze)}, {Math.round(p.stufe2Satz * 100)} Cent je Euro
                bis {euro(p.stufe2Grenze)}, dazu bis {euro(p.kinderzulage)} je Kind. Der Sonderausgabenabzug ist in
                beiden Fällen gleich und bleibt deshalb außen vor.
              </Punkt>
              <Punkt titel="Einzahlung.">
                Eigenbeiträge fließen monatlich, die Zulage wird zum Jahresende gutgeschrieben. Tatsächlich kommt sie
                erst im Folgejahr.
              </Punkt>
              <Punkt titel="Bausparsumme.">
                Sie ist so gewählt, dass das Guthaben zur Verwendung genau die Ansparquote erreicht. Der Rest kommt als
                Bauspardarlehen.
              </Punkt>
              <Punkt titel="Zinsvorteil.">
                Barwert der ersparten Zinsen gegenüber einem Marktdarlehen gleicher Höhe und Laufzeit, abgezinst mit dem
                Marktzins. Ist der Marktzins niedriger als der Bauspar-Sollzins, zählt er null.
              </Punkt>
              <Punkt titel="Steuer.">
                Das Kapital fließt in beiden Fällen ins selbstgenutzte Eigenheim, Entnahme ab 2028. Das Wohnförderkonto
                wächst dann nicht mehr. Die Steuer fällt in fünf Jahresraten ab dem Jahr nach Rentenbeginn
                mit {RENTENBEGINN} an und ist mit {prozentText(KALKULATIONSZINS, 0)} pro Jahr auf den Entnahmezeitpunkt
                abgezinst.
              </Punkt>
              <Punkt titel="Nicht enthalten.">
                Kontogebühren, Beiträge nach der Entnahme, der Fall ohne Immobilienkauf und das Risiko, dass die
                Zuteilung später kommt als geplant.
              </Punkt>
              <Punkt titel="Entnahme aus dem Depot.">
                Ob ein Depotvertrag die direkte Entnahme fürs Eigenheim zulässt, steht in den Vertragsbedingungen. Die
                Übertragung auf einen Altersvorsorge-Bausparvertrag ist immer möglich.
              </Punkt>
            </ul>
            <p className="mt-4 text-[13px] leading-relaxed text-ui-schiefer">
              Rechtsstand: Altersvorsorgereformgesetz, verkündet am 29. Mai 2026. Modellrechnung, keine Anlage- oder
              Steuerberatung. Quellen:{' '}
              <a href="https://www.bundesfinanzministerium.de/Content/DE/FAQ/reform-der-privaten-altersvorsorge.html"
                target="_blank" rel="noopener noreferrer" className="text-ui-tinte underline underline-offset-2">
                FAQ des Bundesfinanzministeriums
              </a>,{' '}
              <a href="https://www.bausparkassen.de/wp-content/uploads/2026/09/Broschuere_Eigenheimrente_web.pdf"
                target="_blank" rel="noopener noreferrer" className="text-ui-tinte underline underline-offset-2">
                Broschüre „Eigenheimrente“ des Verbands der Privaten Bausparkassen
              </a>.
            </p>
          </section>

          <RechtsLinks klasse="mt-4" />
        </main>
      </div>
    </AnspracheGeben>
  );
}

/** Ein Punkt der Modellbeschreibung: das Stichwort in Tinte, die Erklaerung leise dahinter. */
function Punkt({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="text-ui-asche">—</span>
      <span><span className="font-medium text-ui-tinte">{titel}</span> {children}</span>
    </li>
  );
}
