import { useId, useState } from 'react';
import { Copy, Eraser, Mail, Printer } from 'lucide-react';
import {
  BEZUGSRECHTE, braucheBank, bezugsrechtText, ibanFehler, type AntragAngaben, type AntragLoesung,
} from '@renten/schema';
import { AuswahlFeld, TextFeld } from '../components/Feld';
import { FEHLER, KNOPF, KNOPF_ZWEIT, LINK } from '../components/stil';
import { useAntragsangaben } from '../store/antragsangaben';
import {
  angabenBereinigt, angabenFuer, antragMail, antragText, mailAdresseGueltig, MAILTO_SICHER_BIS,
} from './antrag-daten';
import { antragsbogenDrucken } from './antragsbogen';
import { LOESUNG_KURZ } from './tuev-berechnung';

/**
 * „Angaben für den Antrag“ — in der Etappe „Abschluss“ unter dem Ergebnis.
 *
 * Der Berater sammelt im Gespräch, was der Versicherer für den Antrag
 * braucht: je Lösung das Bezugsrecht im Todesfall und die Bankverbindung.
 * Dann gibt er die Angaben weiter — als E-Mail über sein eigenes
 * E-Mail-Programm, als kopierten Text oder als gedruckten Antragsbogen.
 *
 * GESPEICHERT WIRD NICHTS. Die Angaben stehen nur im Arbeitsspeicher dieses
 * Browserfensters (`store/antragsangaben`), nie im Plan und nie im Konto; die
 * E-Mail verschickt das Programm des Beraters, nicht unser Server. Bis
 * Dezember 2026 lag hier ein gespeicherter Antrag mit Ausweiskopie und Link
 * an den Kunden — beides gibt es nicht mehr.
 *
 * Ob die Angaben zu diesem Fall gehören, prüft die Anwendung, bevor sie das
 * Stück zeigt (`fuerFall` im Store): Ein anderer Plan beginnt mit leerem
 * Formular.
 */

const name = (l: AntragLoesung) => (l.anbieter ? `${l.anbieter} (${LOESUNG_KURZ[l.art]})` : LOESUNG_KURZ[l.art]);

export function Antragsangaben({ loesungen, kundeVorschlag, beraterMail, berater }: {
  /** Das Abbild der angenommenen Lösungen (`antragLoesungenAus`) — stabil, aus `useMemo` */
  loesungen: AntragLoesung[];
  kundeVorschlag: string;
  /** Die Adresse des angemeldeten Beraters — der Vorschlag für den Empfänger */
  beraterMail: string | null;
  /** Für den Kopf des Antragsbogens und die E-Mail */
  berater?: string;
}) {
  const s = useAntragsangaben();
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null);
  const bankHinweis = useId();

  const kunde = s.kunde ?? kundeVorschlag;
  const empfaenger = s.empfaenger ?? beraterMail ?? '';
  // Ein Bezugsrecht je Lösung — vorbelegt der erste Punkt, Fremdes fällt weg.
  const angaben = angabenFuer(s.angaben, loesungen);
  const setzeAngaben = (neu: AntragAngaben) => { s.setze({ angaben: neu }); setMeldung(null); };
  const setzeBank = (p: Partial<NonNullable<AntragAngaben['bank']>>) =>
    setzeAngaben({ ...angaben, bank: { inhaber: angaben.bank?.inhaber ?? '', iban: angaben.bank?.iban ?? '', ...p } });

  const bank = braucheBank(loesungen);
  const iban = angaben.bank?.iban ?? '';
  const ibanMeldung = ibanFehler(iban);
  const empfaengerFehler = empfaenger.trim() && !mailAdresseGueltig(empfaenger) ? 'Bitte eine E-Mail-Adresse eingeben.' : null;

  const daten = { kunde, loesungen, angaben: angabenBereinigt(angaben), mitBank: s.mitBank, berater, stand: new Date() };
  const text = antragText(daten);
  const mailto = antragMail(empfaenger, daten);

  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(text);
      s.setze({ weitergegeben: true });
      setMeldung({ art: 'ok', text: 'Der Text liegt in der Zwischenablage — in die E-Mail einfügen.' });
    } catch {
      setMeldung({ art: 'fehler', text: 'Kopieren hat nicht geklappt — bitte den Text unten markieren und kopieren.' });
    }
  };

  const drucken = () => {
    if (antragsbogenDrucken({ kunde, loesungen, angaben: angabenBereinigt(angaben), berater, stand: new Date() })) {
      s.setze({ weitergegeben: true });
      setMeldung(null);
    } else {
      setMeldung({ art: 'fehler', text: 'Der Antragsbogen ließ sich nicht öffnen — erlaubt der Browser neue Fenster?' });
    }
  };

  return (
    <section aria-labelledby="antrag-titel" className="ui-karte p-5 sm:p-7">
      <h3 id="antrag-titel" className="text-lg font-medium text-ui-tinte">Angaben für den Antrag</h3>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-ui-schiefer">
        Was der Versicherer für den Antrag braucht. Die Angaben bleiben in diesem Browserfenster: Sie werden nicht
        gespeichert — weder im Konto noch im Plan — und sind weg, sobald die Seite neu geladen wird.
      </p>

      {/* grid-cols-1 statt der stillen Auto-Spalte und min-w-0 an Spalten und fieldsets: Sonst
          wuchs die Spalte am Telefon auf die Breite der längsten Zeile, die Karte schnitt rechts ab. */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <TextFeld label="Kunde" wert={kunde} onChange={(v) => s.setze({ kunde: v })} maxLaenge={120} />

          <fieldset className="min-w-0 space-y-3">
            <legend className="text-sm font-medium text-ui-tinte">Bezugsrecht im Todesfall</legend>
            {loesungen.map((l) => {
              const wert = angaben.bezugsrecht[l.id] ?? 1;
              return (
                <div key={l.id}>
                  <AuswahlFeld
                    label={l.person ? `${name(l)} — für ${l.person}` : name(l)}
                    wert={String(wert)}
                    optionen={BEZUGSRECHTE.map((b) => ({ wert: String(b.wert), text: `${b.wert} – ${b.kurz}` }))}
                    onChange={(v) => setzeAngaben({ ...angaben, bezugsrecht: { ...angaben.bezugsrecht, [l.id]: Number(v) } })}
                  />
                  <p className="mt-1 text-xs leading-relaxed text-ui-schiefer">{bezugsrechtText(wert)}</p>
                </div>
              );
            })}
          </fieldset>

          {bank ? (
            <fieldset className="min-w-0 space-y-3">
              <legend className="text-sm font-medium text-ui-tinte">Bankverbindung</legend>
              <TextFeld label="Kontoinhaber" wert={angaben.bank?.inhaber ?? ''} onChange={(v) => setzeBank({ inhaber: v })} maxLaenge={120} />
              <div>
                <TextFeld label="IBAN" wert={iban} onChange={(v) => setzeBank({ iban: v })} maxLaenge={42} fehler={ibanMeldung} />
                {iban.trim() && !ibanMeldung && <p className="mt-1 text-xs text-ui-schiefer">Prüfziffer stimmt.</p>}
              </div>
            </fieldset>
          ) : (
            <p className="text-xs leading-relaxed text-ui-schiefer">
              Eine Bankverbindung braucht es nicht: Bei der Betriebsrente zahlt der Arbeitgeber den Beitrag.
            </p>
          )}
        </div>

        <div className="min-w-0">
          <div className="ui-innen p-4">
            <p className="text-sm font-medium text-ui-tinte">Per E-Mail an den Berater</p>
            <p className="mt-1 text-xs leading-relaxed text-ui-schiefer">
              „Per E-Mail senden“ öffnet Ihr E-Mail-Programm mit dem fertigen Text. Verschickt wird sie von dort —
              über unseren Server läuft nichts.
            </p>
            <div className="mt-3">
              <TextFeld
                label="E-Mail an"
                typ="email"
                wert={empfaenger}
                onChange={(v) => s.setze({ empfaenger: v })}
                maxLaenge={254}
                autoComplete="email"
                fehler={empfaengerFehler}
              />
            </div>
            {bank && (
              /* Die Erklärung steht NEBEN der Beschriftung, nicht darin: Vorgelesen heißt das Kästchen sonst drei Sätze lang. */
              <div className="mt-3">
                <label className="flex items-start gap-2 text-sm text-ui-tinte">
                  <input
                    type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={s.mitBank}
                    aria-describedby={bankHinweis}
                    onChange={(e) => s.setze({ mitBank: e.target.checked })}
                  />
                  Bankverbindung in die E-Mail aufnehmen
                </label>
                <p id={bankHinweis} className="mt-1 pl-6 text-xs leading-relaxed text-ui-schiefer">
                  E-Mails sind meist nicht durchgehend verschlüsselt. Ohne Haken steht die IBAN nur im Antragsbogen.
                </p>
              </div>
            )}
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-ui-schiefer underline-offset-4 hover:text-ui-tinte hover:underline">
                Text der E-Mail ansehen
              </summary>
              <pre className="mt-2 whitespace-pre-wrap break-words rounded-[8px] border border-ui-linie bg-ui-karte p-3 font-sans leading-relaxed text-ui-tinte">
                {text}
              </pre>
            </details>
            {mailto.length > MAILTO_SICHER_BIS && (
              <p className="mt-3 text-xs leading-relaxed text-ui-tinte">
                Der Text ist lang. Kürzt Ihr E-Mail-Programm ihn ab, nehmen Sie „Text kopieren“ und fügen ihn in die
                E-Mail ein.
              </p>
            )}
          </div>
        </div>
      </div>

      {meldung && (
        <p role="status" className={`mt-5 ${meldung.art === 'ok' ? 'ui-innen px-3 py-2 text-sm text-ui-tinte' : FEHLER}`}>
          {meldung.text}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-ui-linie pt-5 print:hidden">
        <a href={mailto} onClick={() => { s.setze({ weitergegeben: true }); setMeldung(null); }} className={KNOPF}>
          <Mail className="h-4 w-4" aria-hidden /> Per E-Mail senden
        </a>
        <button type="button" onClick={() => void kopieren()} className={KNOPF_ZWEIT}>
          <Copy className="h-4 w-4" aria-hidden /> Text kopieren
        </button>
        <button type="button" onClick={drucken} className={KNOPF_ZWEIT}>
          <Printer className="h-4 w-4" aria-hidden /> Antragsbogen drucken
        </button>
        <button
          type="button"
          onClick={() => { s.leeren(); setMeldung({ art: 'ok', text: 'Die Angaben sind geleert.' }); }}
          className={`ml-auto ${LINK} text-xs`}
        >
          <Eraser className="h-3.5 w-3.5" aria-hidden /> Angaben leeren
        </button>
      </div>
    </section>
  );
}
