import { useId, useRef, useState } from 'react';
import { ExternalLink, FileText, ListChecks, Upload } from 'lucide-react';
import type { FirmenAngebot } from '@renten/schema';
import type { Firma } from '../lib/bav-beratung';
import {
  VO_MAX_BYTES, groesseText, versorgungsordnungHochladen, versorgungsordnungLaden, versorgungsordnungOeffnen,
  versorgungsordnungSetzen, type VoFehler,
} from '../lib/bav-versorgungsordnung';
import { istPdf, pdfText } from '../lib/pdf-text';
import { KNOPF, KNOPF_ZWEIT, Karte } from '../components/stil';
import { MODELL_NAME, WEG_NAME, regelText } from './texte';
import { versorgungsordnungLesen, vorschlagLeer, vorschlagUebernehmen, type VoVorschlag } from './versorgungsordnung-lesen';

const SPEICHERN_MELDUNG: Record<VoFehler | 'kein-pdf', string> = {
  'kein-pdf': 'Bitte eine PDF-Datei wählen.',
  typ: 'Bitte eine PDF-Datei wählen.',
  'zu-gross': 'Die Datei ist größer als 10 MB. Bitte eine kleinere PDF wählen.',
  'zu-viele': 'Die Datei konnte nicht gespeichert werden: Für diese Firma liegen schon zu viele Fassungen vor, oder Ihnen fehlt das Recht, sie zu ändern.',
  fehler: 'Die Versorgungsordnung konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal.',
};

/** Was das Auslesen ergab: ein Vorschlag — oder warum es keinen gibt. */
type Gelesen = { art: 'vorschlag'; v: VoVorschlag } | { art: 'nichts'; text: string };

const NICHTS = {
  ohneText: 'Diese PDF enthält keinen lesbaren Text — vermutlich ein Scan. Modell und Zuschuss tragen Sie bitte von Hand ein.',
  leer: 'Aus dem Text ließ sich nichts sicher ablesen. Modell und Zuschuss tragen Sie bitte von Hand ein.',
  geschuetzt: 'Die PDF ist mit einem Kennwort geschützt und lässt sich nicht auslesen.',
  fehler: 'Die PDF ließ sich nicht auslesen. Modell und Zuschuss tragen Sie bitte von Hand ein.',
} as const;

/** Der Text der PDF → Vorschlag. Nichts davon verlaesst den Rechner. */
async function auslesen(daten: ArrayBuffer): Promise<Gelesen> {
  const text = await pdfText(daten);
  if (text === 'geschuetzt') return { art: 'nichts', text: NICHTS.geschuetzt };
  if (text === 'kein-pdf' || text === 'fehler') return { art: 'nichts', text: NICHTS.fehler };
  const v = versorgungsordnungLesen(text);
  if (v.ohneText) return { art: 'nichts', text: NICHTS.ohneText };
  return vorschlagLeer(v) ? { art: 'nichts', text: NICHTS.leer } : { art: 'vorschlag', v };
}

/**
 * Die Versorgungsordnung der Firma: hochladen, oeffnen, auslesen.
 *
 * Gespeichert wird sofort beim Hochladen — nicht erst mit „Speichern“ des
 * Angebots: Die Datei gehoert zur Firma, nicht zu den Feldern daneben. Aus dem
 * Text macht die Mustererkennung einen VORSCHLAG (Modell, Zuschuss,
 * Durchfuehrungsweg, Versicherer); uebernommen wird er in die Felder des
 * Angebots und dort wie jede Eingabe gespeichert.
 *
 * Wer die Firma nur sieht (Kollegen im Buero), kann die Datei oeffnen.
 */
export function VersorgungsordnungKarte({ firma, nurLesen, angebot, onFirma, onUebernehmen }: {
  firma: Firma;
  nurLesen: boolean;
  /** Das Angebot, wie es gerade im Formular steht — der Vorschlag wird darauf gesetzt */
  angebot: FirmenAngebot;
  onFirma: (f: Firma) => void;
  onUebernehmen: (a: FirmenAngebot) => void;
}) {
  const dateiId = useId();
  const [arbeit, setArbeit] = useState<null | 'speichert' | 'liest' | 'entfernt'>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [gelesen, setGelesen] = useState<Gelesen | null>(null);
  const [uebernommen, setUebernommen] = useState(false);
  const vo = firma.versorgungsordnung;
  // Hochladen dauert: Wurde inzwischen das Angebot gespeichert, gilt die Firma von jetzt, nicht die vom Klick.
  const aktuell = useRef(firma);
  aktuell.current = firma;

  const zeige = (g: Gelesen) => { setGelesen(g); setUebernommen(false); };

  const waehlen = async (datei: File | undefined) => {
    if (!datei || arbeit) return;
    setMeldung(null);
    setGelesen(null);
    if (datei.size > VO_MAX_BYTES) { setMeldung(SPEICHERN_MELDUNG['zu-gross']); return; }
    setArbeit('speichert');
    let daten: ArrayBuffer;
    try {
      daten = await datei.arrayBuffer();
    } catch {
      setArbeit(null); setMeldung(SPEICHERN_MELDUNG.fehler); return;
    }
    if (!istPdf(daten)) { setArbeit(null); setMeldung(SPEICHERN_MELDUNG['kein-pdf']); return; }
    const r = await versorgungsordnungHochladen(firma.id, datei.name, daten);
    if (typeof r === 'string') { setArbeit(null); setMeldung(SPEICHERN_MELDUNG[r]); return; }
    onFirma({ ...aktuell.current, versorgungsordnung: r });
    setArbeit('liest');
    zeige(await auslesen(daten));
    setArbeit(null);
  };

  const erneutLesen = async () => {
    if (!vo || arbeit) return;
    setMeldung(null);
    setArbeit('liest');
    const daten = await versorgungsordnungLaden(vo.pfad);
    if (daten) zeige(await auslesen(daten));
    else setMeldung('Die Datei konnte nicht geladen werden. Bitte versuchen Sie es noch einmal.');
    setArbeit(null);
  };

  const oeffnen = async () => {
    if (!vo) return;
    setMeldung(null);
    if (!(await versorgungsordnungOeffnen(vo.pfad))) setMeldung('Die Datei konnte nicht geöffnet werden. Bitte versuchen Sie es noch einmal.');
  };

  const entfernen = async () => {
    if (!vo || arbeit) return;
    setMeldung(null);
    setArbeit('entfernt');
    const ok = await versorgungsordnungSetzen(firma.id, null);
    setArbeit(null);
    if (!ok) { setMeldung('Die Versorgungsordnung konnte nicht entfernt werden. Bitte versuchen Sie es noch einmal.'); return; }
    setGelesen(null);
    onFirma({ ...aktuell.current, versorgungsordnung: null });
  };

  const v = gelesen?.art === 'vorschlag' ? gelesen.v : null;

  return (
    <Karte titel="Versorgungsordnung">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {vo ? (
            <p className="flex min-w-0 flex-1 basis-64 items-start gap-2.5 text-sm text-ui-tinte">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ui-schiefer" aria-hidden />
              <span className="min-w-0">
                <span className="block break-words font-medium">{vo.name}</span>
                <span className="block text-xs text-ui-schiefer">
                  {[vo.groesse > 0 ? groesseText(vo.groesse) : null,
                    vo.hochgeladenAm ? `hochgeladen am ${new Date(vo.hochgeladenAm).toLocaleDateString('de-DE')}` : null].filter(Boolean).join(' · ')}
                </span>
              </span>
            </p>
          ) : (
            <p className="min-w-0 flex-1 basis-64 text-sm text-ui-schiefer">Noch keine Versorgungsordnung hinterlegt.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {vo && (
              <button type="button" onClick={() => void oeffnen()} className={KNOPF_ZWEIT}>
                <ExternalLink className="h-4 w-4" aria-hidden /> Öffnen
              </button>
            )}
            {vo && !nurLesen && (
              <button type="button" onClick={() => void erneutLesen()} disabled={arbeit !== null} className={KNOPF_ZWEIT}>
                <ListChecks className="h-4 w-4" aria-hidden /> {arbeit === 'liest' ? 'Wird ausgelesen …' : 'Auslesen'}
              </button>
            )}
            {!nurLesen && (
              <>
                <label htmlFor={dateiId}
                  className={`${vo ? KNOPF_ZWEIT : KNOPF} cursor-pointer ${arbeit !== null ? 'pointer-events-none opacity-40' : ''}`}>
                  <Upload className="h-4 w-4" aria-hidden /> {arbeit === 'speichert' ? 'Wird gespeichert …' : vo ? 'Ersetzen' : 'PDF hochladen'}
                </label>
                <input id={dateiId} type="file" accept="application/pdf,.pdf" className="sr-only" disabled={arbeit !== null}
                  onChange={(e) => { void waehlen(e.target.files?.[0]); e.target.value = ''; }} />
              </>
            )}
            {vo && !nurLesen && (
              <button type="button" onClick={() => void entfernen()} disabled={arbeit !== null} className={KNOPF_ZWEIT}>Entfernen</button>
            )}
          </div>
        </div>
        <p className="text-xs leading-relaxed text-ui-schiefer">
          PDF, höchstens 10 MB. Sie liegt den Unterlagen bei: am Bildschirm zum Öffnen und Drucken und auf der Seite, auf der
          Mitarbeiter per Link unterschreiben. Im Beratungsprotokoll bestätigt der Mitarbeiter, sie erhalten zu haben.
          {vo && !nurLesen && ' Schon unterschriebene Unterlagen behalten die Fassung, die ihnen beilag.'}
        </p>
        {arbeit === 'liest' && <p role="status" className="text-sm text-ui-schiefer">Die Versorgungsordnung wird ausgelesen …</p>}
        {meldung && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900">{meldung}</p>}

        {gelesen?.art === 'nichts' && (
          <p role="status" className="ui-innen px-4 py-3 text-sm leading-relaxed text-ui-tinte">{gelesen.text}</p>
        )}
        {v && (
          <section aria-label="Vorschlag aus der Versorgungsordnung" className="ui-innen space-y-3 px-4 py-4">
            <div>
              <h3 className="text-base font-medium text-ui-tinte">Aus der Versorgungsordnung gelesen</h3>
              <p className="mt-1 text-sm leading-relaxed text-ui-schiefer">
                Ein Vorschlag aus dem Text der PDF, im Browser erkannt — die Datei geht dafür an keinen anderen Dienst. Bitte
                vergleichen Sie ihn mit dem Dokument, bevor Sie ihn übernehmen.
              </p>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
              {v.modell && (
                <>
                  <dt className="text-ui-schiefer">Modell</dt>
                  <dd className="text-ui-tinte"><span className="font-medium">{MODELL_NAME[v.modell.art]}</span> — {regelText(v.modell)}</dd>
                </>
              )}
              {v.durchfuehrungsweg && (
                <>
                  <dt className="text-ui-schiefer">Durchführungsweg</dt>
                  <dd className="font-medium text-ui-tinte">{WEG_NAME[v.durchfuehrungsweg]}</dd>
                </>
              )}
              {v.versicherer && (
                <>
                  <dt className="text-ui-schiefer">Versicherer</dt>
                  <dd className="break-words font-medium text-ui-tinte">{v.versicherer}</dd>
                </>
              )}
            </dl>
            {v.hinweise.length > 0 && (
              <ul className="space-y-1 text-sm leading-relaxed text-ui-tinte">
                {v.hinweise.map((h) => <li key={h} className="flex gap-3"><span aria-hidden className="text-ui-asche">—</span><span>{h}</span></li>)}
              </ul>
            )}
            {v.funde.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium text-ui-tinte">Fundstellen im Dokument ({v.funde.length})</summary>
                <ul className="mt-2 space-y-2">
                  {v.funde.map((f) => (
                    <li key={`${f.was}${f.stelle}`}>
                      <span className="block font-medium text-ui-tinte">{f.was}</span>
                      <span className="block break-words leading-relaxed text-ui-schiefer">„{f.stelle}“</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!nurLesen && (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className={KNOPF} disabled={uebernommen}
                  onClick={() => { onUebernehmen(vorschlagUebernehmen(angebot, v)); setUebernommen(true); }}>
                  In das Angebot übernehmen
                </button>
                <button type="button" className={KNOPF_ZWEIT} onClick={() => setGelesen(null)}>{uebernommen ? 'Schließen' : 'Verwerfen'}</button>
                <span role="status" className="text-sm text-ui-schiefer">
                  {uebernommen ? 'Übernommen. Bitte prüfen Sie die Felder oben und speichern Sie das Angebot.' : ''}
                </span>
              </div>
            )}
          </section>
        )}
      </div>
    </Karte>
  );
}
