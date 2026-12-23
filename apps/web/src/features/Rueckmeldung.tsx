import { useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Send, Star, X } from 'lucide-react';
import { rueckmeldungSenden } from '../lib/fruehstart';
import { falldatenLesen, falldatenVorhanden } from '../lib/falldaten';
import { MARKE } from '../lib/marke';
import { BILD_MELDUNG, bildFuerRueckmeldung } from '../lib/rueckmeldung-bild';
import { useZugang } from '../store/zugang';
import { FEHLER, KNOPF, KNOPF_KLEIN, KNOPF_ZWEIT } from '../components/stil';

/**
 * "Feedback geben" — fuer jedes angemeldete Konto; von Early Adoptern alle
 * vier Wochen erbeten. Geht an den Betreiber: als Mail und in die Liste unter
 * "Abo & Team". Die Seite, auf der man gerade ist, geht mit — so laesst sich
 * ein Hinweis zuordnen.
 *
 * ZWEI ANHAENGE, BEIDE FREIWILLIG (Migration 20261204150000):
 *  - Die Angaben des Falls, an dem man gerade arbeitet — per Haken, OHNE
 *    NAMEN. Eine Frage zu einer Rechnung laesst sich nur am konkreten Fall
 *    beantworten. Den Haken gibt es nur auf Seiten, die einen Fall haben
 *    (`lib/falldaten.ts`); gelesen wird der Fall erst beim Senden.
 *  - Ein Bild, meist ein Bildschirmfoto: ausgewaehlt oder mit Strg+V
 *    eingefuegt, verkleinert (`lib/rueckmeldung-bild.ts`).
 * Beides sieht nur der Betreiber in der Liste; in der Mail steht nur, DASS
 * etwas anhaengt. Nach 90 Tagen entfernt die Datenbank die Anhaenge.
 */

/** Wo man gerade ist, ohne Zusaetze: "Zuschussmodell (/zuschussmodell)". */
function seiteJetzt(): string {
  const mitName = document.title.replace(/^\[Test\] /, '');
  const titel = mitName.endsWith(` | ${MARKE}`) ? mitName.slice(0, -` | ${MARKE}`.length) : mitName;
  return `${titel} (${window.location.pathname})`.slice(0, 200);
}

export function Rueckmeldung() {
  const [bewertung, setBewertung] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [kontaktOk, setKontaktOk] = useState(false);
  const [mitDaten, setMitDaten] = useState(false);
  const [bild, setBild] = useState<string | null>(null);
  const [bildFehler, setBildFehler] = useState<string | null>(null);
  const [bildLaeuft, setBildLaeuft] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [fertig, setFertig] = useState(false);
  const schliessen = useZugang((s) => s.schliesseRueckmeldung);
  const datei = useRef<HTMLInputElement>(null);
  // Bietet die Seite einen Fall an? Sonst gibt es den Haken nicht.
  const [fallDa] = useState(falldatenVorhanden);
  const leer = bewertung === null && text.trim() === '' && bild === null;

  const bildNehmen = async (b: Blob) => {
    setBildFehler(null);
    setBildLaeuft(true);
    const r = await bildFuerRueckmeldung(b);
    setBildLaeuft(false);
    if (typeof r === 'string') { setBildFehler(BILD_MELDUNG[r]); return; }
    setBild(r.dataUrl);
  };

  /** Strg+V: Ein Bild aus der Zwischenablage wird zum Anhang — Text landet wie gewohnt im Feld. */
  const einfuegen = (e: React.ClipboardEvent) => {
    const b = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (!b) return;
    e.preventDefault();
    void bildNehmen(b);
  };

  const senden = async (e: React.FormEvent) => {
    e.preventDefault();
    if (leer || laeuft || bildLaeuft) return;
    setLaeuft(true);
    setFehler(null);
    const r = await rueckmeldungSenden({
      bewertung, text: text.trim(), kontaktOk, seite: seiteJetzt(),
      // Der Fall, wie er JETZT ist — nicht, wie er beim Oeffnen des Fensters war.
      daten: mitDaten ? falldatenLesen() : null,
      bild,
    });
    setLaeuft(false);
    if (r !== true) { setFehler(r.fehler); return; }
    setFertig(true);
    // Die Erinnerung an Early Adopter richtet sich nach der letzten Rueckmeldung.
    const { fuer, laden } = useZugang.getState();
    if (fuer !== null) void laden(fuer, true);
  };

  if (fertig) {
    return (
      <div className="space-y-3 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-ui-tinte" aria-hidden />
        <p className="ui-titel text-xl font-normal text-ui-tinte">Vielen Dank!</p>
        <p className="text-sm leading-relaxed text-ui-schiefer">
          Ihre Rückmeldung ist angekommen. Wir lesen jede einzelne und melden uns, wenn wir nachfragen dürfen.
        </p>
        <button type="button" onClick={schliessen} className={KNOPF_ZWEIT}>
          Schließen
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void senden(e)} onPaste={einfuegen} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium text-ui-tinte">Wie gefällt Ihnen Zuvo?</legend>
        <div role="radiogroup" aria-label="Bewertung" className="mt-1.5 flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={bewertung === n}
              aria-label={`${n} ${n === 1 ? 'Stern' : 'Sterne'}`}
              onClick={() => setBewertung(bewertung === n ? null : n)}
              className="rounded-full p-1 hover:bg-ui-innen"
            >
              <Star
                className={`h-7 w-7 ${bewertung !== null && n <= bewertung ? 'fill-ui-tinte text-ui-tinte' : 'text-ui-schiefer'}`}
                aria-hidden
              />
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="rueckmeldung-text" className="text-sm font-medium text-ui-tinte">Was hilft, was fehlt, was stört?</label>
        <textarea
          id="rueckmeldung-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={4000}
          rows={5}
          placeholder="Zum Beispiel: Diese Rechnung brauche ich im Kundengespräch oft …"
          className="ui-feld mt-1 w-full p-2.5 text-sm leading-relaxed"
        />
      </div>

      {/* ---------- Die Angaben des Falls ---------- */}
      {fallDa && (
        <div>
          <label className="flex items-start gap-2 text-sm leading-relaxed text-ui-tinte">
            <input type="checkbox" checked={mitDaten} onChange={(e) => setMitDaten(e.target.checked)}
              aria-describedby="rueckmeldung-daten-hinweis" className="mt-1 h-4 w-4 shrink-0" />
            <span>Die Angaben dieses Falls mitsenden — ohne Namen</span>
          </label>
          <p id="rueckmeldung-daten-hinweis" className="mt-1 pl-6 text-xs leading-relaxed text-ui-schiefer">
            Für Fragen zu einer Rechnung: Wir sehen dann denselben Fall wie Sie und können gezielt antworten.
            Mitgesendet werden Geburtsdaten, Einkommen, Verträge und die übrigen Eingaben; die Namen nimmt die
            Anwendung vorher heraus.
          </p>
        </div>
      )}

      {/* ---------- Ein Bild ---------- */}
      <div>
        <p className="text-sm font-medium text-ui-tinte">Bild anhängen <span className="font-normal text-ui-schiefer">(freiwillig)</span></p>
        <p id="rueckmeldung-bild-hinweis" className="mt-0.5 text-xs leading-relaxed text-ui-schiefer">
          Ein Bildschirmfoto zeigt am schnellsten, was Sie meinen — auswählen oder mit Strg+V hier einfügen. Bitte
          ohne Namen Ihrer Kunden.
        </p>
        {bild ? (
          <div className="ui-innen mt-2 flex items-start gap-3 p-2">
            <img src={bild} alt="Angehängtes Bild" className="max-h-40 min-w-0 max-w-full rounded-[6px] border border-ui-linie object-contain" />
            <button type="button" onClick={() => { setBild(null); setBildFehler(null); }} className={`${KNOPF_KLEIN} ml-auto`}>
              <X className="h-3.5 w-3.5" aria-hidden /> Bild entfernen
            </button>
          </div>
        ) : (
          <div className="mt-2">
            <input
              ref={datei} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1}
              aria-label="Bilddatei" aria-describedby="rueckmeldung-bild-hinweis"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void bildNehmen(f); }}
            />
            <button type="button" onClick={() => datei.current?.click()} disabled={bildLaeuft} className={KNOPF_KLEIN}>
              <ImagePlus className="h-3.5 w-3.5" aria-hidden /> {bildLaeuft ? 'Bild wird vorbereitet …' : 'Bild auswählen'}
            </button>
          </div>
        )}
        {bildFehler && <p role="alert" className={`mt-2 ${FEHLER}`}>{bildFehler}</p>}
      </div>

      <label className="flex items-start gap-2 text-sm leading-relaxed text-ui-tinte">
        <input type="checkbox" checked={kontaktOk} onChange={(e) => setKontaktOk(e.target.checked)}
          className="mt-1 h-4 w-4 shrink-0" />
        <span>Sie dürfen mich für Rückfragen per E-Mail kontaktieren.</span>
      </label>

      {fehler && <p role="alert" className={FEHLER}>{fehler}</p>}

      <button type="submit" disabled={leer || laeuft || bildLaeuft} className={`w-full ${KNOPF} disabled:cursor-not-allowed`}>
        <Send className="h-4 w-4" aria-hidden /> {laeuft ? 'Wird gesendet …' : 'Rückmeldung senden'}
      </button>
      <p className="text-xs leading-relaxed text-ui-schiefer">
        Gespeichert werden Ihre Bewertung, Ihr Text, die Seite, auf der Sie gerade sind, und Ihr Konto — dazu, wenn
        Sie es wählen, die Angaben des Falls ohne Namen und das Bild. Beide Anhänge löschen wir nach 90 Tagen. Wir
        erhalten die Rückmeldung zusätzlich per E-Mail, ohne die Anhänge. Bitte schreiben Sie keine Namen Ihrer
        Kunden in den Text.
      </p>
    </form>
  );
}
