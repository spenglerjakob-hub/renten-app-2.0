/**
 * TAUSENDERPUNKTE BEIM TIPPEN — der Text eines Betragsfelds, neu gesetzt.
 *
 * Aus „45000“ wird „45.000“, aus „1234,5“ wird „1.234,5“. Es zaehlen nur
 * Ziffern und das ERSTE Komma: Getippte oder eingefuegte Punkte fallen weg
 * und werden neu gesetzt, ein zweites Komma ebenso. Hinter dem Komma bleiben
 * hoechstens zwei Stellen, so wie sie getippt sind („12,50“ wird nicht zu
 * „12,5“, solange jemand tippt).
 *
 * DER CURSOR bleibt hinter demselben zaehlenden Zeichen wie vorher — sonst
 * spraenge er bei jedem neuen Punkt ans Ende.
 *
 * @param roh    Der Text des Felds nach dem Tastendruck
 * @param stelle Wo der Cursor in `roh` steht
 * @param minus  Ein fuehrendes Minus bleibt (Felder mit negativer Untergrenze)
 */
export function mitTausenderpunkten(roh: string, stelle: number, minus = false): { text: string; cursor: number } {
  const zaehlend = (t: string) => {
    const z = t.replace(/[^\d,]/g, '');
    const k = z.indexOf(',');
    return k < 0 ? z : z.slice(0, k + 1) + z.slice(k + 1).replace(/,/g, '');
  };
  const kern = zaehlend(roh);
  const komma = kern.indexOf(',');
  const vor = (komma < 0 ? kern : kern.slice(0, komma)).replace(/^0+(?=\d)/, '');
  const nach = komma < 0 ? null : kern.slice(komma + 1, komma + 3);
  // „,5“ wird „0,5“ — die eingefuegte Null zaehlt fuer den Cursor mit.
  const nullDavor = vor === '' && nach !== null;
  const ganz = nullDavor ? '0' : vor.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const vorzeichen = minus && roh.trimStart().startsWith('-') ? '-' : '';
  const text = vorzeichen + ganz + (nach === null ? '' : `,${nach}`);

  const davor = zaehlend(roh.slice(0, stelle)).length + (nullDavor ? 1 : 0);
  let cursor = vorzeichen.length;
  for (let gezaehlt = 0; cursor < text.length && gezaehlt < davor; cursor++) {
    if (/[\d,]/.test(text[cursor]!)) gezaehlt++;
  }
  return { text, cursor };
}

/** Ein Betrag fuer das Feld: Tausenderpunkte, hoechstens zwei Nachkommastellen, keine erzwungenen Nullen. */
export const betragText = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });

/** Der Text eines Felds als Zahl — Punkte sind Tausenderpunkte, das Komma trennt die Nachkommastellen. */
export const zahlAusText = (text: string) => Number(text.replace(/\./g, '').replace(',', '.'));
