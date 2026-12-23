/**
 * DIE ADRESSE DER SEITE — an einer Stelle.
 *
 * Seit Dezember 2026 liegt die Seite unter zuvo-vorsorge.de (vorher
 * js-rentenplaner.de). Der Name des Programms hat sich damit NICHT geaendert,
 * auch nicht die Postfaecher: info@js-rentenplaner.de bleibt.
 *
 * Wer die Adresse noch einmal aendert, aendert sie hier — und dort, wo
 * TypeScript nicht hinreicht. Welche Stellen das sind, haelt der Test daneben
 * fest (`adressen.test.ts`): die HTML-Einstiege (canonical), der Deploy-Lauf,
 * die Edge Functions und die Datenbank.
 *
 * Ohne Abhaengigkeiten: `vite.config.ts` liest die Datei beim Bauen.
 */
export const LIVE_DOMAIN = 'zuvo-vorsorge.de';

/** Die Live-Seite, ohne Schraegstrich am Ende — so, wie `location.origin` sie liefert. */
export const LIVE_ADRESSE = `https://${LIVE_DOMAIN}`;

/** Die Testseite: derselbe Stand vor der Freigabe, mit Band „Testversion“. */
export const TEST_ADRESSE = `https://test.${LIVE_DOMAIN}`;

/**
 * Bis Dezember 2026. Die alten Adressen leiten auf die neuen weiter; was unter
 * ihnen entstanden ist (Links zur Unterschrift, Nachweise in unterschriebenen
 * Unterlagen), bleibt gueltig. Deshalb nehmen Datenbank und Edge Functions sie
 * weiter an.
 */
export const FRUEHERE_ADRESSEN: readonly string[] = ['https://js-rentenplaner.de', 'https://test.js-rentenplaner.de'];

/** Jede Adresse, unter der die Seite laeuft oder gelaufen ist. */
export const EIGENE_ADRESSEN: readonly string[] = [LIVE_ADRESSE, TEST_ADRESSE, ...FRUEHERE_ADRESSEN];
