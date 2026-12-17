import {
  useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode,
} from 'react';
import { euro } from '../components/Feld';
import { breakEvenText, euroMitVorzeichen, jahreText, prozentText } from './texte';
import type { LaufzeitZeile } from './vergleich';

/**
 * DIE KIPPPUNKT-KARTE — welche Depotrendite (nach Kosten) je Laufzeit noetig
 * ist, damit das Depot den Bausparvertrag einholt.
 *
 * Ueber der Linie liegt das Depot vorn, darunter der Bausparvertrag. Die
 * gestrichelte Linie ist die angenommene Depotrendite; wo sie die
 * Break-even-Linie schneidet, kippt der Vergleich (Ring). Der Punkt steht bei
 * den aktuellen Annahmen. Ein Klick in die Karte setzt Laufzeit und Rendite;
 * mit Fokus aendern die Pfeiltasten beides.
 *
 * Von Hand als SVG, wie die anderen Diagramme (`avd/Diagramme.tsx`). Gezeichnet
 * wird in der gemessenen Breite — ein skaliertes SVG schrumpfte am Telefon auch
 * seine Schrift. IM STIL DER BERATUNG: der Bausparvertrag in Tinte, das Depot
 * im Blau der Hervorhebung, die einzige Farbe. Welche Flaeche wem gehoert,
 * steht zusaetzlich in der Flaeche und in der Legende; die Zahlen gibt es als
 * Tabelle. Farben als Rollen aus index.css, im style-Attribut: SVG-Attribute
 * kennen keine CSS-Variablen.
 */
const DEPOT = 'rgb(var(--ui-neu))';
const TINTE = 'rgb(var(--ui-tinte))';
const SCHRIFT = 'rgb(var(--ui-schiefer))';
const ACHSE = 'rgb(var(--ui-asche))';
const RASTER = 'rgb(var(--ui-linie))';
const KARTE = 'rgb(var(--ui-karte))';

const RAND = { l: 46, r: 14, t: 12, b: 42 } as const;
/** Laufzeiten, die unter der Achse stehen */
const ACHSEN_JAHRE = [1, 5, 10, 15, 20, 25, 30] as const;
/** So lange bleibt die Auskunft nach einem Tipp stehen (ms) */
const TIPP_DAUER = 3500;

const f = (v: number) => v.toFixed(1);

export function KipppunktKarte({ reihe, jahre, renditeNetto, onWahl, onSchritt }: {
  /** Je Laufzeit ab 1 Jahr, lueckenlos */
  reihe: readonly LaufzeitZeile[];
  /** Die eingestellte Laufzeit */
  jahre: number;
  /** Die angenommene Depotrendite nach Kosten, als Dezimalzahl */
  renditeNetto: number;
  /** Ein Klick in die Karte: diese Laufzeit und diese Rendite nach Kosten (Dezimalzahl) uebernehmen */
  onWahl: (jahre: number, renditeNetto: number) => void;
  /** Pfeiltasten: Laufzeit oder Rendite um einen Schritt aendern */
  onSchritt: (was: 'jahre' | 'rendite', richtung: 1 | -1) => void;
}) {
  const kasten = useRef<HTMLDivElement>(null);
  const tipp = useRef<HTMLDivElement>(null);
  const zeit = useRef(0);
  const [breite, setBreite] = useState(0);
  const [zeiger, setZeiger] = useState<number | null>(null);
  const ausschnitt = useId().replace(/:/g, '');

  // Die Breite der Karte — beim ersten Zeichnen und bei jeder Aenderung.
  useLayoutEffect(() => {
    const k = kasten.current;
    if (!k) return;
    const messen = () => setBreite(Math.floor(k.clientWidth));
    messen();
    if (typeof ResizeObserver === 'undefined') return;
    const waechter = new ResizeObserver(messen);
    waechter.observe(k);
    return () => waechter.disconnect();
  }, []);
  useEffect(() => () => window.clearTimeout(zeit.current), []);

  const N = reihe.length;
  const W = Math.max(240, breite);
  const H = Math.round(Math.min(380, Math.max(250, W * 0.6)));
  const pw = W - RAND.l - RAND.r;
  const ph = H - RAND.t - RAND.b;
  const rN = renditeNetto * 100;
  const kurve = reihe.map((z) => z.breakEven * 100);
  const n = Math.min(N, Math.max(1, jahre));

  /*
    DIE HOEHE DER ACHSE folgt den Annahmen: mindestens bis 8 %, immer ueber die
    angenommene Rendite hinaus und — solange es im Rahmen bleibt — bis ueber
    die Break-even-Rendite der eingestellten Laufzeit. Bei sehr kurzen
    Laufzeiten liegt sie weit oben; dort endet die Achse bei 30 %.
  */
  const oben = Math.max(8, rN + 2.5, Math.min((kurve[n - 1] ?? 0) + 2, 30));
  const stufe = oben <= 12 ? 2 : oben <= 24 ? 4 : 5;
  const ymax = Math.ceil(oben / stufe) * stufe;
  const ymin = Math.min(0, Math.floor(rN / stufe) * stufe);
  const X = (j: number) => RAND.l + ((j - 1) / Math.max(1, N - 1)) * pw;
  const Y = (v: number) => RAND.t + ((ymax - v) / (ymax - ymin)) * ph;
  const begrenzt = (v: number) => Math.max(ymin - 5, Math.min(ymax + 30, v));
  const yT = RAND.t;
  const yB = RAND.t + ph;
  const x0 = X(1);
  const x1 = X(N);
  const linie = kurve.map((v, i) => `${i ? 'L' : 'M'}${f(X(i + 1))} ${f(Y(begrenzt(v)))}`).join(' ');
  /** Die Hoehe der Break-even-Linie an einer Stelle der Breite */
  const linieBei = (px: number) => {
    const j = Math.max(1, Math.min(N, 1 + ((px - RAND.l) / pw) * (N - 1)));
    const i = Math.min(N - 2, Math.floor(j) - 1);
    const t = j - 1 - i;
    return Y(begrenzt(kurve[i]! + (kurve[i + 1]! - kurve[i]!) * t));
  };
  const yR = Y(rN);
  const xP = X(n);

  const raster: number[] = [];
  for (let v = ymin; v <= ymax + 1e-9; v += stufe) raster.push(v);

  /*
    DIE NAMEN IN DEN FLAECHEN stehen nur, wo sie frei stehen: nicht auf der
    Break-even-Linie, nicht auf der gestrichelten Linie und nicht auf dem Punkt.
    Die Legende darunter nennt beide immer.
  */
  const frei = (xa: number, xb: number, ya: number, yb: number) =>
    (yR < ya - 8 || yR > yb + 8) && !(xP > xa - 10 && xP < xb + 10 && yR > ya - 10 && yR < yb + 10);
  const dxb = x1 - 6;
  const dxa = dxb - 84;
  const dya = yT + 8;
  const depotName = linieBei(dxa) > dya + 16 + 6 && frei(dxa, dxb, dya, dya + 16);
  const bya = yB - 8 - 16;
  const bxa = x0 + 8;
  const bausparName = ['Bausparvertrag vorn', 'Bausparen vorn'].find((name) => {
    const bxb = bxa + 16 + name.length * 6.7;
    return bxb < x1 && linieBei(bxb) < bya - 6 && frei(bxa, bxb, bya, yB - 8);
  });

  // Der Kipppunkt: wo die Break-even-Linie unter die angenommene Rendite faellt.
  let kippX: number | null = null;
  for (let i = 0; i < N - 1; i++) {
    if (kurve[i]! > rN && kurve[i + 1]! <= rN) {
      kippX = X(i + 1 + (kurve[i]! - rN) / (kurve[i]! - kurve[i + 1]!));
      break;
    }
  }

  const gezeigt = zeiger !== null ? reihe[zeiger - 1] : undefined;

  // Die Auskunft neben den Zeiger, ohne ueber den Rand zu ragen — ihre Breite kennt erst der Browser.
  useLayoutEffect(() => {
    const t = tipp.current;
    if (!t || zeiger === null) return;
    const hx = X(zeiger);
    const tw = t.offsetWidth;
    let links = hx + 12;
    if (links + tw > W - 2) links = hx - 12 - tw;
    t.style.left = `${Math.max(2, Math.min(W - tw - 2, links))}px`;
  });

  const ort = (e: { clientX: number; clientY: number }) => {
    const r = kasten.current!.getBoundingClientRect();
    const j = Math.max(1, Math.min(N, Math.round(1 + ((e.clientX - r.left - RAND.l) / pw) * (N - 1))));
    const v = ymax - ((e.clientY - r.top - RAND.t) / ph) * (ymax - ymin);
    return { j, v };
  };
  const hatFokus = () => document.activeElement === kasten.current;

  const taste = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const richtung = e.key === 'ArrowRight' ? 1 : -1;
      setZeiger(Math.max(1, Math.min(N, n + richtung)));
      onSchritt('jahre', richtung);
    } else {
      onSchritt('rendite', e.key === 'ArrowUp' ? 1 : -1);
    }
  };

  const schrift = { fontSize: 12, fill: SCHRIFT } as const;
  const stark = { fontSize: 12, fontWeight: 600, fill: TINTE } as const;

  return (
    <div
      ref={kasten}
      tabIndex={0}
      role="group"
      aria-label="Kipppunkt-Karte. Pfeiltasten links und rechts ändern die Laufzeit, oben und unten die Depotrendite."
      className="relative cursor-crosshair touch-manipulation select-none rounded-lg"
      style={{ minHeight: breite ? undefined : 250 }}
      onPointerMove={(e) => {
        if (e.pointerType === 'touch') return;
        const { j } = ort(e);
        if (j !== zeiger) setZeiger(j);
      }}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch' && !hatFokus()) setZeiger(null); }}
      onClick={(e) => {
        const { j, v } = ort(e);
        setZeiger(j);
        onWahl(j, v / 100);
        window.clearTimeout(zeit.current);
        zeit.current = window.setTimeout(() => { if (!hatFokus()) setZeiger(null); }, TIPP_DAUER);
      }}
      onFocus={() => setZeiger(n)}
      onBlur={() => setZeiger(null)}
      onKeyDown={taste}
    >
      {breite > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" className="block"
          aria-label="Break-even-Rendite des Depots je Laufzeit">
          <defs>
            <clipPath id={ausschnitt}><rect x={x0} y={yT} width={pw} height={ph} /></clipPath>
          </defs>

          {/* Die beiden Flaechen: ueber der Linie das Depot, darunter der Bausparvertrag. */}
          <g clipPath={`url(#${ausschnitt})`}>
            <path d={`${linie} L${f(x1)} ${yT - 40} L${f(x0)} ${yT - 40} Z`} style={{ fill: DEPOT }} opacity={0.14} />
            <path d={`${linie} L${f(x1)} ${yB + 40} L${f(x0)} ${yB + 40} Z`} style={{ fill: TINTE }} opacity={0.06} />
          </g>

          {/* Raster und Achsen — leise. Die Beschriftung weicht der Zahl an der gestrichelten Linie. */}
          {raster.map((v) => (
            <g key={v}>
              <line x1={x0} x2={x1} y1={f(Y(v))} y2={f(Y(v))} style={{ stroke: RASTER }} strokeWidth={1} />
              {Math.abs(Y(v) - yR) > 15 && (
                <text x={RAND.l - 8} y={f(Y(v) + 4)} textAnchor="end" style={schrift}>{prozentText(v / 100, 0)}</text>
              )}
            </g>
          ))}
          <line x1={x0} x2={x1} y1={f(Y(Math.max(0, ymin)))} y2={f(Y(Math.max(0, ymin)))} style={{ stroke: ACHSE }} strokeWidth={1} />
          {ACHSEN_JAHRE.filter((j) => j <= N).map((j) => (
            <text key={j} x={f(X(j))} y={yB + 17} textAnchor="middle" style={schrift}>{j}</text>
          ))}
          <text x={f(x0 + pw / 2)} y={H - 4} textAnchor="middle" style={schrift}>Jahre bis zur Verwendung</text>

          {/* Die Break-even-Linie */}
          <g clipPath={`url(#${ausschnitt})`}>
            <path d={linie} fill="none" style={{ stroke: TINTE }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </g>

          {depotName && (
            <>
              <rect x={f(dxa)} y={dya + 3} width={10} height={10} rx={2} style={{ fill: DEPOT }} />
              <text x={f(dxa + 16)} y={dya + 12.5} style={stark}>Depot vorn</text>
            </>
          )}
          {bausparName && (
            <>
              <rect x={f(bxa)} y={bya + 3} width={10} height={10} rx={2} style={{ fill: TINTE }} />
              <text x={f(bxa + 16)} y={bya + 12.5} style={stark}>{bausparName}</text>
            </>
          )}

          {/* Die angenommene Depotrendite nach Kosten */}
          <line x1={x0} x2={x1} y1={f(yR)} y2={f(yR)} style={{ stroke: SCHRIFT }} strokeWidth={1.5} strokeDasharray="6 4" />
          <text x={RAND.l - 8} y={f(yR + 4)} textAnchor="end" style={stark}>{prozentText(renditeNetto)}</text>

          {kippX !== null && (
            <circle cx={f(kippX)} cy={f(yR)} r={5} style={{ fill: KARTE, stroke: TINTE }} strokeWidth={2} />
          )}

          {/* Der Zeiger: eine Laufzeit und ihr Punkt auf der Linie */}
          {zeiger !== null && gezeigt && (
            <>
              <line x1={f(X(zeiger))} x2={f(X(zeiger))} y1={yT} y2={yB} style={{ stroke: ACHSE }} strokeWidth={1} />
              {kurve[zeiger - 1]! <= ymax && kurve[zeiger - 1]! >= ymin && (
                <circle cx={f(X(zeiger))} cy={f(Y(kurve[zeiger - 1]!))} r={4} style={{ fill: TINTE, stroke: KARTE }} strokeWidth={2} />
              )}
            </>
          )}

          {/* Die aktuellen Annahmen */}
          <circle cx={f(xP)} cy={f(yR)} r={6.5} style={{ fill: TINTE, stroke: KARTE }} strokeWidth={2} />
        </svg>
      )}

      {gezeigt && (
        <div
          ref={tipp}
          role="presentation"
          className="pointer-events-none absolute top-2 z-10 w-max max-w-[15rem] rounded-lg border border-ui-linie bg-ui-karte px-3 py-2 text-xs leading-relaxed text-ui-schiefer shadow-md"
        >
          <div className="font-medium text-ui-tinte">{jahreText(gezeigt.jahre)} bis zur Verwendung</div>
          <div className="flex items-baseline gap-1.5">
            <span aria-hidden className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full bg-ui-tinte" />
            <span><b className="font-semibold tabular-nums text-ui-tinte">{breakEvenText(gezeigt.breakEven, 2)}</b> Break-even-Rendite</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span aria-hidden className={`h-2 w-2 shrink-0 translate-y-[-1px] rounded-[2px] ${gezeigt.vorsprungDepot >= 0 ? 'bg-ui-neu' : 'bg-ui-tinte'}`} />
            <span>
              <b className="font-semibold tabular-nums text-ui-tinte">{euro(Math.abs(gezeigt.vorsprungDepot))}</b>{' '}
              Vorsprung {gezeigt.vorsprungDepot >= 0 ? 'Depot' : 'Bausparvertrag'} bei {prozentText(renditeNetto)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Die Legende der Karte — jedes Zeichen so, wie es in der Karte steht. */
export function KipppunktLegende() {
  const Eintrag = ({ zeichen, children }: { zeichen: ReactNode; children: ReactNode }) => (
    <li className="flex items-center gap-2">{zeichen}{children}</li>
  );
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ui-schiefer">
      <Eintrag zeichen={<span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-ui-neu" />}>Depot vorn</Eintrag>
      <Eintrag zeichen={<span aria-hidden className="h-2.5 w-2.5 rounded-[2px] bg-ui-tinte" />}>Bausparvertrag vorn</Eintrag>
      <Eintrag zeichen={<span aria-hidden className="h-0.5 w-5 rounded-full bg-ui-tinte" />}>Break-even-Linie</Eintrag>
      <Eintrag zeichen={<span aria-hidden className="w-5 border-t-2 border-dashed border-ui-schiefer" />}>
        Angenommene Depotrendite nach Kosten
      </Eintrag>
      <Eintrag zeichen={<span aria-hidden className="h-2.5 w-2.5 rounded-full bg-ui-tinte" />}>Aktuelle Annahmen</Eintrag>
      <Eintrag zeichen={<span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-ui-tinte bg-ui-karte" />}>Kipppunkt</Eintrag>
    </ul>
  );
}

/** Dieselben Werte als Tabelle — die eingestellte Laufzeit hervorgehoben. */
export function LaufzeitTabelle({ reihe, jahre }: { reihe: readonly LaufzeitZeile[]; jahre: number }) {
  const kopf = 'border-b border-ui-linie px-2 py-1.5 text-right font-medium text-ui-schiefer first:text-left';
  const zelle = 'border-b border-ui-linie px-2 py-1.5 text-right first:text-left';
  return (
    // Am Telefon sind fuenf Spalten breiter als die Karte: Der Bereich scrollt dann quer und ist dafuer mit der Tastatur erreichbar.
    <div role="region" aria-label="Werte je Laufzeit" tabIndex={0} className="overflow-x-auto rounded">
      <table className="w-full min-w-[26rem] border-collapse text-sm tabular-nums">
        <thead>
          <tr>
            <th scope="col" className={kopf}>Jahre</th>
            <th scope="col" className={kopf}>Break-even</th>
            <th scope="col" className={kopf}>Bausparvertrag</th>
            <th scope="col" className={kopf}>Depot</th>
            <th scope="col" className={kopf}>Vorsprung Depot</th>
          </tr>
        </thead>
        <tbody>
          {reihe.map((z) => (
            <tr key={z.jahre} className={z.jahre === jahre ? 'font-semibold text-ui-tinte' : 'text-ui-tinte'}
              aria-current={z.jahre === jahre ? 'true' : undefined}>
              <td className={zelle}>{z.jahre}</td>
              <td className={zelle}>{breakEvenText(z.breakEven, 2)}</td>
              <td className={zelle}>{euro(z.bauspar)}</td>
              <td className={zelle}>{euro(z.depot)}</td>
              <td className={zelle}>{euroMitVorzeichen(z.vorsprungDepot)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
