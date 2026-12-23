/**
 * DER NAME DES PROGRAMMS — an einer Stelle.
 *
 * Seit Dezember 2026 heisst es Zuvo (vorher JS-Rentenplaner). Der Name steht
 * ohne Artikel: „mit Zuvo“, „in Zuvo“, „Rechte an Zuvo“.
 *
 * WAS NICHT MITGEZOGEN IST, mit Absicht:
 *  - „Rentenplaner“ bleibt der Name des BEREICHS — der Rechner mit der
 *    Beratungsstrecke bis zum Gutachten, neben Vorsorge-Check,
 *    Mitarbeiterberatung und den Arbeitgeberseiten.
 *  - Die Schluessel im Speicher des Browsers (`rentenplaner.szenario.v1` …):
 *    Ein neuer Name dort liesse jeden gespeicherten Fall verschwinden.
 *  - Das Postfach (info@js-rentenplaner.de) — siehe lib/adressen.ts.
 *
 * Wo der Name sonst noch steht und nicht aus dieser Datei kommt — die Titel
 * der HTML-Einstiege, die Terminbuchung —, haelt `marke.test.ts` fest.
 *
 * Ohne Abhaengigkeiten: `vite.config.ts` liest die Datei beim Bauen.
 */
export const MARKE = 'Zuvo';

/** Bis Dezember 2026 — fuer den einen Satz, der Bestandsnutzern die Umbenennung erklaert. */
export const FRUEHERER_NAME = 'JS-Rentenplaner';
