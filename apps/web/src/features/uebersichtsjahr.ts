import { parseDatum } from '@renten/engine';

/**
 * DAS JAHR DER UEBERSICHT — welches Jahr das Ergebnis zeigt.
 *
 * Bei einer Person ist es ihr Rentenbeginn. Beim Paar gibt es zwei Marken:
 * das Jahr, in dem der ERSTE geht (ab da zeigt die Zeitachse Rente), und das
 * Jahr, in dem BEIDE im Ruhestand sind. Vorbelegt ist das zweite; der Regler
 * der Uebersicht reicht vom ersten bis zum Ende der Zeitachse.
 */

/** Die beiden Marken aus den Rentenbeginnen (deutsches Datum) — null, solange keiner lesbar ist. */
export function ruhestandsjahre(rentenbeginne: readonly string[]): { erster: number | null; beide: number | null } {
  const jahre = rentenbeginne
    .map((d) => parseDatum(d)?.jahr)
    .filter((j): j is number => j !== undefined);
  if (jahre.length === 0) return { erster: null, beide: null };
  return { erster: Math.min(...jahre), beide: Math.max(...jahre) };
}

/**
 * Das gezeigte Jahr: die Wahl am Regler, solange es sie auf der Zeitachse
 * gibt — sonst die Vorbelegung. Nach einem Import oder einer Datumsaenderung
 * kann das gewaehlte Jahr ausserhalb der neuen Zeitachse liegen; dann faellt
 * die Wahl zurueck.
 */
export function gezeigtesJahrAus(wahl: number | null, waehlbar: readonly number[], vorbelegt: number | null): number | null {
  return wahl !== null && waehlbar.includes(wahl) ? wahl : vorbelegt;
}
