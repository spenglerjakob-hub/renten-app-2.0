import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BETREIBER } from './betreiber';
import type { RechtsSeite } from './Seite';

/**
 * Die Rechtstexte in ihren zwei Ansichten (Seite.tsx sagt, warum es zwei
 * gibt). Geprueft wird am fertigen Text, wie der Browser ihn bekommt:
 *
 *  - LIVE steht nie ein Platzhalter, kein Pruefhinweis und kein „Entwurf“.
 *    Der Abschnitt zum Abo fehlt, bis abgerechnet wird — die Vereinbarung
 *    zur Auftragsverarbeitung steht trotzdem da.
 *  - Die Nummern der Abschnitte laufen in jeder Ansicht luckenlos, und die
 *    Verweise nennen die Nummer, die der Leser sieht.
 */
async function seite(umgebung: 'live' | 'test', welche: RechtsSeite, abrechnung = false) {
  vi.resetModules();
  vi.stubEnv('VITE_UMGEBUNG', umgebung);
  vi.doMock('../lib/abrechnung', () => ({ ABRECHNUNG_GESTARTET: abrechnung }));
  const { Seite } = await import('./Seite');
  const html = renderToStaticMarkup(<Seite seite={welche} />);
  return {
    text: html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' '),
    titel: [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')),
  };
}
afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock('../lib/abrechnung'); });

const ALLE: RechtsSeite[] = ['impressum', 'datenschutz', 'nutzungsbedingungen'];
/** Ein Platzhalter oder Pruefhinweis: eine eckige Klammer mit Text darin. */
const KLAMMER = /\[[A-Za-zÄÖÜäöü]/;
const NB_OHNE_ABO = [
  '1. Geltungsbereich', '2. Leistungen', '3. Konto', '4. Daten Ihrer Kunden', '5. Rechte an Zuvo',
  '6. Nicht erlaubt', '7. Verfügbarkeit und Änderungen', '8. Haftung', '9. Sperrung und Kündigung',
  '10. Änderungen dieser Bedingungen', '11. Schlussbestimmungen', 'Anlage: Vereinbarung zur Auftragsverarbeitung',
];
const NB_MIT_ABO = [
  '1. Geltungsbereich', '2. Leistungen', '3. Konto', '4. Abo, Preise und Zahlung', '5. Daten Ihrer Kunden',
  '6. Rechte an Zuvo', '7. Nicht erlaubt', '8. Verfügbarkeit und Änderungen', '9. Haftung',
  '10. Sperrung und Kündigung', '11. Änderungen dieser Bedingungen', '12. Schlussbestimmungen',
  'Anlage: Vereinbarung zur Auftragsverarbeitung',
];

describe('Rechtstexte auf der Live-Seite', () => {
  it('zeigen keinen Platzhalter, keinen Prüfhinweis und kein „Entwurf“', async () => {
    for (const s of ALLE) {
      const { text } = await seite('live', s);
      expect(text, s).not.toMatch(KLAMMER);
      expect(text, s).not.toMatch(/Entwurf|Ansicht der Testseite|prüfen lassen|Noch offen/);
    }
  });

  it('nennen im Impressum, wer Zuvo betreibt — vollständig', async () => {
    const { text, titel } = await seite('live', 'impressum');
    for (const angabe of [BETREIBER.name, BETREIBER.strasse, BETREIBER.ort, BETREIBER.email, BETREIBER.telefon]) {
      expect(angabe.trim()).not.toBe('');
      expect(angabe).not.toMatch(/[[\]]/);
      expect(text).toContain(angabe);
    }
    expect(titel).toContain('Angaben gemäß § 5 DDG');
    expect(titel).toContain('Kontakt');
    // Was es nicht gibt, hat keinen Abschnitt — statt eines Platzhalters.
    expect(titel.includes('Umsatzsteuer')).toBe(BETREIBER.ustIdNr !== '');
    expect(titel.includes('Angaben als Versicherungsvermittler')).toBe(BETREIBER.vermittler !== null);
  });

  it('nennen in der Datenschutzerklärung den Verantwortlichen, den Stand und die Aufsichtsbehörde', async () => {
    const { text } = await seite('live', 'datenschutz');
    expect(text).toContain(`${BETREIBER.name}, ${BETREIBER.strasse}, ${BETREIBER.ort}`);
    expect(text).toMatch(/Stand: \d{1,2}\. [A-ZÄa-zä]+ \d{4}/);
    expect(text).toContain(BETREIBER.aufsicht);
  });

  it('nennen in der Datenschutzerklärung die Terminbuchung — wer verantwortlich ist und wie lange die Angaben bleiben', async () => {
    const { text, titel } = await seite('live', 'datenschutz');
    expect(titel).toContain('13. Terminbuchung und weitere Seiten');
    // Die Nutzungsbedingungen verweisen auf diese Nummern — sie duerfen nicht wandern.
    expect(titel).toContain('7. bAV-Mitarbeiterberatung');
    expect(titel).toContain('15. Speicherdauer im Überblick');
    expect(titel).toContain('17. Datensicherheit');
    expect(text).toContain('Abrufen kann diese Angaben nur der Berater, dem die Buchungsseite gehört.');
    expect(text).toContain('spätestens 90 Tage nach dem Termin');
    expect(text).toContain('Die E-Mail nennt Tag, Uhrzeit und Art des Termins — keine Angaben des Kunden.');
    expect(text).toContain('DSGVO). Von uns erhalten Sie keine E-Mail');
  });

  it('beschreiben die Terminbuchung als Anfrage — mit der Anschrift beim Termin zu Hause', async () => {
    const { text } = await seite('live', 'datenschutz');
    expect(text).toContain('Fragen Sie darüber einen Termin an, speichern wir');
    expect(text).toContain('bei einem Termin bei Ihnen zu Hause Ihre Anschrift');
    expect(text).toContain('Fest ist der Termin erst, wenn der Berater ihn bestätigt — Bescheid gibt er Ihnen selbst.');
    expect(text).toContain('nicht Ihre — auch nicht Ihre Anschrift');
    expect(text).not.toMatch(/Termin buchen|Termin gebucht|Zeitpunkt der Buchung/);
    const bedingungen = (await seite('live', 'nutzungsbedingungen')).text;
    expect(bedingungen).toContain('Ihre Kunden fragen dort einen Termin an; ob er zustande kommt, entscheiden Sie');
    expect(bedingungen).toContain('Der Anbieter benachrichtigt Sie über Anfragen und Absagen; Ihre Kunden schreibt er nicht an');
    expect(bedingungen).toContain('bei einem Termin beim Kunden zu Hause dessen Anschrift');
  });

  it('haben die Vereinbarung zur Auftragsverarbeitung — auch ohne den Abschnitt zum Abo', async () => {
    const { text, titel } = await seite('live', 'nutzungsbedingungen');
    expect(titel).toEqual(NB_OHNE_ABO);
    expect(text).not.toContain('Abo, Preise und Zahlung');
    expect(text).not.toContain('Einsteigerpreis');
    // Die Verweise folgen der Zaehlung dieser Ansicht.
    expect(text).toContain('für die Daten nach Abschnitt 4.');
    expect(text).not.toContain('kündigen Sie es zuerst');
    expect(text).not.toContain('wie in Abschnitt');
    expect(text).toContain('indem Sie Ihr Konto löschen. Bei Verstößen');
    // Der Kern der Vereinbarung nach Art. 28 Abs. 3 DSGVO.
    for (const punkt of [
      '1. Gegenstand, Zweck und Dauer.', '2. Art der Daten.', '3. Betroffene Personen.', '4. Weisungen.',
      '5. Vertraulichkeit.', '6. Sicherheit.', '7. Weitere Auftragsverarbeiter.', '8. Unterstützung.',
      '9. Verletzungen des Datenschutzes.', '10. Löschung und Rückgabe.', '11. Nachweise.',
    ]) expect(text, punkt).toContain(punkt);
    expect(text).toContain('Nur für Unternehmer.');
    expect(text).toContain('Verbraucher (§ 13 BGB) können kein Konto anlegen.');
  });

  it('bekommen den Abschnitt zum Abo mit dem Start der Abrechnung — weiter ohne Klammern', async () => {
    const { text, titel } = await seite('live', 'nutzungsbedingungen', true);
    expect(titel).toEqual(NB_MIT_ABO);
    expect(text).toContain('für die Daten nach Abschnitt 5.');
    expect(text).toContain('kündigen Sie es zuerst (Abschnitt 4).');
    expect(text).toContain('wie in Abschnitt 4 beschrieben');
    expect(text).not.toMatch(KLAMMER);
  });
});

describe('Rechtstexte auf der Testseite', () => {
  it('zeigen den ganzen Text samt Abschnitt zum Abo und den Prüfhinweisen', async () => {
    const { text, titel } = await seite('test', 'nutzungsbedingungen');
    expect(titel).toEqual(NB_MIT_ABO);
    expect(text).toContain('Ansicht der Testseite.');
    expect(text).toMatch(KLAMMER);
    expect(text).toContain('für die Daten nach Abschnitt 5.');
    // „Nur für Unternehmer“ im Abo-Abschnitt verweist auf den Geltungsbereich.
    expect(text).toContain('insgesamt (Abschnitt 1)');
  });

  it('die Anlage zur Auftragsverarbeitung nennt die Terminbuchung — der Prüfhinweis dazu ist erledigt', async () => {
    const datenschutz = (await seite('test', 'datenschutz')).text;
    expect(datenschutz).not.toContain('nennt die Terminbuchung nicht ausdrücklich');
    for (const umgebung of ['test', 'live'] as const) {
      const { text } = await seite(umgebung, 'nutzungsbedingungen');
      expect(text).toContain('über Ihre Links (Vorsorge-Check, Unterschrift, Terminbuchung)');
      expect(text).toContain('und über Ihre Buchungsseite Termine vereinbaren können');
      expect(text).toContain('in der Terminbuchung Name, Telefonnummer oder E-Mail-Adresse, die Nachricht des Kunden');
      expect(text).toContain('auch, wer über Ihre Buchungsseite einen Termin anfragt');
    }
  });

  it('die Nutzungsbedingungen nennen den neuen Namen, die neue Adresse und einmal, wie es vorher hieß', async () => {
    for (const umgebung of ['test', 'live'] as const) {
      const { text } = await seite(umgebung, 'nutzungsbedingungen');
      expect(text).toContain('gelten für die Nutzung von Zuvo unter zuvo-vorsorge.de');
      expect(text).toContain('Bis Dezember 2026 hieß das Angebot JS-Rentenplaner und lag unter js-rentenplaner.de');
      expect(text.split('JS-Rentenplaner')).toHaveLength(2);
    }
  });

  it('sagen im Impressum, was der Betreiber noch eintragen muss', async () => {
    const { text } = await seite('test', 'impressum');
    expect(text.includes('Noch offen in betreiber.ts')).toBe(BETREIBER.ustIdNr === '' || BETREIBER.vermittler === null);
  });
});
