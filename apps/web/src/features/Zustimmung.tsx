import { useState } from 'react';
import { FileCheck, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { FRUEHERER_NAME, MARKE } from '../lib/marke';
import { UNTERNEHMER_SATZ, zustimmungDaten } from '../lib/nutzungsbedingungen';
import { useAuth } from '../store/auth';
import { Rahmen } from './Anmeldung';
import { RechtsLinks } from '../components/RechtsLinks';
import { EINLEITUNG, FEHLER, KNOPF, LINK, Titel } from '../components/stil';

/**
 * Einmalige Zustimmung zu den Nutzungsbedingungen — fuer Konten, die vor
 * ihrer Einfuehrung angelegt wurden, und nach jeder neuen Fassung.
 * Neue Konten stimmen schon bei der Registrierung zu.
 *
 * Mit der Zustimmung kommt die Vereinbarung zur Auftragsverarbeitung
 * zustande (Anlage der Bedingungen) — deshalb nennt die Einleitung sie. Und
 * wie bei der Registrierung bestaetigt das Konto, beruflich zu handeln.
 */
export function Zustimmung({ onFertig }: { onFertig: () => void }) {
  const abmelden = useAuth((s) => s.abmelden);
  const [haken, setHaken] = useState(false);
  const [unternehmer, setUnternehmer] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);

  const zustimmen = async () => {
    if (!supabase) return;
    setLaedt(true);
    setFehler(null);
    const { error } = await supabase.auth.updateUser({ data: zustimmungDaten() });
    setLaedt(false);
    if (error) setFehler('Das hat nicht geklappt. Bitte versuchen Sie es noch einmal.');
    else onFertig();
  };

  return (
    <Rahmen>
      {/* Wie die Anmeldung: Titel und Einleitung ueber der Karte, in der Karte nur, was zu tun ist. */}
      <Titel>Nutzungsbedingungen</Titel>
      <p className={`mt-2 ${EINLEITUNG}`}>
        Für {MARKE} gelten Nutzungsbedingungen. Zu ihnen gehört die Vereinbarung zur
        Auftragsverarbeitung für die Daten Ihrer Kunden. Bitte lesen Sie sie und stimmen Sie zu — danach
        geht es direkt weiter. Gibt es eine neue Fassung, fragen wir einmal erneut.
      </p>
      {/* Zur Fassung vom Dezember 2026 (neuer Name). Mit der naechsten Fassung faellt der Satz weg. */}
      <p className={`mt-2 ${EINLEITUNG}`} data-umbenannt="">
        Der {FRUEHERER_NAME} heißt jetzt {MARKE} und ist unter einer neuen Adresse erreichbar — deshalb gibt es
        eine neue Fassung. An Ihrem Konto und Ihren Daten ändert sich nichts.
      </p>
      <div className="ui-karte mt-6 p-6 sm:p-7">
        <a
          href="/nutzungsbedingungen" target="_blank" rel="noopener"
          className={`${LINK} underline`}
        >
          Nutzungsbedingungen lesen
        </a>
        <label className="mt-5 flex items-start gap-2 text-sm leading-relaxed text-ui-tinte">
          <input
            type="checkbox" checked={unternehmer} onChange={(e) => setUnternehmer(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0"
          />
          <span>{UNTERNEHMER_SATZ}</span>
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-ui-tinte">
          <input
            type="checkbox" checked={haken} onChange={(e) => setHaken(e.target.checked)}
            className="mt-1 h-4 w-4 shrink-0"
          />
          <span>Ich akzeptiere die Nutzungsbedingungen samt der Vereinbarung zur Auftragsverarbeitung.</span>
        </label>
        {fehler && <p role="status" className={`mt-3 ${FEHLER}`}>{fehler}</p>}
        <button
          type="button" onClick={() => void zustimmen()} disabled={!haken || !unternehmer || laedt}
          className={`mt-5 w-full ${KNOPF}`}
        >
          <FileCheck className="h-4 w-4" aria-hidden /> Zustimmen und weiter
        </button>
        <button
          type="button" onClick={() => void abmelden()}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-full px-4 py-2 text-sm text-ui-schiefer hover:bg-ui-innen hover:text-ui-tinte"
        >
          <LogOut className="h-4 w-4" aria-hidden /> Abmelden
        </button>
      </div>
      <RechtsLinks klasse="mt-4 justify-center" />
    </Rahmen>
  );
}
