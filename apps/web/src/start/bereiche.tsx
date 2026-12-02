import { Route } from 'lucide-react';
import { paketDeckt, paketVon, type Bereich, type PaketId } from '@renten/schema/preise';
import { ARBEITGEBER, KUNDEN, type Seite } from '../components/Seitenleiste';
import { deckt, type Zugang } from '../store/zugang';

/**
 * Was auf der Startseite steht und was davon offen ist — ohne Oberflaeche,
 * damit es sich pruefen laesst.
 *
 * ZWEI BEREICHE, wie die Pakete sie trennen: die Rentenplanung fuer
 * Privatkunden und die Vorsorgemodelle fuer Arbeitgeber. Die Seiten selbst
 * kommen aus der Seitenleiste (`KUNDEN`, `ARBEITGEBER`) — eine Liste, zwei
 * Orte; der Rechner steht dort nicht, weil die Leiste in ihm sitzt.
 *
 * DER RIEGEL: Eine Seite ist offen, wenn das Paket ihren Bereich deckt — oder
 * wenn sie ohne Konto erreichbar ist (die Infoseite zum Altersvorsorgedepot).
 * Das ist ANZEIGE, keine Sperre: Gesperrt wird auf den Seiten selbst
 * (Zugangsschranke) und in der Datenbank.
 */

export interface StartSeite extends Seite {
  /** Der Hauptweg des Bereichs — bekommt den einen farbigen Knopf der Ansicht */
  haupt?: string;
}

export interface StartBereich {
  bereich: Bereich;
  titel: string;
  /** Fuer wen — steht leise ueber dem Titel */
  fuer: string;
  text: string;
  /** Das Paket, das nur diesen Bereich enthaelt */
  paket: PaketId;
  seiten: StartSeite[];
}

export const RENTENPLANER: StartSeite = {
  href: '/', titel: 'Rentenplaner', text: 'Die Beratungsstrecke bis zum Gutachten',
  symbol: <Route className="h-4 w-4" aria-hidden />,
  haupt: 'Beratung starten',
};

export const START_BEREICHE: readonly StartBereich[] = [
  {
    bereich: 'rente',
    titel: 'Rentenplanung',
    fuer: 'Für Ihre Privatkunden',
    text: 'Von der Bestandsaufnahme bis zum Gutachten.',
    paket: 'rente',
    seiten: [RENTENPLANER, ...KUNDEN],
  },
  {
    bereich: 'ag',
    titel: 'Arbeitgeber-Vorsorgemodelle',
    fuer: 'Für Ihre Firmenkunden',
    text: 'Betriebliche Altersversorgung und Krankenversicherung für die Belegschaft.',
    paket: 'ag',
    seiten: ARBEITGEBER,
  },
];

/**
 * Wonach die Startseite verriegelt: der Zugang des Kontos — oder, nur im
 * Entwurf, ein angenommenes Paket (`ansicht`).
 */
export interface Sicht {
  zugang: Zugang | null;
  ansicht?: PaketId | null;
}

/** Deckt die Sicht diesen Bereich? Ohne Zugang (lokal, ohne Konto-Dienst) ist alles offen — wie in der Zugangsschranke. */
export function bereichOffen({ zugang, ansicht }: Sicht, bereich: Bereich, jetzt = Date.now()): boolean {
  if (ansicht) return paketDeckt(ansicht, bereich);
  return !zugang || deckt(zugang, bereich, jetzt);
}

/** Ist diese Seite von der Startseite aus erreichbar? */
export function seiteOffen(sicht: Sicht, bereich: Bereich, seite: Seite, jetzt = Date.now()): boolean {
  return seite.oeffentlich === true || bereichOffen(sicht, bereich, jetzt);
}

/**
 * Warum ein Bereich zu ist und was ihn oeffnet — fuer den Riegel.
 * `agentur`: Der Zugang haengt an einer Agentur oder der bAV-Verwaltung; dort
 * gibt es kein Paket zu wechseln, nur ein eigenes zu buchen.
 */
export function riegelText({ zugang, ansicht }: Sicht, b: StartBereich): { warum: string; wie: string; agentur: boolean } {
  const agentur = !ansicht && (zugang?.quelle === 'agentur' || zugang?.quelle === 'verwaltung');
  if (agentur) {
    return {
      agentur,
      warum: 'Nicht in Ihrem Zugang',
      wie: 'Ihr Zugang umfasst die Arbeitgeber-Vorsorgemodelle und die bAV-Mitarbeiterberatung. Für die Rentenplanung '
        + 'brauchen Sie ein eigenes Paket.',
    };
  }
  const hat = ansicht ?? zugang?.paket ?? null;
  return {
    agentur,
    warum: 'Nicht in Ihrem Paket',
    wie: `${hat ? `Ihr Paket „${paketVon(hat).name}“ enthält diesen Bereich nicht. ` : ''}`
      + `Freigeschaltet mit „${paketVon(b.paket).name}“ oder „${paketVon('alles').name}“.`,
  };
}
