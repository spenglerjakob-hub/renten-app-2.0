import { useState } from 'react';
import { ChevronRight, Save, Sparkles } from 'lucide-react';
import {
  PAKETE, STAFFEL_AB, TESTTAGE, MAX_NUTZER, UST_HINWEIS,
  preisJeNutzer, staffelIndex, einsteigerGilt, einsteigerBisText, nettoVon, type Intervall, type PaketId,
} from '@renten/schema/preise';
import { SeitenKopf } from '../components/SeitenKopf';
import { RechtsLinks } from '../components/RechtsLinks';
import {
  EMPFOHLEN_GRUND, EinsteigerHinweis, IntervallSchalter, NutzerWahl, PaketPreis, StattRegulaer, preisText,
} from '../components/PaketWahl';
import {
  EINLEITUNG, Hinweis, Hinweise, KNOPF, KNOPF_ZWEIT, LINK, Titel,
} from '../components/stil';
import { ScrollBereich } from '../components/ScrollBereich';

/**
 * Die Preisseite (/preise).
 *
 * DER WEG ZUM KONTO FUEHRT HIER VORBEI: Die Anmeldemaske („Noch kein
 * Konto?“) und die Schnellrechnung („Fall speichern“) verweisen hierher, die
 * Knoepfe der Pakete weiter zur Registrierung (`/?registrieren`). Direkt
 * registriert sich nur, wer eingeladen ist (Buero, Agentur, Early Adopter) —
 * fuer ihn gilt die Einladung, nicht die Preisliste.
 *
 * NOCH OHNE SUCHMASCHINEN: `noindex` im HTML und als Kopfzeile (.htaccess)
 * faellt erst beim Start des Abos weg.
 *
 * Alle Zahlen kommen aus `@renten/schema` (preise.ts); hier steht keine.
 *
 * BRUTTO: Jeder Preis ist ein Endpreis einschliesslich Umsatzsteuer — die
 * meisten Kaeufer vermitteln Versicherungen und ziehen keine Vorsteuer ab.
 * Der Hinweis steht an jedem Preis; den Nettobetrag fuer alle anderen nennt
 * die Frage „Sind die Preise brutto oder netto?“.
 *
 * EINSTEIGERPREIS: Bis EINSTEIGER_BIS steht er gross da, der regulaere
 * durchgestrichen daneben — in den Karten wie in der Staffeltabelle. Danach
 * verschwindet alles dazu von selbst, und die Seite nennt den regulaeren.
 */

/** Was jedes Paket enthaelt — in der Sprache der Berater, nicht der Technik. */
const LEISTUNGEN: Record<PaketId, string[]> = {
  /*
    Konkret statt „Alles aus …“: Mit drei abstrakten Zeilen sah das
    empfohlene, teuerste Paket aus, als biete es am wenigsten. Hier stehen
    die Hoehepunkte beider Pakete; vollstaendig sind sie in den Nachbarkarten.
  */
  alles: [
    'Netto-Rente, Versorgungslücke und Sparrechner',
    'Vertrags-TÜV, Lösungsvorschlag und Prüfung Ihrer Angebote',
    'Gutachten als PDF und Vorsorge-Check per Kundenlink',
    'Zuschuss-, Festbetrag- und individuelles Modell',
    'Betriebliche Krankenversicherung als Sachbezug',
    'Ein Zugang für die ganze Beratung — privat und Firmenkunden',
  ],
  rente: [
    'Netto-Rente nach Steuer und Kranken-/Pflegeversicherung',
    'Versorgungslücke, Sparrechner und Kosten des Wartens',
    'Vertrags-TÜV und Lösungsvorschlag: der passende Mix aus AVD, bAV, Basis- und Privatrente',
    'Angebote prüfen — als Rente oder als Kapital',
    'Gutachten als PDF für Ihre Kunden',
    'Vorsorge-Check per Kundenlink, mit Upload von Unterlagen',
    'Szenarien sicher in Ihrem Konto speichern',
  ],
  ag: [
    'Zuschussmodell: 50 % Zuschuss in einem Vertrag',
    'Festbetrag-Modell für die ganze Belegschaft',
    'Individuelles Modell: Stufen und Prozente frei kombiniert',
    'Betriebliche Krankenversicherung als steuerfreier Sachbezug',
  ],
};

/**
 * Was das Buendel gegenueber beiden Paketen einzeln spart — aus denselben
 * Preisen wie die Karten, in der gewaehlten Staffel und Zahlweise.
 */
function BuendelVorteil({ intervall, nutzer }: { intervall: Intervall; nutzer: number }) {
  const einzeln = preisJeNutzer('rente', intervall, nutzer) + preisJeNutzer('ag', intervall, nutzer);
  const spart = einzeln - preisJeNutzer('alles', intervall, nutzer);
  if (spart <= 0) return null;
  return (
    <p className="ui-innen mt-5 px-4 py-3 text-sm leading-relaxed text-ui-tinte">
      Beide Pakete in einem — <strong className="font-medium tabular-nums">{preisText(spart)}</strong> günstiger
      als einzeln ({preisText(einzeln)})
    </p>
  );
}

/**
 * Spaltenkoepfe der Staffeltabelle am Telefon. "RENTENPLANUNG" bricht nicht
 * um und schob die dritte Preisspalte aus dem Bild.
 */
const KURZNAME: Record<PaketId, string> = { alles: 'All inkl.', rente: 'Rente', ag: 'AG' };

/** Die Spannen der Staffeln, aus STAFFEL_AB abgeleitet: "1–2", "3–4", "5–7", "ab 8". */
const spannen = STAFFEL_AB.map((ab, i) => {
  const naechste = STAFFEL_AB[i + 1];
  if (naechste === undefined) return `ab ${ab}`;
  return naechste - 1 === ab ? `${ab}` : `${ab}–${naechste - 1}`;
});

const FRAGEN: { frage: string; antwort: string }[] = [
  {
    frage: 'Wie funktioniert die Testphase?',
    antwort: `${TESTTAGE} Tage lang alle Funktionen (All inklusive), ohne Zahlungsdaten. Die Testphase endet `
      + 'von selbst — Kosten entstehen erst, wenn Sie ein Paket buchen.',
  },
  ...(einsteigerGilt() ? [{
    frage: 'Was ist der Einsteigerpreis?',
    antwort: `Bis zum ${einsteigerBisText()} zahlen Sie in jedem Paket und jeder Staffel den Einsteigerpreis statt `
      + 'des regulären Preises. Danach gilt der reguläre Preis, der durchgestrichen daneben steht: bei monatlicher '
      + 'Zahlung ab dem nächsten Monat, bei jährlicher ab der nächsten Verlängerung.',
  }] : []),
  {
    frage: 'Wie funktioniert der Mengenrabatt?',
    antwort: 'Der Preis richtet sich nach der Zahl der Nutzer in Ihrem Büro und gilt für alle: ab 3, ab 5 und '
      + 'ab 8 Nutzern wird es je Nutzer günstiger. Nutzer können Sie jederzeit hinzufügen; der Preis passt sich an.',
  },
  {
    frage: 'Was ist ein Nutzer?',
    antwort: 'Ein persönlicher Zugang für eine Person. Zugänge werden nicht geteilt — jeder Berater in Ihrem '
      + 'Büro bekommt seinen eigenen, mit eigenen Szenarien und Kundenlinks.',
  },
  {
    frage: 'Sind die Preise brutto oder netto?',
    antwort: `Brutto. Alle Preise sind Endpreise ${UST_HINWEIS} — bei der Zahlung kommt nichts hinzu. Wenn Sie `
      + `Vorsteuer abziehen: Netto kostet ein Nutzer im Monat ${
        PAKETE.map((p) => `${preisText(nettoVon(preisJeNutzer(p.id, 'monat', 1)))} (${p.name})`).join(', ')
      }; die Umsatzsteuer weist die Rechnung aus.`,
  },
  {
    frage: 'Wie wird abgerechnet?',
    antwort: 'Monatlich oder jährlich im Voraus, per Kreditkarte oder SEPA-Lastschrift. Sie erhalten eine Rechnung '
      + 'mit ausgewiesener Umsatzsteuer.',
  },
  {
    frage: 'Wie kann ich kündigen?',
    antwort: 'Online im Kundenkonto: ein monatliches Abo zum Ende des laufenden Monats, ein jährliches zum Ende '
      + 'des Jahres. Bis dahin bleibt alles nutzbar.',
  },
  {
    frage: 'Für wen ist das Angebot?',
    antwort: 'Ausschließlich für Unternehmer im Sinne von § 14 BGB — etwa Versicherungsmakler, '
      + 'Finanzanlagenvermittler und Honorarberater.',
  },
  {
    frage: `Mehr als ${MAX_NUTZER} Nutzer?`,
    antwort: 'Für Maklerpools und Vertriebe machen wir Ihnen gern ein eigenes Angebot. Die Kontaktdaten stehen '
      + 'im Impressum.',
  },
];

export function Seite() {
  // Vorauswahl jaehrlich und 3 Nutzer: So zeigt die Seite gleich den Jahrespreis und die erste Rabattstaffel.
  const [intervall, setIntervall] = useState<Intervall>('jahr');
  const [nutzer, setNutzer] = useState(3);
  const staffel = staffelIndex(nutzer);
  const zeitraum = intervall === 'jahr' ? 'Jahr' : 'Monat';
  const einstieg = einsteigerGilt();
  // `/preise?fall`: Die Schnellrechnung hat einen Fall vorgemerkt („Fall speichern“) — er wartet in diesem Browser.
  const [fallVorgemerkt] = useState(() => new URLSearchParams(window.location.search).has('fall'));

  return (
    <div className="min-h-screen bg-ui-flaeche text-ui-tinte">
      <SeitenKopf verlinkt />

      {/* Wie eine Ansicht der Mitarbeiterberatung: Ueberschrift und Einleitung ueber den Karten, viel Luft. */}
      <main className="mx-auto max-w-6xl space-y-14 px-4 py-6 sm:px-6 sm:py-10">
        <div>
          <Titel gross>Preise</Titel>
          <p className={`mt-3 ${EINLEITUNG}`}>
            Für Finanz- und Versicherungsberater. {TESTTAGE} Tage kostenlos testen — ohne Zahlungsdaten, mit
            allen Funktionen. Danach wählen Sie das Paket, das zu Ihrer Beratung passt
            {einstieg ? <> — bis {einsteigerBisText()} zum Einsteigerpreis.</> : '.'}
          </p>
          {fallVorgemerkt ? (
            <Hinweis symbol={Save} klasse="mt-5 max-w-3xl">
              <strong className="font-medium">Ihr Fall ist vorgemerkt.</strong> Wählen Sie unten „{TESTTAGE} Tage
              kostenlos testen“ und legen Sie Ihr Konto an — danach liegt er im Rechner.
            </Hinweis>
          ) : (
            <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
              <a href="/schnellrechnung" className={LINK}>
                Erst ausprobieren? Schnellrechnung ohne Anmeldung →
              </a>
              <a href="/" className={LINK}>
                Schon ein Konto? Anmelden →
              </a>
            </p>
          )}
        </div>

        <section aria-label="Pakete" className="space-y-6">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <IntervallSchalter wert={intervall} onWechsel={setIntervall} />
            <NutzerWahl wert={nutzer} onWechsel={setNutzer} />
            <p className="text-sm text-ui-schiefer">Ab 3, 5 und 8 Nutzern günstiger — für alle im Büro.</p>
          </div>

          {/*
            Drei Karten; das empfohlene Paket ist die eine Akzentkarte der
            Ansicht — sein Preis hervorgehoben wie die Zahl im Kernsatz der
            Beratung, darueber die Marke.
          */}
          <div className="grid grid-cols-1 gap-6 pt-2 md:grid-cols-3 md:gap-5">
            {PAKETE.map((p) => (
              <section
                key={p.id}
                aria-labelledby={`paket-${p.id}`}
                className={`${p.empfohlen ? 'ui-akzentkarte' : 'ui-karte'} relative flex flex-col p-5 sm:p-7`}
              >
                {p.empfohlen && (
                  <span className="ui-marke absolute -top-3 left-5 flex items-center gap-1 whitespace-nowrap px-2.5 py-1 text-xs font-medium sm:left-7">
                    {/* Kurz genug fuer eine Zeile: Der volle Satz brach um und
                        lag ueber dem Paketnamen. Der ganze Satz steht im Tooltip. */}
                    <Sparkles className="h-3 w-3" aria-hidden />
                    <span title={`Empfohlen, ${EMPFOHLEN_GRUND}`}>
                      Empfohlen für Privat- und Firmenkunden
                    </span>
                  </span>
                )}
                <h2 id={`paket-${p.id}`} className="text-lg font-medium tracking-[-0.01em] text-ui-tinte sm:text-xl">{p.name}</h2>
                <p className="mt-1 text-sm leading-relaxed text-ui-schiefer">{p.kurz}</p>
                <div className="mt-5">
                  <PaketPreis id={p.id} intervall={intervall} nutzer={nutzer} akzent={p.empfohlen} />
                </div>
                {p.id === 'alles' && <BuendelVorteil intervall={intervall} nutzer={nutzer} />}
                <div className="mt-6 flex-1 border-t border-ui-linie pt-5">
                  <Hinweise punkte={LEISTUNGEN[p.id]} />
                </div>
                <a
                  href="/?registrieren"
                  className={`mt-6 w-full ${p.empfohlen ? KNOPF : KNOPF_ZWEIT}`}
                >
                  {TESTTAGE} Tage kostenlos testen
                </a>
              </section>
            ))}
          </div>
          <div className="space-y-1 text-xs leading-relaxed text-ui-schiefer">
            <p>
              <strong className="font-medium text-ui-tinte">Alle Preise sind Endpreise, {UST_HINWEIS}</strong>{' '}
              Bei der Zahlung kommt nichts hinzu; die Rechnung weist die Umsatzsteuer aus.
            </p>
            <p>Das Angebot richtet sich ausschließlich an Unternehmer (§ 14 BGB), nicht an Verbraucher.</p>
            <EinsteigerHinweis />
          </div>

        </section>

        <section aria-labelledby="staffel">
          <Titel als="h2" id="staffel">Mengenrabatt</Titel>
          <p className={`mt-2 ${EINLEITUNG}`}>
            Preis je Nutzer und {zeitraum}, {UST_HINWEIS} Der Preis der erreichten Staffel gilt für alle Nutzer im Büro.
            {einstieg && <> Oben der Einsteigerpreis bis {einsteigerBisText()}, darunter der reguläre.</>}
          </p>
          <ScrollBereich name="Tabelle: Mengenrabatt" klasse="ui-karte mt-5">
            <table className="w-full text-left text-sm">
              <thead className="text-sm text-ui-schiefer">
                <tr>
                  <th scope="col" className="px-4 pb-3 pt-5 font-normal sm:px-7">Nutzer</th>
                  {PAKETE.map((p) => (
                    <th key={p.id} scope="col" className="px-4 pb-3 pt-5 text-right font-normal sm:px-7">
                      <span className="sm:hidden" aria-hidden>{KURZNAME[p.id]}</span>
                      <span className="sr-only sm:not-sr-only">{p.name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {spannen.map((spanne, i) => (
                  <tr
                    key={spanne}
                    aria-current={i === staffel ? 'true' : undefined}
                    className={`border-t border-ui-linie text-ui-tinte ${i === staffel ? 'bg-ui-knopf/10 font-medium' : ''}`}
                  >
                    <th scope="row" className="px-4 py-3 font-medium sm:px-7">{spanne}</th>
                    {PAKETE.map((p) => (
                      <td key={p.id} className="px-4 py-3 text-right tabular-nums sm:px-7">
                        {preisText(preisJeNutzer(p.id, intervall, STAFFEL_AB[i]!))}
                        <StattRegulaer
                          id={p.id} intervall={intervall} nutzer={STAFFEL_AB[i]!}
                          klasse="block text-xs font-normal" dunkel={i === staffel}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBereich>
        </section>

        <section aria-labelledby="fragen" className="max-w-3xl">
          <Titel als="h2" id="fragen">Häufige Fragen</Titel>
          <div className="ui-karte mt-5 divide-y divide-ui-linie">
            {FRAGEN.map((f) => (
              <details key={f.frage} className="group px-5 py-4 sm:px-7">
                <summary className="flex cursor-pointer list-none items-start gap-3 text-base font-medium text-ui-tinte [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-ui-schiefer transition-transform group-open:rotate-90" aria-hidden />
                  {f.frage}
                </summary>
                <p className="mt-2 pl-7 text-sm leading-relaxed text-ui-schiefer">{f.antwort}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
        <RechtsLinks />
      </footer>
    </div>
  );
}
