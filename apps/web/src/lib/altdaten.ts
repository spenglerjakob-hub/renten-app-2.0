/**
 * AUFRAEUMEN NACH ENTFERNTEN SEITEN.
 *
 * Der Betriebs-Check (entfernt im Dezember 2026) legte die Belegschaft eines
 * Betriebs — Gehaltsgruppen je Firma — im `localStorage` des Geraets ab.
 * Loeschen liess sie sich nur dort („Hier loeschen“). Ohne die Seite gibt es
 * den Knopf nicht mehr. Damit die Angaben nicht fuer immer auf dem Geraet
 * liegen bleiben, raeumt jede Seite hinter der Anmeldung sie weg
 * (`Zugangsschranke`).
 *
 * Ein Schluessel, der hier steht, wird nie wieder vergeben.
 */
export const ALTE_SCHLUESSEL: readonly string[] = ['rentenplaner.betrieb.v1'];

const browserSpeicher = (): Pick<Storage, 'removeItem'> | null => {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
};

export function altdatenEntfernen(speicher: Pick<Storage, 'removeItem'> | null = browserSpeicher()): void {
  if (!speicher) return;
  for (const schluessel of ALTE_SCHLUESSEL) {
    try { speicher.removeItem(schluessel); } catch { /* gesperrter Speicher: dann liegt dort auch nichts Lesbares */ }
  }
}
