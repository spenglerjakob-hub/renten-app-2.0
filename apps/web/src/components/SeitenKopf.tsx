import type { ReactNode } from 'react';
import { Wortmarke } from './Logo';
import { useAnsprache } from './Ansprache';

/**
 * Die Kopfzeile der Unterseiten (Schnellrechnung, Preise, Arbeitgeber-
 * Seiten, Vorsorge-Check, Rechtstexte, Anmeldung, Mitarbeiterberatung).
 *
 * EINE Fassung fuer alle: Vorher trugen manche Seiten den Spruch unter dem
 * Namen, andere nicht, und der Name war mal Link, mal nicht. Die Breite
 * folgt dem Inhalt der Seite, damit Logo und Ueberschrift buendig stehen.
 *
 * Der Name IST das Logo: die Wortmarke, deren Z die drei Schichten bilden
 * (components/Logo.tsx) — kein Bild neben einem gesetzten Namen mehr.
 *
 * Hell, ohne eigene Flaeche: Der Stil kennt keine dunklen Leisten — der Kopf
 * steht auf der Flaeche der Seite, wie im Druck.
 *
 * Der Spruch folgt der Ansprache der Seite: Die Depot-Seite duzt („Deine
 * Zukunft“), alle anderen setzen keine und bleiben beim „Ihre Zukunft“.
 */
export function SeitenKopf({ breite = 'max-w-6xl', verlinkt = false, rechts, klasse = '', innen = '' }: {
  /** Tailwind-Klasse der Inhaltsbreite, gleich der von <main> */
  breite?: string;
  /**
   * Name als Link zur Startseite. Nicht auf dem Vorsorge-Check: Der Kunde
   * des Beraters soll nicht in dessen Rechner geraten.
   */
  verlinkt?: boolean;
  /** Bedienelemente rechts (Anmelden, Abmelden …) */
  rechts?: ReactNode;
  /** Zusaetzliche Klassen am <header>, etwa fuer den Druck */
  klasse?: string;
  /** Zusaetzliche Klassen an der inneren Zeile */
  innen?: string;
}) {
  const an = useAnsprache();
  const name = <Wortmarke klasse="block h-[22px] print:h-4" />;
  return (
    <header className={`text-ui-tinte ${klasse}`}>
      <div className={`mx-auto flex ${breite} items-center gap-3 px-4 py-4 sm:px-6 ${innen}`}>
        <div className="min-w-0 flex-1">
          {verlinkt ? <a href="/" className="inline-block rounded-sm">{name}</a> : name}
          <p className="mt-1 text-xs text-ui-schiefer print:hidden">{an.Dein('e')} Zukunft. Smart geplant.</p>
        </div>
        {rechts}
      </div>
    </header>
  );
}
