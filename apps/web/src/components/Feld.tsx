import {
  useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { parseDatum, toDe } from '@renten/engine';
import { FELD_LABEL } from './stil';
import { useW } from '../lib/sprache';
import { betragText, mitTausenderpunkten, zahlAusText } from '../lib/tausender';

/**
 * BEISPIELWERT — der Wert im Feld ist ein Beispiel oder eine Schaetzung, keine
 * Angabe des Mandanten. Nur die SCHNELLRECHNUNG arbeitet so: Sie fuehrt an
 * einem Musterfall vor und zeigt sofort ein Ergebnis.
 *
 * Der RECHNER gibt seit November 2026 nichts mehr vor: Dort steht ein Feld
 * leer, solange die Angabe fehlt (`leer` am `ZahlFeld` und `DatumFeld`,
 * `features/vorbelegung.ts`). Die Marke gibt es deshalb nur noch an diesen
 * beiden Feldern.
 *
 * Die Marke steht UNTER dem Feld, nicht neben der Beschriftung: Dort braeche
 * sie lange Beschriftungen um, und die Felder einer Zeile staenden nicht
 * mehr auf einer Hoehe.
 */
export interface Vorbelegt {
  art: 'beispiel';
  /** Woher der Wert kommt — steht im Tooltip der Marke */
  hinweis?: string;
  /** „Stimmt so“: bestaetigt einen Beispielwert, ohne ihn zu aendern */
  onPruefen?: () => void;
}

const BEISPIEL_TEXT = 'Ein Beispiel, keine Angabe Ihres Mandanten — ersetzen oder bestätigen Sie es.';

/** Traegt das Feld eine Marke? Nur dann gibt es das Element, auf das `aria-describedby` zeigt. */
export const hatMarke = (v?: Vorbelegt): v is Vorbelegt => v?.art === 'beispiel';

export function VorbelegtMarke({ v, id, klasse = 'mt-1' }: { v: Vorbelegt; id?: string; klasse?: string }) {
  if (!hatMarke(v)) return null;
  const titel = v.hinweis ? `${v.hinweis} ${BEISPIEL_TEXT}` : BEISPIEL_TEXT;
  /*
    Kurz, weil die Marke auch in schmalen Spalten (drei Felder je Zeile)
    in eine Zeile passen soll. Dass zu pruefen ist, sagen der Rahmen des
    Felds, der Knopf daneben und der Tooltip. Gestrichelt wie der Rahmen
    des Felds — vorlaeufig, ohne Ampelfarbe.
  */
  return (
    <span id={id} title={titel}
      className={`inline-flex flex-wrap items-center gap-x-1.5 rounded-full border border-dashed border-ui-schiefer/60 bg-ui-karte px-2 py-0.5 text-xs font-medium text-ui-tinte print:hidden ${klasse}`}>
      Beispielwert
      {v.onPruefen && (
        <button type="button" onClick={v.onPruefen}
          /*
            Groessere Tippflaeche (::after), ohne dass die Marke waechst. Nach oben
            nur bis an das Feld darueber: Wer das Feld antippt, soll nicht aus
            Versehen einen Beispielwert bestaetigen.
          */
          className="relative rounded-full px-1 text-ui-tinte underline decoration-ui-asche underline-offset-2 after:absolute after:-inset-x-2 after:-bottom-2.5 after:-top-1.5 after:content-[''] hover:decoration-ui-tinte">
          Stimmt so
        </button>
      )}
    </span>
  );
}

/** Wie `FELD_LABEL`, aber ohne eigenen Abstand — den traegt die Zeile mit dem Info-Kaestchen. */
const FELD_LABEL_ZEILE = 'min-w-0 text-xs font-medium text-ui-tinte/80';

/**
 * DIE BESCHRIFTUNG EINES FELDS — auf Wunsch mit einem Info-Kaestchen daneben.
 *
 * Eine Erklaerung, die man nur einmal braucht, steht nicht mehr als Satz
 * unter dem Feld: Sie oeffnet sich am Fragezeichen neben der Beschriftung
 * (`InfoPunkt`), bei Bedarf. Unter dem Feld bleibt, was zum Ausfuellen noetig
 * ist — eine Fehlermeldung, ein Beispielwert, ein kurzer Warnhinweis.
 *
 * Das Fragezeichen ist hoeher als die Zeile der Beschriftung; der Versatz
 * (`-my-0.5`) haelt die Zeile trotzdem so hoch wie ohne — sonst staende ein
 * Feld mit Erklaerung zwei Pixel tiefer als sein Nachbar.
 */
export function FeldTitel({ text, info, htmlFor, id }: {
  text: string;
  /** Die Erklaerung im Info-Kaestchen — ohne: nur die Beschriftung */
  info?: ReactNode;
  /** Mit `htmlFor` ein <label>, sonst ein <span> (fuer Gruppen mit `aria-labelledby`) */
  htmlFor?: string;
  id?: string;
}) {
  const titel = htmlFor
    ? <label htmlFor={htmlFor} id={id} className={info ? FELD_LABEL_ZEILE : FELD_LABEL}>{text}</label>
    : <span id={id} className={info ? FELD_LABEL_ZEILE : FELD_LABEL}>{text}</span>;
  if (!info) return titel;
  return (
    <span className="mb-1 flex items-center">
      {titel}
      <span className="-my-0.5 inline-flex shrink-0"><InfoPunkt titel={text}>{info}</InfoPunkt></span>
    </span>
  );
}
/**
 * Rahmen eines Felds mit Beispielwert — sichtbar am Feld selbst, ohne dass es
 * die Hoehe aendert. Nur der Rahmen, gestrichelt, keine Farbflaeche: Stehen
 * alle Felder einer Spalte auf Beispielwerten, sah die ganze Spalte sonst wie
 * ein Fehlerzustand aus. Rand und Flaeche sonst aus `.ui-feld`.
 */
const beispielRahmen = (v?: Vorbelegt) => (v?.art === 'beispiel' ? 'border-dashed border-ui-schiefer' : '');
/** Fehlerzustand eines Felds — Rot bleibt fuer Fehler. */
const FEHLER_RAHMEN = 'border-rose-400 bg-rose-50';

/**
 * Zahleneingabe mit deutscher Notation.
 *
 * Der Prototyp nutzte <input type="number">; `Number("2,5")` ergibt NaN, und
 * ein NaN lief ungebremst durch die gesamte Rechnung (Befund D3). Hier wird
 * das Komma akzeptiert, der Wert begrenzt und bei ungueltiger Eingabe der
 * letzte gueltige Zustand gehalten.
 */
export function ZahlFeld(props: {
  label: string;
  wert: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  schritt?: number;
  einheit?: string;
  /** Ein kurzer Satz unter dem Feld — nur, was zum Ausfuellen noetig ist */
  hilfe?: string;
  /** Die laengere Erklaerung: im Info-Kaestchen neben der Beschriftung, bei Bedarf */
  info?: ReactNode;
  id?: string;
  /** Groesseres Feld fuer die eine Zahl, an der alles Weitere haengt. */
  gross?: boolean;
  /**
   * Zwei Knoepfe zum Hoch- und Runterzaehlen um `schritt` — fuer Werte, die
   * man eher ausprobiert als eintippt (Lebenserwartung).
   *
   * WARUM NICHT `type="number"`: Das verschluckt das deutsche Komma (Befund
   * D3 oben), und seine Pfeile zeigt Chrome erst beim Darueberfahren — auf dem
   * Handy gar nicht. Diese Knoepfe sind immer da und lassen sich tippen.
   */
  stufen?: boolean;
  /**
   * Zwei Einheiten zum Umschalten statt einer festen — etwa „%" oder „€"
   * beim Arbeitgeberzuschuss. Der Schalter sitzt im Feld; so bleibt die
   * Zeile so hoch wie die Nachbarfelder. Umgerechnet wird nichts: Den Wert
   * zur gewaehlten Einheit liefert der Aufrufer.
   */
  einheitWahl?: {
    optionen: readonly { id: string; text: string; titel: string }[];
    aktiv: string;
    onWechsel: (id: string) => void;
  };
  /** Der Wert ist noch die Vorbelegung — Marke unter dem Feld */
  vorbelegt?: Vorbelegt;
  /** Platzhalter im leeren Feld, etwa „z. B. 45.000“ */
  platzhalter?: string;
  /**
   * Null als leeres Feld zeigen statt als „0“ — fuer Angaben, die erst noch
   * gemacht werden (das Gehalt auf der Depot-Seite). Sonst stuende dort eine
   * Zahl, die niemand eingetragen hat.
   */
  leerBeiNull?: boolean;
  /**
   * DIE ANGABE FEHLT NOCH: Das Feld steht leer, gleich was in `wert` liegt —
   * bis jemand etwas eintraegt. Ein neuer Fall gibt nichts vor, was dem
   * Mandanten gehoert (`features/vorbelegung.ts`).
   */
  leer?: boolean;
  /**
   * Das Feld wurde geleert. Mit diesem Aufruf gilt die Angabe wieder als
   * fehlend; ohne ihn steht ein leeres Feld wie bisher fuer 0.
   */
  onLeeren?: () => void;
  /**
   * Ein geleertes Feld meldet seine 0 erst beim VERLASSEN — nicht schon beim
   * Loeschen. Fuer Felder, an deren Zahl etwas haengt, das eine 0 mitnaehme:
   * Wer bei „Kinder“ die 1 loescht, um 2 zu tippen, verlor sonst im selben
   * Augenblick das eingetragene Kind samt Geburtsjahr.
   */
  leerSpaeter?: boolean;
  /**
   * Tausenderpunkte schon beim Tippen: aus „45000“ wird „45.000“, aus
   * „1234,5“ wird „1.234,5“ — der Cursor bleibt hinter demselben Zeichen.
   * Fuer Betraege, bei denen man sonst Nullen zaehlt (Gehalt, Rente,
   * Kapitalauszahlung). Nachkommastellen bleiben moeglich, hoechstens zwei.
   */
  tausenderpunkte?: boolean;
  /** Das Feld wird verlassen oder mit Enter bestaetigt. */
  onVerlassen?: () => void;
}) {
  // Meldungen und Vorlesetexte in der Sprache der Mitarbeiterberatung — sonst Deutsch (`lib/sprache.tsx`).
  const w = useW();
  const {
    label, wert, onChange, min = 0, max = Number.MAX_SAFE_INTEGER, einheit, hilfe, info, gross, stufen, einheitWahl, vorbelegt,
    platzhalter, leerBeiNull, leer, onLeeren, leerSpaeter, tausenderpunkte, onVerlassen,
  } = props;
  const schritt = props.schritt ?? 1;
  /*
    Die Kennung kam frueher aus der BESCHRIFTUNG. Steht dieselbe Beschriftung
    zweimal auf der Seite — zwei Vertragskarten, Person A und Person B —,
    tragen zwei Bedienelemente dieselbe id; `label for` zeigt dann auf das
    erste, und ein Klick auf die zweite Beschriftung springt in das falsche
    Feld. `useId` gibt jeder Einbindung ihre eigene.
  */
  const eigen = useId();
  const id = props.id ?? `f${eigen}`;
  const anzeige = (n: number) => (leer || (leerBeiNull && n === 0) ? ''
    : tausenderpunkte ? betragText(n)
      : String(n).replace('.', ','));
  const [text, setText] = useState(() => anzeige(wert));
  const [fehler, setFehler] = useState<string | null>(null);

  /*
    TAUSENDERPUNKTE BEIM TIPPEN. Der Punkt wird neu gesetzt, sobald sich die
    Ziffern aendern — dabei springt der Cursor sonst ans Ende. Gemerkt wird
    deshalb, hinter dem wievielten ZAEHLENDEN Zeichen er stand (Ziffern und
    das Komma), und nach dem Zeichnen wieder dorthin gesetzt.

    Die Regeln stehen in `lib/tausender.ts`.
  */
  const feld = useRef<HTMLInputElement>(null);
  const cursor = useRef<number | null>(null);
  useLayoutEffect(() => {
    const pos = cursor.current;
    cursor.current = null;
    if (pos !== null && feld.current && document.activeElement === feld.current) {
      feld.current.setSelectionRange(pos, pos);
    }
  });
  const mitPunkten = (roh: string, stelle: number) => {
    const neu = mitTausenderpunkten(roh, stelle, min < 0);
    cursor.current = neu.cursor;
    return neu.text;
  };

  /** Wofuer ein leeres Feld steht: 0, oder die Untergrenze. */
  const leerWert = min > 0 ? min : 0;
  /*
    Kommt ein neuer Wert von aussen (auch nach einem Wechsel der Einheit),
    zeigt das Feld ihn, und eine alte Fehlermeldung gilt nicht mehr.

    AUSNAHME — das gerade GELEERTE Feld bleibt leer: Wer die Zahl loescht, um
    eine andere zu tippen, meldet damit 0. Stuende die sofort wieder im Feld,
    liesse sie sich nicht wegloeschen, und aus „0“ und „3“ wuerde „03“. Die 0
    erscheint erst beim Verlassen des Felds.
  */
  useEffect(() => {
    setText((alt) => (alt.trim() === '' && wert === leerWert ? alt : anzeige(wert)));
    setFehler(null);
  }, [wert, leer]);

  const uebernehmen = (roh: string) => {
    setText(roh);
    if (roh.trim() === '') {
      setFehler(null);
      if (onLeeren) { if (!leer) onLeeren(); } else if (!leerSpaeter) onChange(leerWert);
      return;
    }
    const n = zahlAusText(roh);
    if (!Number.isFinite(n)) { setFehler(w('Bitte eine Zahl eingeben', 'Please enter a number')); return; }
    if (n < min) { setFehler(w(`Mindestens ${min}`, `At least ${min}`)); return; }
    if (n > max) { setFehler(w(`Höchstens ${max}`, `At most ${max}`)); return; }
    setFehler(null);
    onChange(n);
  };

  /*
    Ein Schritt rauf oder runter — ueber denselben `onChange` wie eine
    Tastatureingabe, also kein zweiter Weg in den Speicher. Auf die Grenzen
    geklemmt statt mit Fehlermeldung: Wer an der Grenze weiterklickt, hat
    nichts falsch gemacht. Gerundet auf die Nachkommastellen des Schritts,
    damit 0,1 + 0,2 nicht als 0,30000000000000004 im Feld steht.
  */
  const stelle = (String(schritt).split('.')[1] ?? '').length;
  const stufe = (richtung: 1 | -1) => {
    const roh = Math.min(max, Math.max(min, wert + richtung * schritt));
    const n = Number(roh.toFixed(stelle));
    setFehler(null);
    setText(anzeige(n));
    onChange(n);
  };

  return (
    <div>
      <FeldTitel text={label} info={info} htmlFor={id} />
      <div className="relative">
        <input
          ref={feld}
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          placeholder={platzhalter}
          onChange={(e) => uebernehmen(tausenderpunkte
            ? mitPunkten(e.target.value, e.target.selectionStart ?? e.target.value.length)
            : e.target.value)}
          // Beim Verlassen steht wieder, was gilt — auch die 0 hinter einem geleerten Feld.
          onBlur={() => {
            const geleert = leerSpaeter && text.trim() === '' && !onLeeren;
            if (geleert && wert !== leerWert) onChange(leerWert);
            if (!fehler) setText(anzeige(geleert ? leerWert : wert));
            onVerlassen?.();
          }}
          // Pfeiltasten wie beim nativen Zahlenfeld — nur mit Stufenknoepfen,
          // sonst bleibt das Feld, wie es war. Enter bestaetigt, wo jemand
          // darauf wartet.
          onKeyDown={stufen || onVerlassen ? (e) => {
            if (stufen && e.key === 'ArrowUp') { e.preventDefault(); stufe(1); }
            if (stufen && e.key === 'ArrowDown') { e.preventDefault(); stufe(-1); }
            if (onVerlassen && e.key === 'Enter') onVerlassen();
          } : undefined}
          // Die Angabe fehlt noch — daran findet „Zu den Angaben“ das Feld (`lib/aufleuchten.ts`).
          data-fehlt={leer ? '' : undefined}
          aria-invalid={fehler ? true : undefined}
          aria-describedby={[
            hatMarke(vorbelegt) ? `${id}-vorbelegt` : '',
            fehler ? `${id}-fehler` : hilfe ? `${id}-hilfe` : '',
          ].filter(Boolean).join(' ') || undefined}
          className={`ui-feld w-full font-medium tabular-nums ${
            gross ? 'p-3 text-xl' : 'p-2 text-sm'
          } ${
            fehler ? FEHLER_RAHMEN : beispielRahmen(vorbelegt)
          } ${einheitWahl ? 'pr-20' : stufen
            ? (einheit ? 'pr-14' : 'pr-8')
            : einheit ? (gross ? 'pr-12' : 'pr-10') : ''}`}
        />
        {einheitWahl && (
          <span role="radiogroup" aria-label={`${label}: ${w('Einheit', 'unit')}`}
            className="absolute inset-y-1 right-1 flex gap-0.5 rounded bg-ui-linie/70 p-0.5">
            {einheitWahl.optionen.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={einheitWahl.aktiv === o.id}
                aria-label={o.titel}
                title={o.titel}
                onClick={() => einheitWahl.onWechsel(o.id)}
                className={`min-w-7 rounded px-1.5 text-xs font-medium ${
                  einheitWahl.aktiv === o.id ? 'bg-white text-ui-tinte shadow-sm' : 'text-ui-tinte/70 hover:text-ui-tinte'
                }`}
              >
                {o.text}
              </button>
            ))}
          </span>
        )}
        {einheit && !einheitWahl && (
          <span className={`ui-feld-einheit pointer-events-none absolute text-ui-schiefer ${
            gross ? 'right-4 top-3.5 text-lg' : stufen ? 'right-7 top-2 text-sm' : 'right-3 top-2 text-sm'
          } ${stufen ? 'print:right-3' : ''}`}>
            {einheit}
          </span>
        )}
        {stufen && (
          /*
            Zwei Knoepfe uebereinander am rechten Rand, wie die Pfeile eines
            Zahlenfelds — nur immer sichtbar. `tabIndex={-1}`: Die Tastatur hat
            dafuer die Pfeiltasten im Feld; zwei zusaetzliche Tab-Stopps pro
            Feld waeren nur Weg.
          */
          <span className="absolute inset-y-px right-px flex w-6 flex-col overflow-hidden rounded-r-[5px] border-l border-ui-linie print:hidden">
            <button
              type="button"
              tabIndex={-1}
              aria-label={w(`${label} um ${String(schritt).replace('.', ',')} erhöhen`, `Increase ${label} by ${String(schritt).replace('.', ',')}`)}
              disabled={wert >= max}
              onClick={() => stufe(1)}
              className="flex flex-1 items-center justify-center bg-ui-innen text-ui-schiefer hover:bg-ui-linie/60 hover:text-ui-tinte disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronUp className="h-3 w-3" aria-hidden />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={w(`${label} um ${String(schritt).replace('.', ',')} verringern`, `Decrease ${label} by ${String(schritt).replace('.', ',')}`)}
              disabled={wert <= min}
              onClick={() => stufe(-1)}
              className="flex flex-1 items-center justify-center border-t border-ui-linie bg-ui-innen text-ui-schiefer hover:bg-ui-linie/60 hover:text-ui-tinte disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronDown className="h-3 w-3" aria-hidden />
            </button>
          </span>
        )}
      </div>
      {vorbelegt && <VorbelegtMarke v={vorbelegt} id={`${id}-vorbelegt`} />}
      {fehler && <p id={`${id}-fehler`} className="mt-1 text-xs text-rose-700">{fehler}</p>}
      {!fehler && hilfe && <p id={`${id}-hilfe`} className="mt-1 text-xs text-ui-schiefer">{hilfe}</p>}
    </div>
  );
}

/** Prozenteingabe: zeigt Prozent, speichert Dezimalwerte. */
export function ProzentFeld(props: {
  label: string; wert: number; onChange: (n: number) => void;
  min?: number; max?: number; hilfe?: string; info?: ReactNode;
  vorbelegt?: Vorbelegt;
  /**
   * Nachkommastellen der ANZEIGE.
   *
   * Eine reicht fuer Inflation und Rendite — dort ist die zweite Stelle
   * Scheingenauigkeit. Der Zusatzbeitrag der Krankenkasse ist der Gegenfall:
   * Die Kassen weisen ihn auf zwei Stellen aus (2,29 %, nicht 2,3 %), und
   * gerundet stuende im Rechner ein Satz, den es so nicht gibt. Ebenso die
   * laufenden Kosten eines Fonds (TER): 0,07 % ist ein ueblicher Wert, und
   * auf eine Stelle gerundet spraenge das Feld beim Tippen auf 0,1.
   */
  stellen?: number;
}) {
  const stellen = props.stellen ?? 1;
  const faktor = Math.pow(10, stellen);
  return (
    <ZahlFeld
      label={props.label}
      wert={Math.round(props.wert * 100 * faktor) / faktor}
      onChange={(n) => props.onChange(n / 100)}
      min={props.min ?? 0}
      max={props.max ?? 20}
      einheit="%"
      hilfe={props.hilfe}
      info={props.info}
      vorbelegt={props.vorbelegt}
    />
  );
}

/** Hoechstlaenge je Namensteil — beide zusammen passen in die 120 Zeichen des ganzen Namens. */
export const NAMENSTEIL_MAX = 59;

/**
 * Vor- und Nachname in zwei Feldern — als Paar nebeneinander im Raster der
 * Umgebung. Gespeichert wird beides getrennt und dazu der ganze Name
 * (lib/namen.ts), den Druck, Listen und die Live-Seite lesen.
 *
 * `eigener`: der Name der Person am Geraet (Depot-Seite, Auftritt) — dann
 * darf der Browser ihn vorschlagen. Fuer Kunden und Mitarbeiter nicht: Er
 * truege sonst den Namen des Beraters ein.
 */
export function NamenFelder({ vorname, nachname, onChange, beschriftung: eigene, platzhalter, eigener = false }: {
  vorname: string; nachname: string;
  onChange: (teile: { vorname: string; nachname: string }) => void;
  beschriftung?: readonly [string, string];
  platzhalter?: readonly [string, string];
  eigener?: boolean;
}) {
  const w = useW();
  const beschriftung = eigene ?? ([w('Vorname', 'First name'), w('Nachname', 'Last name')] as const);
  return (
    <>
      <TextFeld label={beschriftung[0]} wert={vorname} onChange={(v) => onChange({ vorname: v, nachname })}
        platzhalter={platzhalter?.[0]} maxLaenge={NAMENSTEIL_MAX} autoComplete={eigener ? 'given-name' : 'off'} />
      <TextFeld label={beschriftung[1]} wert={nachname} onChange={(n) => onChange({ vorname, nachname: n })}
        platzhalter={platzhalter?.[1]} maxLaenge={NAMENSTEIL_MAX} autoComplete={eigener ? 'family-name' : 'off'} />
    </>
  );
}

export function TextFeld(props: {
  label: string; wert: string; onChange: (s: string) => void;
  platzhalter?: string; fehler?: string | null;
  /** Fuer Telefon und E-Mail die passende Tastatur am Telefon */
  typ?: 'text' | 'tel' | 'email';
  maxLaenge?: number;
  autoComplete?: string;
  /** Beim Verlassen des Felds — etwa um erst dann auf Tippfehler hinzuweisen */
  onBlur?: () => void;
}) {
  const id = `t${useId()}`;
  return (
    <div>
      <label htmlFor={id} className={FELD_LABEL}>{props.label}</label>
      <input
        id={id}
        type={props.typ ?? 'text'}
        value={props.wert}
        placeholder={props.platzhalter}
        maxLength={props.maxLaenge}
        autoComplete={props.autoComplete}
        onChange={(e) => props.onChange(e.target.value)}
        onBlur={props.onBlur}
        aria-invalid={props.fehler ? true : undefined}
        className={`ui-feld w-full p-2 text-sm ${props.fehler ? FEHLER_RAHMEN : ''}`}
      />
      {props.fehler && <p className="mt-1 text-xs text-rose-700">{props.fehler}</p>}
    </div>
  );
}

/**
 * Datumseingabe mit Ziffernmaske.
 *
 * Zwei Dinge macht dieses Feld anders als das vorherige TextFeld:
 *
 * 1. MASKE: Es genuegt, die acht Ziffern zu tippen — die Punkte setzt das Feld.
 *    Alles ausser Ziffern wird verworfen, deshalb funktionieren auch
 *    12/05/1980 und 12-05-1980 beim Einfuegen aus der Zwischenablage.
 *
 * 2. NUR GUELTIGES WANDERT WEITER: Das TextFeld reichte jeden Tastenanschlag
 *    sofort an den Speicher. Nach dem ersten Zeichen stand dort
 *    geburtsdatum: "1", der Rechenkern konnte das nicht parsen und lieferte
 *    eine LEERE Zeitachse — die gesamte rechte Spalte verschwand beim Tippen.
 *    Hier bleibt der zuletzt gueltige Wert stehen, bis die Eingabe vollstaendig
 *    und kalendarisch moeglich ist.
 */
export function DatumFeld(props: {
  label: string;
  wert: string;
  onChange: (s: string) => void;
  hilfe?: ReactNode;
  /** Die laengere Erklaerung: im Info-Kaestchen neben der Beschriftung */
  info?: ReactNode;
  zusatz?: ReactNode;
  /**
   * Knoepfe wie am `ZahlFeld`, hier um ein JAHR: Tag und Monat bleiben
   * stehen, nur ein 29.02. wird im Gemeinjahr zum 28.02.
   */
  stufen?: boolean;
  vorbelegt?: Vorbelegt;
  /**
   * Ein leeres Feld ist eine Antwort: „nichts eingetragen, die Vorgabe
   * gilt“ — etwa der Rentenbeginn laut Vertrag. Ohne diese Angabe bleibt
   * beim Leeren der zuletzt gueltige Wert stehen.
   */
  leerErlaubt?: boolean;
  /** Die Angabe fehlt noch: Das Feld steht leer, gleich was in `wert` liegt (wie am `ZahlFeld`). */
  leer?: boolean;
  /** Das Feld wurde geleert — die Angabe gilt wieder als fehlend. */
  onLeeren?: () => void;
}) {
  const w = useW();
  const id = `d${useId()}`;
  const { stufen, vorbelegt, leer } = props;

  const anzeige = (roh: string) => {
    const d = parseDatum(roh);
    return d ? toDe(d) : roh;
  };

  const [text, setText] = useState(() => (leer ? '' : anzeige(props.wert)));
  const [fehler, setFehler] = useState<string | null>(null);

  // Aendert sich der Wert von aussen (Laden, Zuruecksetzen, Automatik),
  // uebernimmt das Feld ihn — aber nicht, waehrend gerade getippt wird und
  // die Eingabe noch unfertig ist.
  useEffect(() => {
    const formatiert = leer ? '' : anzeige(props.wert);
    setText((bisher) => (parseDatum(bisher) && toDe(parseDatum(bisher)!) === formatiert ? bisher : formatiert));
    setFehler(null);
  }, [props.wert, leer]);

  const maskieren = (roh: string) => {
    const z = roh.replace(/\D/g, '').slice(0, 8);
    if (z.length <= 2) return z;
    if (z.length <= 4) return `${z.slice(0, 2)}.${z.slice(2)}`;
    return `${z.slice(0, 2)}.${z.slice(2, 4)}.${z.slice(4)}`;
  };

  const uebernehmen = (roh: string) => {
    const maskiert = maskieren(roh);
    setText(maskiert);

    const ziffern = maskiert.replace(/\D/g, '');
    if (ziffern.length < 8) {
      // Noch im Tippen — kein Fehler anzeigen, nichts weitergeben. Ganz
      // geleert heisst bei einem freiwilligen Feld: zurueck zur Vorgabe.
      setFehler(null);
      if (ziffern.length === 0 && props.leerErlaubt) props.onChange('');
      if (ziffern.length === 0 && props.onLeeren && !leer) props.onLeeren();
      return;
    }

    const d = parseDatum(maskiert);
    if (!d) {
      setFehler(w('Dieses Datum gibt es nicht', 'This date does not exist'));
      return;
    }
    setFehler(null);
    props.onChange(toDe(d));
  };

  // Vom gespeicherten Wert aus, nicht vom halb getippten Text — ohne Angabe gibt es nichts zu zaehlen.
  const basis = leer ? null : parseDatum(props.wert);
  const stufe = (richtung: 1 | -1) => {
    if (!basis) return;
    const jahr = Math.min(2200, Math.max(1900, basis.jahr + richtung));
    const tageImMonat = new Date(Date.UTC(jahr, basis.monat, 0)).getUTCDate();
    const neu = toDe({ jahr, monat: basis.monat, tag: Math.min(basis.tag, tageImMonat) });
    setFehler(null);
    setText(neu);
    props.onChange(neu);
  };

  return (
    <div>
      <FeldTitel text={props.label} info={props.info} htmlFor={id} />
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={w('TT.MM.JJJJ', 'DD.MM.YYYY')}
          value={text}
          onChange={(e) => uebernehmen(e.target.value)}
          onKeyDown={stufen ? (e) => {
            if (e.key === 'ArrowUp') { e.preventDefault(); stufe(1); }
            if (e.key === 'ArrowDown') { e.preventDefault(); stufe(-1); }
          } : undefined}
          data-fehlt={leer ? '' : undefined}
          aria-invalid={fehler ? true : undefined}
          aria-describedby={[hatMarke(vorbelegt) ? `${id}-vorbelegt` : '', fehler ? `${id}-fehler` : '']
            .filter(Boolean).join(' ') || undefined}
          className={`ui-feld w-full p-2 text-sm tabular-nums ${
            fehler ? FEHLER_RAHMEN : beispielRahmen(vorbelegt)
          } ${stufen ? 'pr-8' : ''}`}
        />
        {stufen && (
          <span className="absolute inset-y-px right-px flex w-6 flex-col overflow-hidden rounded-r-[5px] border-l border-ui-linie print:hidden">
            <button
              type="button"
              tabIndex={-1}
              aria-label={w(`${props.label} um ein Jahr später`, `${props.label}: one year later`)}
              disabled={!basis || basis.jahr >= 2200}
              onClick={() => stufe(1)}
              className="flex flex-1 items-center justify-center bg-ui-innen text-ui-schiefer hover:bg-ui-linie/60 hover:text-ui-tinte disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronUp className="h-3 w-3" aria-hidden />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={w(`${props.label} um ein Jahr früher`, `${props.label}: one year earlier`)}
              disabled={!basis || basis.jahr <= 1900}
              onClick={() => stufe(-1)}
              className="flex flex-1 items-center justify-center border-t border-ui-linie bg-ui-innen text-ui-schiefer hover:bg-ui-linie/60 hover:text-ui-tinte disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronDown className="h-3 w-3" aria-hidden />
            </button>
          </span>
        )}
      </div>
      {vorbelegt && <VorbelegtMarke v={vorbelegt} id={`${id}-vorbelegt`} />}
      {fehler
        ? <p id={`${id}-fehler`} className="mt-1 text-xs text-rose-700">{fehler}</p>
        : props.hilfe && <p className="mt-1 text-xs text-ui-schiefer">{props.hilfe}</p>}
      {props.zusatz}
    </div>
  );
}

export function AuswahlFeld<T extends string>(props: {
  label: string; wert: T; onChange: (v: T) => void;
  optionen: readonly { wert: T; text: string }[];
  hilfe?: string;
  /** Die laengere Erklaerung: im Info-Kaestchen neben der Beschriftung */
  info?: ReactNode;
}) {
  const id = `s${useId()}`;
  return (
    <div>
      <FeldTitel text={props.label} info={props.info} htmlFor={id} />
      <select
        id={id}
        value={props.wert}
        onChange={(e) => props.onChange(e.target.value as T)}
        aria-describedby={props.hilfe ? `${id}-hilfe` : undefined}
        className="ui-feld w-full p-2 text-sm"
      >
        {props.optionen.map((o) => <option key={o.wert} value={o.wert}>{o.text}</option>)}
      </select>
      {props.hilfe && <p id={`${id}-hilfe`} className="mt-1 text-xs text-ui-schiefer">{props.hilfe}</p>}
    </div>
  );
}

export function Schalter(props: {
  label: string; wert: boolean; onChange: (b: boolean) => void;
  /** Die Erklaerung im Info-Kaestchen neben dem Schalter */
  info?: ReactNode;
}) {
  const id = `c${useId()}`;
  const schalter = (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2 text-sm text-ui-tinte">
      <input
        id={id} type="checkbox" checked={props.wert}
        onChange={(e) => props.onChange(e.target.checked)}
        className="h-4 w-4 shrink-0"
      />
      {props.label}
    </label>
  );
  if (!props.info) return schalter;
  // Das Info-Kaestchen NEBEN dem Label: Ein Knopf darin schaltete sonst den Haken um.
  return (
    <span className="flex items-center">
      {schalter}
      <InfoPunkt titel={props.label}>{props.info}</InfoPunkt>
    </span>
  );
}

/**
 * Eingabe oder Ergebnis — die Grundfarbe einer Karte.
 *
 * Die Ergebnisse stehen auf weissen Karten mit Haarlinie und weichem
 * Schatten (`.ui-karte`), die Eingaben auf vertieftem Stein ohne Schatten
 * (`.ui-eingabe`, index.css) — darauf heben sich die weissen Felder ab. Ohne
 * Farbton: Der Stil trennt ueber Flaeche und Tiefe, nicht ueber Farbe.
 *
 * Bewusst eine VARIANTE und keine ueber `klasse` nachgeschobene Klasse:
 * `.ui-karte` und `.ui-eingabe` haben dieselbe Spezifitaet, und welche
 * von beiden gewinnt, entscheidet dann die Reihenfolge im erzeugten
 * Stylesheet — nicht die Reihenfolge im Klassenstring. Das waere eine
 * Wette, keine Regel.
 */
export type Ton = 'ergebnis' | 'eingabe';

/**
 * Exportiert, weil auch Flaechen, die keine Karte sind, einen Ton tragen —
 * etwa das Band der Testphase (`ZugangsBand`). Dieselbe Flaeche an mehreren
 * Stellen abzuschreiben hiesse, dass sie beim naechsten Mal an einer
 * vergessen wird. Der Rechner traegt Eingaben inzwischen auf weissen
 * Karten wie die Mitarbeiterberatung.
 */
export const TON: Record<Ton, string> = {
  ergebnis: 'ui-karte',
  eingabe: 'ui-eingabe',
};

export function Karte(props: {
  titel: string; kopfzeile?: ReactNode; children: ReactNode; klasse?: string; ton?: Ton;
}) {
  return (
    <section className={`druckbereich ${TON[props.ton ?? 'ergebnis']} ${props.klasse ?? ''}`}>
      <header className="flex items-center justify-between border-b border-ui-linie px-4 py-3">
        <h2 className="text-base font-medium text-ui-tinte">{props.titel}</h2>
        {props.kopfzeile}
      </header>
      <div className="p-4">{props.children}</div>
    </section>
  );
}

/**
 * Schlichter Abschnitt ohne Kartenrahmen. Fuer Inhalte, die BEREITS in einer
 * Karte stecken — sonst entstuenden verschachtelte Kaesten.
 */
export function Abschnitt(props: {
  titel: string;
  children: ReactNode;
  /**
   * Macht den Abschnitt einklappbar. Ohne die Angabe bleibt er offen und
   * traegt wie bisher eine schlichte Ueberschrift — Bloecke aus zwei Feldern
   * einklappbar zu machen kostet nur einen Klick.
   */
  einklappbar?: boolean;
}) {
  const [offen, setOffen] = useState(true);
  if (!props.einklappbar) {
    return (
      <section className="druckbereich">
        <h3 className="mb-2 border-b border-ui-linie pb-1.5 text-sm font-medium text-ui-schiefer">
          {props.titel}
        </h3>
        {props.children}
      </section>
    );
  }

  /*
    `druck-kopf` am Knopf und `druck-inhalt` am Inhalt: Die Druckregeln in
    index.css blenden Bedienelemente aus und zeigen den Inhalt unabhaengig
    vom Zustand am Bildschirm — sonst fehlte ein zugeklappter Abschnitt im
    Ausdruck.
  */
  return (
    <section className="druckbereich">
      <button
        type="button"
        onClick={() => setOffen((v) => !v)}
        aria-expanded={offen}
        className="druck-kopf mb-2 flex w-full items-center justify-between gap-2 border-b border-ui-linie pb-1.5 text-left"
      >
        <span className="text-sm font-medium text-ui-schiefer">
          {props.titel}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ui-schiefer transition-transform print:hidden ${offen ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      <div className={`druck-inhalt ${offen ? 'block' : 'hidden'}`}>{props.children}</div>
    </section>
  );
}

/**
 * Einklappbare Karte.
 *
 * Die Ueberschrift sitzt IM Knopf. Damit sie im Druck nicht verschwindet,
 * traegt der Knopf die Klasse `druck-kopf` — die Druckregeln in index.css
 * nehmen ihn davon aus, dass Bedienelemente ausgeblendet werden. Der Inhalt
 * ist im Druck immer sichtbar, unabhaengig vom Zustand am Bildschirm.
 *
 * Abstaende und Titel wie die Karten der Mitarbeiterberatung (`Karte` aus
 * stil): Der Titel steht ueber dem Inhalt, ohne Trennlinie dazwischen.
 */
export function AkkordeonKarte(props: {
  titel: string;
  offen: boolean;
  onUmschalten: () => void;
  symbol?: ReactNode;
  kopfzeile?: ReactNode;
  children: ReactNode;
  klasse?: string;
  ton?: Ton;
}) {
  const eingabe = props.ton === 'eingabe';
  return (
    <section className={`overflow-hidden druckbereich ${TON[props.ton ?? 'ergebnis']} ${props.klasse ?? ''}`}>
      <button
        type="button"
        onClick={props.onUmschalten}
        aria-expanded={props.offen}
        className={`druck-kopf flex w-full items-center justify-between gap-3 px-5 py-5 text-left sm:px-7 sm:py-6 ${
          eingabe ? 'hover:bg-ui-linie/40' : 'hover:bg-ui-innen'
        }`}
      >
        <h2 className="flex items-center gap-2.5 text-lg font-medium tracking-[-0.01em] text-ui-tinte sm:text-xl">
          {props.symbol}
          {props.titel}
        </h2>
        <span className="flex items-center gap-3">
          {props.kopfzeile}
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ui-schiefer transition-transform print:hidden ${props.offen ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </span>
      </button>
      <div className={`px-5 pb-5 sm:px-7 sm:pb-7 ${props.offen ? 'block' : 'hidden'} druck-inhalt`}>{props.children}</div>
    </section>
  );
}

/**
 * Kennzahlkachel: grosser Wert, kleine Ueberschrift, optionale Fussnote.
 *
 * Steht hier statt im Vertrags-TUEV, weil die Seite zum Altersvorsorgedepot
 * dieselben Kennzahlen zeigt. Zwei Fassungen wuerden mit der Zeit
 * unterschiedlich aussehen.
 */
export function Kennzahl(props: {
  titel: string; wert: string; farbe?: string; fussnote?: string;
  /** Herleitung der Zahl; erscheint als Fragezeichen hinter der Ueberschrift. */
  info?: ReactNode;
}) {
  return (
    <div>
      <div className="mb-0.5 flex items-center text-xs text-ui-schiefer sm:mb-1 sm:text-sm">
        {props.titel}
        {props.info && <InfoPunkt titel={props.titel}>{props.info}</InfoPunkt>}
      </div>
      <div className={`text-base font-medium tabular-nums sm:text-lg ${props.farbe ?? 'text-ui-tinte'}`}>
        {props.wert}
      </div>
      {props.fussnote && <div className="mt-0.5 text-xs text-ui-schiefer">{props.fussnote}</div>}
    </div>
  );
}

/** Eine Zeile einer Gegenueberstellung: Beschriftung links, Betrag rechts. */
export function GegenueberZeile(props: {
  text: string;
  wert: string;
  farbe?: string;
  /** Herleitung der Zahl; erscheint als Fragezeichen hinter der Beschriftung. */
  info?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-ui-tinte/80">
        {props.text}
        {props.info && <InfoPunkt titel={props.text.replace(/^[−=]\s*/, '')}>{props.info}</InfoPunkt>}
      </span>
      <span className={`shrink-0 font-medium tabular-nums ${props.farbe ?? 'text-ui-tinte'}`}>
        {props.wert}
      </span>
    </div>
  );
}

export const euro = (n: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(
    Number.isFinite(n) ? n : 0,
  );

/**
 * Euro mit Cent, wenn es Cent gibt. Fuer eingegebene Beitraege: „86,96 €"
 * auf „87 €" gerundet stimmte mit dem eigenen Gehaltszettel nicht mehr ueberein.
 */
export const euroGenau = (n: number) => {
  const w = Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  const cent = !Number.isInteger(w);
  return new Intl.NumberFormat('de-DE', {
    style: 'currency', currency: 'EUR',
    minimumFractionDigits: cent ? 2 : 0, maximumFractionDigits: cent ? 2 : 0,
  }).format(w);
};

export const prozent = (n: number, stellen = 1) =>
  `${(Number.isFinite(n) ? n * 100 : 0).toLocaleString('de-DE', { maximumFractionDigits: stellen, minimumFractionDigits: stellen })} %`;

/**
 * Ein Prozentsatz mit so vielen Stellen, wie er hat — mindestens eine,
 * hoechstens zwei: 0,2 %, 0,07 %, 1,25 %. Fuer Saetze, die auf zwei Stellen
 * eingegeben werden (laufende Kosten eines Fonds); `prozent(n, 2)` schriebe
 * dort 0,20 %.
 */
export const prozentGenau = (n: number) =>
  `${(Number.isFinite(n) ? n * 100 : 0).toLocaleString('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 1 })} %`;

/**
 * Ein Fragezeichen neben einer Zahl, das ihre Herleitung zeigt.
 *
 * WARUM NICHT `title`: Das Attribut des Browsers erscheint erst nach einer
 * Sekunde Verharren, laesst sich nicht gestalten und ist auf einem Handy
 * ueberhaupt nicht erreichbar — dort gibt es kein Verharren.
 *
 * Deshalb ein echter Knopf: Er oeffnet bei Mauskontakt UND bei Tipp, und er
 * bleibt offen, bis man ihn schliesst. Auf dem Handy ist der Tipp der einzige
 * Weg; ohne ihn waere der Hinweis dort schlicht nicht vorhanden. Escape und
 * ein Klick daneben schliessen ihn wieder.
 *
 * DER TEXT SOLL DIE ECHTEN ZAHLEN TRAGEN, nicht die Regel im Allgemeinen.
 * „Der Grenzsteuersatz mindert den Beitrag" ist ein Lehrbuchsatz, den niemand
 * nachrechnen kann; „Ihr Beitrag von 150 EUR mindert Ihr zu versteuerndes
 * Einkommen von 35.216 EUR, der letzte Euro kostet dort 30 %" laesst sich
 * pruefen. Die Aufrufer setzen ihre Werte deshalb in den Text ein.
 *
 * Im Ausdruck entfaellt der Knopf: Auf Papier gibt es nichts aufzuklappen.
 */
export function InfoPunkt(props: {
  /** Worum es geht — steht fett ueber dem Text und im Vorlesetext des Knopfes. */
  titel: string;
  children: ReactNode;
}) {
  const [offen, setOffen] = useState(false);
  const w = useW();
  const eigen = useId();
  const id = `info${eigen}`;
  const knopfRef = useRef<HTMLButtonElement>(null);
  const blaseRef = useRef<HTMLSpanElement>(null);
  const [lage, setLage] = useState<{ top: number; left: number } | null>(null);

  /*
    Ein offener Hinweis schliesst bei Escape und bei einem Klick irgendwo
    sonst. Beide Zuhoerer haengen NUR solange dran, wie er offen ist — sonst
    laegen bei einem Dutzend Infopunkten auf der Seite ein Dutzend Zuhoerer
    auf dem Dokument, die alle nichts tun.
  */
  useEffect(() => {
    if (!offen) return;
    const zu = () => setOffen(false);
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') setOffen(false); };
    document.addEventListener('click', zu);
    document.addEventListener('keydown', taste);
    return () => {
      document.removeEventListener('click', zu);
      document.removeEventListener('keydown', taste);
    };
  }, [offen]);

  /*
    DIE LAGE WIRD GERECHNET, NICHT GESETZT.

    BEFUND: Die Blase war `absolute` und sass damit im Kasten ihrer Karte.
    Drei dieser Kaesten tragen `overflow-hidden` (damit der farbige Kopf die
    runden Ecken nicht ueberlaeuft) — und schnitten sie ab. Gemessen waren
    vom Hinweis an der Nettorendite noch 36 % zu sehen, von dem am
    Netto-Hebel 51 %; am Handy blieben bei der Foerderquote 64 %, weil die
    Blase seitlich ueber die Kartenkante lief.

    `useLayoutEffect` und nicht `useEffect`: Gerechnet werden muss, BEVOR der
    Browser zeichnet — sonst blitzt die Blase eine Bildfolge lang links oben
    auf und springt dann an ihren Platz.
  */
  useLayoutEffect(() => {
    if (!offen) return;

    const rechne = () => {
      const k = knopfRef.current?.getBoundingClientRect();
      const b = blaseRef.current?.getBoundingClientRect();
      if (!k || !b) return;

      const RAND = 8;   // Mindestabstand zum Bildschirmrand
      const LUFT = 6;   // Abstand zwischen Knopf und Blase

      // Waagerecht ueber dem Knopf gemittet, dann ins Sichtfenster geklemmt.
      const mitte = k.left + k.width / 2 - b.width / 2;
      const left = Math.min(Math.max(mitte, RAND), window.innerWidth - b.width - RAND);

      /*
        Senkrecht ueber den Knopf — und darunter, wenn oben nicht genug Platz
        ist. Ohne das Umklappen steht die Blase am oberen Bildschirmrand
        angeschlagen und verdeckt sich selbst.
      */
      // Unter einer oben klebenden Kopfleiste beginnt der sichtbare Bereich erst an ihrer Unterkante.
      const kopf = document.querySelector('header');
      const kopfUnten = kopf && getComputedStyle(kopf).position === 'sticky' ? kopf.getBoundingClientRect().bottom : 0;
      const obenPasst = k.top - b.height - LUFT >= Math.max(RAND, kopfUnten + 4);
      const top = obenPasst ? k.top - b.height - LUFT : k.bottom + LUFT;

      setLage({ top, left });
    };

    rechne();
    /*
      Beim Scrollen und bei Groessenaenderung neu rechnen: Eine `fixed`
      positionierte Blase bliebe sonst stehen, waehrend der Knopf unter ihr
      wegwandert. `capture: true`, damit auch Bildlaeufe INNERHALB eines
      Bereichs zaehlen — die steigen nicht bis zum Fenster auf.
    */
    window.addEventListener('scroll', rechne, true);
    window.addEventListener('resize', rechne);
    return () => {
      window.removeEventListener('scroll', rechne, true);
      window.removeEventListener('resize', rechne);
    };
  }, [offen]);

  // Beim Schliessen die Lage vergessen, damit die naechste Blase nicht kurz
  // an der Stelle der vorherigen erscheint.
  useEffect(() => { if (!offen) setLage(null); }, [offen]);

  return (
    <span className="inline-flex print:hidden">
      <button
        ref={knopfRef}
        type="button"
        aria-label={`${w('Erklärung', 'Explanation')}: ${props.titel}`}
        aria-expanded={offen}
        aria-controls={offen ? id : undefined}
        /*
          `stopPropagation`, weil der Zuhoerer oben JEDEN Klick im Dokument
          zum Schliessen nimmt — ohne ihn schloesse der eigene Klick den
          Hinweis im selben Moment wieder, in dem er aufgeht.

          UND ER OEFFNET, ER TOGGELT NICHT. Mit einem Toggle war der Hinweis
          nach jedem Klick ZU statt auf: Der Browser feuert vor dem Klick ein
          `mouseenter` — auch beim Tippen auf dem Handy —, das ihn bereits
          geoeffnet hat; der Klick kehrte das prompt wieder um. Geschlossen
          wird ueber Escape, einen Klick daneben oder das Verlassen mit der
          Maus; dafuer braucht es den Knopf nicht.
        */
        onClick={(e) => { e.stopPropagation(); setOffen(true); }}
        onMouseEnter={() => setOffen(true)}
        onMouseLeave={() => setOffen(false)}
        onFocus={() => setOffen(true)}
        onBlur={() => setOffen(false)}
        /*
          Groessere Tippflaeche (::after), ohne dass der Punkt waechst — am
          Telefon trifft der Daumen 18 px nicht. Nach unten nur wenig: Unter
          einer Beschriftung liegt das Feld, und wer das antippt, will tippen.
        */
        className="relative ml-1 inline-flex h-[18px] w-[18px] shrink-0 cursor-help items-center justify-center rounded-full border border-ui-feld-rand bg-white text-[10px] font-medium leading-none text-ui-schiefer after:absolute after:-inset-x-2 after:-bottom-1 after:-top-2 after:content-[''] hover:border-ui-schiefer hover:text-ui-tinte"
      >
        ?
      </button>
      {offen && createPortal(
        /*
          AM SEITENKOERPER, nicht in der Karte: Dort kann kein `overflow` sie
          mehr beschneiden. `fixed` allein reichte nicht — ein Vorfahre mit
          `transform`, `filter` oder `will-change` macht sich zum Bezugsrahmen,
          und dann klemmt es doch. Im Portal kann das nicht passieren.

          `pointer-events-none`, damit die Blase den Mauszeiger nicht abfaengt
          und `onMouseLeave` am Knopf zuverlaessig feuert. Bis die Lage
          gerechnet ist, bleibt sie unsichtbar — sie wird aber gerendert, denn
          ihre Hoehe ist es ja, die gemessen werden muss.
        */
        <span
          ref={blaseRef}
          id={id}
          role="tooltip"
          style={{ top: lage?.top ?? 0, left: lage?.left ?? 0, visibility: lage ? 'visible' : 'hidden' }}
          className="pointer-events-none fixed z-50 w-60 rounded-lg border border-ui-linie bg-white p-3 text-left text-xs font-normal leading-relaxed text-ui-tinte/80 shadow-lg print:hidden sm:w-72 [&_strong]:font-medium [&_strong]:text-ui-tinte"
        >
          <span className="mb-1 block text-xs font-medium text-ui-tinte">
            {props.titel}
          </span>
          {props.children}
        </span>,
        document.body,
      )}
    </span>
  );
}
