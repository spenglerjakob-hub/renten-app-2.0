import { antragsbogenHtml, type AntragsbogenDaten } from './antrag-daten';

/**
 * Den Antragsbogen drucken — in einem eigenen Fenster mit eigenem Dokument
 * (`antragsbogenHtml`), damit der Ausdruck des Gutachtens unberührt bleibt.
 * Alles steht schon im Browser; geladen wird nichts.
 */
export function antragsbogenDrucken(daten: AntragsbogenDaten): boolean {
  const fenster = window.open('', '_blank');
  if (!fenster) return false;
  try {
    fenster.document.open();
    fenster.document.write(antragsbogenHtml(daten));
    fenster.document.close();
    fenster.opener = null;
    fenster.focus();
    fenster.print();
    return true;
  } catch {
    fenster.close();
    return false;
  }
}
