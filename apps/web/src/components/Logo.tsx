import { MARKE } from '../lib/marke';

/**
 * Die Marke „Zuvo“: DREI SCHICHTEN, die zusammen das Z bilden — die drei
 * Schichten der Altersvorsorge. Oben ein Balken in Tinte, in der Mitte die
 * schraege Schicht in Cyan, unten ein Balken in zurueckgenommenem Cyan.
 *
 * Zwei Formen aus denselben Teilen:
 *  - `Logo`: die Bildmarke allein, quadratisch — dort, wo kein Platz fuer das
 *    Wort ist („erstellt mit Zuvo“ im Druck, das Favicon traegt sie auch).
 *  - `Wortmarke`: das ganze Wort. Die Bildmarke IST das Z; u, v und o sind
 *    gezeichnet, nicht gesetzt — die Marke haengt an keiner Schrift.
 *
 * Feste Farben statt Rollen: Die Marke soll gleich bleiben, auch wenn eine
 * Seite ihre Rollen anders belegt. Das Cyan ist das „Cyan Signal“ der
 * Knoepfe (index.css, --ui-knopf). public/favicon.svg traegt dieselbe Marke
 * (dunkle Fassung auf Soot).
 */
const CYAN = '#3BA6F1';
const HELL = { tinte: '#0C0A09', unten: CYAN, untenDeckkraft: 0.4 };
/** Auf dunklem Grund: Tinte wird Weiss, die untere Schicht ein zurueckgenommenes Weiss. */
const DUNKEL = { tinte: '#FFFFFF', unten: '#FFFFFF', untenDeckkraft: 0.45 };

/** Die drei Schichten — im Raster 0…92 der Wortmarke. */
function Schichten({ dunkel }: { dunkel: boolean }) {
  const f = dunkel ? DUNKEL : HELL;
  return (
    <>
      <rect x="0" y="0" width="92" height="24" rx="5" fill={f.tinte} />
      <path d="M57 36 H90 L35 56 H2 Z" fill={CYAN} stroke={CYAN} strokeWidth="4" strokeLinejoin="round" />
      <rect x="0" y="68" width="92" height="24" rx="5" fill={f.unten} opacity={f.untenDeckkraft} />
    </>
  );
}

/** Die Bildmarke: das Z aus drei Schichten, quadratisch. */
export function Logo({ klasse = 'h-10 w-10', dunkel = false }: {
  klasse?: string;
  /** Fuer dunklen Grund wie im Favicon */
  dunkel?: boolean;
}) {
  return (
    <svg
      viewBox="-2 -2 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${klasse}`}
      role="img"
      aria-label={MARKE}
    >
      <Schichten dunkel={dunkel} />
    </svg>
  );
}

/**
 * Die Wortmarke „Zuvo“. Die Hoehe kommt aus `klasse` (etwa `h-6`), die
 * Breite folgt ihr im festen Verhaeltnis 402 : 96 — nie beide setzen.
 */
export function Wortmarke({ klasse = 'h-6', dunkel = false }: {
  klasse?: string;
  dunkel?: boolean;
}) {
  const tinte = (dunkel ? DUNKEL : HELL).tinte;
  return (
    <svg
      viewBox="-2 -2 402 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`w-auto shrink-0 ${klasse}`}
      role="img"
      aria-label={MARKE}
    >
      <Schichten dunkel={dunkel} />
      <g fill={tinte} stroke={tinte} strokeWidth="4" strokeLinejoin="round">
        <path d="M112 2 H132 V50 A20 20 0 0 0 172 50 V2 H192 V50 A40 40 0 0 1 112 50 Z" />
        <path d="M208 2 H231 L252 62 L273 2 H296 L263 90 H241 Z" />
      </g>
      <circle cx="352" cy="46" r="34" stroke={tinte} strokeWidth="24" />
    </svg>
  );
}
