/**
 * Fassung der Nutzungsbedingungen, der ein Konto zugestimmt hat.
 *
 * Steht im user_metadata des Kontos (`nutzungsbedingungen`, dazu der
 * Zeitpunkt in `nutzungsbedingungen_am`). user_metadata kann der Nutzer selbst
 * aendern — fuer eine Berechtigung taugte es deshalb nicht. Hier ist es nur
 * der Nachweis, WELCHER Fassung zugestimmt wurde.
 *
 * Neue Fassung: Datum hochsetzen. Dann fragt die Zugangsschranke jedes Konto
 * beim naechsten Besuch einmal erneut.
 */
export const NUTZUNGSBEDINGUNGEN_FASSUNG = '2026-12-07';

/**
 * Was dazu gehoert: die Bestaetigung, den JS-Rentenplaner BERUFLICH zu nutzen
 * — als Unternehmer (§ 14 BGB) oder fuer ein Unternehmen, nicht als
 * Verbraucher. Das Angebot gilt nur fuer Unternehmer (Nutzungsbedingungen,
 * Abschnitt 1); der Haken steht bei der Registrierung und bei jeder erneuten
 * Zustimmung neben dem zu den Bedingungen, und beide werden zusammen
 * gespeichert. Dieser Satz steht an beiden Stellen woertlich gleich.
 */
export const UNTERNEHMER_SATZ = 'Ich nutze den JS-Rentenplaner beruflich — als Unternehmer (§ 14 BGB) oder für ein '
  + 'Unternehmen, nicht als Verbraucher.';

export function zustimmungDaten() {
  const jetzt = new Date().toISOString();
  return {
    nutzungsbedingungen: NUTZUNGSBEDINGUNGEN_FASSUNG, nutzungsbedingungen_am: jetzt,
    unternehmer: true, unternehmer_am: jetzt,
  };
}

/**
 * Hat das Konto der Fassung dieser Seite zugestimmt — oder einer neueren?
 *
 * Test- und Live-Seite teilen die Konten und koennen kurz verschiedene
 * Fassungen verlangen (die Testseite ist voraus). Verlangte
 * jede Seite genau ihre eigene, fragte sie nach jeder Zustimmung auf der
 * anderen erneut, und die Zustimmung dort schriebe ihre Fassung zurueck —
 * ein Hin und Her ohne Ende. Erneut gefragt wird deshalb nur, wer eine
 * aeltere Fassung kennt. Daten im Format JJJJ-MM-TT ordnen sich als Text.
 */
export function hatZugestimmt(metadaten: Record<string, unknown> | undefined): boolean {
  const fassung = metadaten?.nutzungsbedingungen;
  return typeof fassung === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fassung) && fassung >= NUTZUNGSBEDINGUNGEN_FASSUNG;
}
