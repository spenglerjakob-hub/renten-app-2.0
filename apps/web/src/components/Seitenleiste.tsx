import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Briefcase, CalendarDays, Check, ClipboardList, Copy, ExternalLink, FileSearch, HandCoins, HeartPulse, Home, LineChart, Scale,
  SlidersHorizontal, Users, X,
} from 'lucide-react';
import { RechtsLinks } from './RechtsLinks';
import { beraterLink } from '../lib/berater-link';
import { meinBeraterLink, type MeinBeraterLink } from '../lib/berater-link-konto';

/**
 * Seitenleiste des Rechners: Konto und Vorsorge-Check (als Fenster), die
 * Etappen der Beratung und die eigenstaendigen Seiten fuer Kunden und
 * Arbeitgeber.
 *
 * WARUM AUSKLAPPBAR und nicht als feste Spalte: Die Hauptseite ist ein
 * zentriertes Raster aus Eingaben und Ergebnis. Eine dauerhafte Spalte
 * haette beides gestaucht — gerade auf dem Laptop, auf dem Berater im
 * Gespraech arbeiten.
 *
 * Die anderen Seiten oeffnen in einem neuen Tab, damit der Rechner mit allen
 * Eingaben offen bleibt. „Link kopieren" nur bei Seiten, die ohne Konto
 * erreichbar sind — ein weitergeschickter Link auf eine geschuetzte Seite
 * fuehrte beim Empfaenger nur zur Anmeldemaske.
 */

export interface Abschnitt {
  id: string;
  text: string;
  symbol: ReactNode;
  /** Vor dem Scrollen ausfuehren, etwa um eine eingeklappte Karte zu oeffnen */
  beiSprung?: () => void;
}

/**
 * Ein Werkzeug, das ein Fenster oeffnet statt zu springen — Konto und
 * Vorsorge-Check. Beide werden in jeder Etappe gebraucht: gespeichert wird
 * oft erst am Ende, ein Kunden-Link geht jederzeit raus.
 */
export interface Werkzeug {
  text: string;
  /** Zweite, kleine Zeile — etwa mit wem man angemeldet ist */
  zusatz?: string;
  symbol: ReactNode;
  /** Kleine dunkle Marke hinter dem Titel, etwa „2 eingegangen" */
  marke?: string;
  onOeffnen: () => void;
}

export interface Seite {
  href: string;
  titel: string;
  text: string;
  symbol: ReactNode;
  /** Ohne Konto erreichbar — nur dann lohnt das Weiterschicken des Links */
  oeffentlich?: boolean;
  /**
   * Die Seite nimmt Beratungsanfragen entgegen: Der Link, den der Berater
   * hier oeffnet oder kopiert, traegt seinen Code (`lib/berater-link.ts`) —
   * Anfragen von dort gehen dann an ihn und an niemanden sonst.
   */
  persoenlich?: boolean;
}

export const KUNDEN: Seite[] = [
  {
    href: '/vorsorge-check', titel: 'Vorsorge-Check', text: 'Angaben Schritt für Schritt erfassen',
    symbol: <ClipboardList className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/vertragspruefung', titel: 'Vertragsprüfung', text: 'Verträge und Kinderpolicen prüfen',
    symbol: <FileSearch className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/altersvorsorgedepot', titel: 'Altersvorsorgedepot', text: 'Zulagen und Kapital ab 2027', oeffentlich: true, persoenlich: true,
    symbol: <LineChart className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/bausparen-oder-depot', titel: 'Bausparen oder Depot', text: 'Ab wann das Depot den Bausparvertrag schlägt',
    symbol: <Home className="h-4 w-4" aria-hidden />,
  },
];

/**
 * DIE TERMINBUCHUNG (`public/termin/`) steht bei den Seiten fuer Kunden, aber
 * NICHT in `KUNDEN`: Die Liste sagt auch, was ein Paket enthaelt (Sperrseite,
 * Startseite) — die Terminbuchung haengt an keinem Paket, jedes Konto richtet
 * sich seine Buchungsseite ein. Der Schraegstrich am Ende gehoert dazu: Die
 * Seite ist ein Ordner, kein Eintrag bei den Umschreibungsregeln.
 * Kein „Link kopieren“: Was der Berater weitergibt, ist sein eigener
 * Buchungslink — der steht auf der Seite selbst.
 */
export const TERMINBUCHUNG: Seite = {
  href: '/termin/', titel: 'Terminbuchung', text: 'Kunden buchen über Ihren eigenen Link',
  symbol: <CalendarDays className="h-4 w-4" aria-hidden />,
};

export const ARBEITGEBER: Seite[] = [
  {
    href: '/zuschussmodell', titel: 'Zuschussmodell', text: '50 % Zuschuss, ein Vertrag',
    symbol: <HandCoins className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/festbetrag', titel: 'Festbetrag-Modell', text: '50 € für jeden, der 50 € einzahlt',
    symbol: <Scale className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/individuelles-modell', titel: 'Individuelles Modell', text: 'Stufen und Prozente frei kombinieren',
    symbol: <SlidersHorizontal className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/mitarbeiterberatung', titel: 'bAV-Mitarbeiterberatung', text: 'Jeden Mitarbeiter beraten, mit Unterlagen',
    symbol: <Users className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/bkv', titel: 'Betriebliche Krankenversicherung', text: 'Gesundheit als steuerfreier Sachbezug',
    symbol: <HeartPulse className="h-4 w-4" aria-hidden />,
  },
  {
    href: '/geschaeftsfuehrer-versorgung', titel: 'Geschäftsführerversorgung', text: 'Betriebsrente für den Gesellschafter-Geschäftsführer',
    symbol: <Briefcase className="h-4 w-4" aria-hidden />,
  },
];

export function Seitenleiste(props: {
  offen: boolean;
  onSchliessen: () => void;
  abschnitte: Abschnitt[];
  werkzeuge?: Werkzeug[];
}) {
  const { offen, onSchliessen } = props;
  const schliessenRef = useRef<HTMLButtonElement>(null);
  const leisteRef = useRef<HTMLElement>(null);

  /*
    Zugeklappt ist die Leiste nur aus dem Bild geschoben, nicht weg. `inert`
    nimmt dann alles darin aus der Tab-Reihenfolge und aus dem Vorlesebaum —
    auch die Links im Fuss und den scrollbaren Bereich selbst, die sonst per
    Tab im unsichtbaren Menue landeten. Als Eigenschaft gesetzt, nicht als
    Attribut: React 18 kennt `inert` noch nicht. Vor dem Fokus unten
    (Layout-Effekt laeuft zuerst), denn in einem inerten Bereich greift kein Fokus.
  */
  useLayoutEffect(() => {
    if (leisteRef.current) leisteRef.current.inert = !offen;
  }, [offen]);

  useEffect(() => {
    if (!offen) return;
    schliessenRef.current?.focus();
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') onSchliessen(); };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [offen, onSchliessen]);

  const springe = (a: Abschnitt) => {
    a.beiSprung?.();
    onSchliessen();
    // Einen Takt warten: Eine gerade aufgeklappte Karte muss erst stehen,
    // sonst landet der Sprung an der alten Hoehe.
    requestAnimationFrame(() => {
      document.getElementById(a.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const oeffne = (w: Werkzeug) => {
    onSchliessen();
    /*
      Den Fokus loesen, bevor das Fenster aufgeht: Es merkt sich das zuletzt
      fokussierte Element und kehrt beim Schliessen dorthin zurueck — das
      waere sonst ein Knopf in der gerade zugeklappten Leiste.
    */
    (document.activeElement as HTMLElement | null)?.blur();
    w.onOeffnen();
  };

  return (
    <div className={`print:hidden ${offen ? '' : 'pointer-events-none'}`}>
      <div
        aria-hidden
        onClick={onSchliessen}
        className={`fixed inset-0 z-[60] bg-ui-tinte/40 transition-opacity ${offen ? 'opacity-100' : 'opacity-0'}`}
      />
      <nav
        ref={leisteRef}
        role="dialog"
        aria-modal="true"
        aria-label="Übersicht"
        aria-hidden={!offen}
        // Der Schatten nur offen: Eingeklappt fiel er sonst als grauer Streifen an den linken Bildrand.
        className={`fixed inset-y-0 left-0 z-[61] flex w-80 max-w-[85vw] flex-col overflow-y-auto border-r border-ui-linie bg-ui-karte text-ui-tinte transition-transform ${
          offen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-ui-linie px-4 py-3">
          <span className="ui-titel text-lg font-normal text-ui-tinte">Übersicht</span>
          <button
            ref={schliessenRef}
            type="button"
            onClick={onSchliessen}
            aria-label="Übersicht schließen"
            tabIndex={offen ? 0 : -1}
            className="rounded-full p-1.5 text-ui-schiefer hover:bg-ui-innen hover:text-ui-tinte"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {props.werkzeuge && props.werkzeuge.length > 0 && (
          <Gruppe titel="Konto & Kunden">
            {props.werkzeuge.map((w) => (
              <li key={w.text}>
                <button
                  type="button"
                  onClick={() => oeffne(w)}
                  tabIndex={offen ? 0 : -1}
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-ui-innen"
                >
                  <span className="mt-0.5 text-ui-schiefer">{w.symbol}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-ui-tinte">
                      {w.text}
                      {/* Im Textfluss, nicht rechts daneben: sonst bricht der Titel in drei Zeilen um. */}
                      {w.marke && (
                        <span className="ml-1.5 inline-block whitespace-nowrap rounded-full bg-ui-dunkel px-2 py-0.5 align-middle text-[10px] font-medium leading-none text-white">
                          {w.marke}
                        </span>
                      )}
                    </span>
                    {w.zusatz && <span className="block truncate text-xs leading-snug text-ui-schiefer">{w.zusatz}</span>}
                  </span>
                </button>
              </li>
            ))}
          </Gruppe>
        )}

        <Gruppe titel="Auf dieser Seite">
          {props.abschnitte.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => springe(a)}
                tabIndex={offen ? 0 : -1}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-ui-tinte hover:bg-ui-innen"
              >
                <span className="text-ui-schiefer">{a.symbol}</span>
                {a.text}
              </button>
            </li>
          ))}
        </Gruppe>

        <Gruppe titel="Für Kunden">
          {KUNDEN.map((s) => <SeitenLink key={s.href} seite={s} fokussierbar={offen} />)}
          <SeitenLink seite={TERMINBUCHUNG} fokussierbar={offen} />
        </Gruppe>

        <Gruppe titel="Für Arbeitgeber">
          {ARBEITGEBER.map((s) => <SeitenLink key={s.href} seite={s} fokussierbar={offen} />)}
        </Gruppe>

        <p className="mt-auto px-4 pb-2 pt-6 text-xs leading-relaxed text-ui-schiefer">
          Die Seiten öffnen in einem neuen Tab — der Rechner bleibt mit allen Eingaben offen. Ohne Konto
          erreichbar sind nur das Altersvorsorgedepot, der persönliche Link aus den Check-Anfragen und Ihr
          Buchungslink aus der Terminbuchung.
        </p>
        <RechtsLinks klasse="px-4 pb-4" />
      </nav>
    </div>
  );
}

function Gruppe({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <div className="px-2 pt-4">
      <h2 className="px-3 pb-1 text-xs font-medium text-ui-schiefer">{titel}</h2>
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

function SeitenLink({ seite, fokussierbar }: { seite: Seite; fokussierbar: boolean }) {
  /** null: nichts kopiert. `an`: wohin Anfragen ueber den kopierten Link gehen — null beim allgemeinen Link. */
  const [kopiert, setKopiert] = useState<{ an: string | null } | null>(null);
  /*
    DER EIGENE LINK wird geholt, sobald die Leiste aufgeht — nicht erst beim
    Klick: Safari erlaubt das Schreiben in die Zwischenablage nur unmittelbar
    im Klick, ein Abruf dazwischen liesse das Kopieren scheitern. Kommt keiner
    (kein Konto, nicht erreichbar), bleibt es beim allgemeinen Link.
  */
  const [eigen, setEigen] = useState<MeinBeraterLink | null>(null);
  useEffect(() => {
    if (!seite.persoenlich || !fokussierbar || eigen) return;
    let aktiv = true;
    void meinBeraterLink().then((l) => { if (aktiv && l) setEigen(l); });
    return () => { aktiv = false; };
  }, [seite.persoenlich, fokussierbar, eigen]);

  const link = eigen
    ? beraterLink(seite.href, eigen.code, window.location.origin)
    : new URL(seite.href, window.location.origin).toString();
  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setKopiert({ an: eigen?.email ?? null });
      setTimeout(() => setKopiert(null), seite.persoenlich ? 8000 : 2000);
    } catch { /* Zwischenablage gesperrt — der Link steht ja da */ }
  };
  return (
    <li>
      <div className="flex items-stretch gap-1">
        <a
          href={eigen ? link : seite.href}
          target="_blank"
          rel="noopener"
          tabIndex={fokussierbar ? 0 : -1}
          className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg px-3 py-2 hover:bg-ui-innen"
        >
          <span className="mt-0.5 text-ui-schiefer">{seite.symbol}</span>
          <span className="min-w-0">
            <span className="flex items-center gap-1 text-sm font-medium text-ui-tinte">
              {seite.titel} <ExternalLink className="h-3 w-3 text-ui-schiefer" aria-hidden />
            </span>
            <span className="block text-xs leading-snug text-ui-schiefer">{seite.text}</span>
          </span>
        </a>
        {seite.oeffentlich && <button
          type="button"
          onClick={() => void kopieren()}
          tabIndex={fokussierbar ? 0 : -1}
          aria-label={`Link zu ${seite.titel} kopieren`}
          title={kopiert ? 'Kopiert' : seite.persoenlich && eigen ? 'Ihren persönlichen Link kopieren' : 'Link kopieren'}
          className="shrink-0 rounded-lg px-2 text-ui-schiefer hover:bg-ui-innen hover:text-ui-tinte"
        >
          {kopiert ? <Check className="h-4 w-4 text-ui-tinte" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        </button>}
      </div>
      {/* Wohin Anfragen ueber den kopierten Link gehen — der Berater soll es wissen, bevor er ihn verschickt. */}
      {seite.persoenlich && kopiert && (
        <p role="status" className="px-3 pb-1.5 pl-[2.375rem] text-xs leading-snug text-ui-tinte">
          {kopiert.an
            ? <>Ihr persönlicher Link ist kopiert. Beratungsanfragen von dort gehen an <span className="break-all font-medium">{kopiert.an}</span>.</>
            : 'Allgemeiner Link kopiert — ohne Ihre Adresse. Ihr persönlicher Link ließ sich gerade nicht laden.'}
        </p>
      )}
    </li>
  );
}
