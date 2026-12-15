/**
 * Den Text einer PDF lesen — im Browser, ohne Server.
 *
 * Fuer die Versorgungsordnung einer Firma: Aus dem Text schlaegt die
 * Mustererkennung (`mitarbeiter/versorgungsordnung-lesen.ts`) Modell und
 * Zuschuss vor. Die Datei verlaesst dafuer den Rechner nicht.
 *
 * pdf.js wird erst geladen, wenn jemand eine PDF auslesen laesst — es ist
 * gross und gehoert nicht ins Buendel der Mitarbeiterberatung. Gelesen wird
 * nur der Text; gezeichnet wird nichts, Schriften werden nicht eingebunden,
 * und Skripte in der PDF fuehrt pdf.js nicht aus.
 *
 * Eine gescannte PDF hat keinen Text: Das Ergebnis ist dann leer, und der
 * Aufrufer sagt das dazu.
 */

/** So viele Seiten werden gelesen — eine Versorgungsordnung hat selten mehr als zwanzig. */
export const PDF_SEITEN_MAX = 60;

export type PdfTextFehler = 'kein-pdf' | 'geschuetzt' | 'fehler';

/** Beginnt die Datei wie eine PDF? Der Dateityp des Browsers allein genuegt nicht. */
export function istPdf(daten: ArrayBuffer | Uint8Array): boolean {
  const b = daten instanceof Uint8Array ? daten : new Uint8Array(daten);
  // „%PDF-“ — manche Dateien haben davor wenige Bytes
  for (let i = 0; i < Math.min(b.length - 4, 1024); i += 1) {
    if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46 && b[i + 4] === 0x2d) return true;
  }
  return false;
}

interface Stueck { str: string; hasEOL: boolean; transform: number[] }
const istStueck = (x: unknown): x is Stueck =>
  typeof x === 'object' && x !== null && typeof (x as Stueck).str === 'string' && Array.isArray((x as Stueck).transform);

/**
 * Die Stuecke einer Seite zu Zeilen: Ein Zeilenende, wo pdf.js eines meldet
 * oder die Hoehe wechselt. Innerhalb einer Zeile ein Leerzeichen, wo keines
 * steht und das naechste Stueck nicht mit einem Satzzeichen beginnt.
 */
export function zeilenAus(stuecke: readonly unknown[]): string {
  let text = '';
  let y: number | null = null;
  for (const s of stuecke) {
    if (!istStueck(s)) continue;
    const hoehe = Number(s.transform[5]);
    if (y !== null && Number.isFinite(hoehe) && Math.abs(hoehe - y) > 2 && !text.endsWith('\n')) text += '\n';
    if (s.str !== '') {
      if (text !== '' && !/[\s\n]$/.test(text) && !/^[\s.,;:!?)%]/.test(s.str)) text += ' ';
      text += s.str;
      if (Number.isFinite(hoehe)) y = hoehe;
    }
    if (s.hasEOL && !text.endsWith('\n')) text += '\n';
  }
  return text.replace(/[ \t]+\n/g, '\n').replace(/ {2,}/g, ' ').trim();
}

/**
 * Der Text aller Seiten, je Seite durch eine Leerzeile getrennt.
 *
 * Der Worker von pdf.js kommt als Worker von Vite ins Buendel (`?worker`): eine
 * gewoehnliche .js-Datei bei den anderen — eine .mjs-Datei liefert nicht
 * jeder Server mit dem richtigen Typ aus. Er lebt nur fuer diesen einen Aufruf.
 */
export async function pdfText(daten: ArrayBuffer): Promise<string | PdfTextFehler> {
  if (!istPdf(daten)) return 'kein-pdf';
  let arbeiter: Worker | null = null;
  try {
    const [pdfjs, { default: PdfArbeiter }] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?worker'),
    ]);
    arbeiter = new PdfArbeiter();
    const worker = pdfjs.PDFWorker.fromPort({ port: arbeiter }) as InstanceType<typeof pdfjs.PDFWorker>;
    // Eine Kopie: pdf.js uebergibt den Puffer an seinen Worker, der Aufrufer braucht ihn noch (Pruefsumme, Hochladen).
    const aufgabe = pdfjs.getDocument({ data: new Uint8Array(daten.slice(0)), worker, isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
    try {
      const pdf = await aufgabe.promise;
      const seiten: string[] = [];
      for (let n = 1; n <= Math.min(pdf.numPages, PDF_SEITEN_MAX); n += 1) {
        const seite = await pdf.getPage(n);
        const inhalt = await seite.getTextContent();
        seiten.push(zeilenAus(inhalt.items));
        seite.cleanup();
      }
      return seiten.filter((s) => s !== '').join('\n\n');
    } finally {
      await aufgabe.destroy().catch(() => undefined);
      worker.destroy();
    }
  } catch (e) {
    return e instanceof Error && e.name === 'PasswordException' ? 'geschuetzt' : 'fehler';
  } finally {
    arbeiter?.terminate();
  }
}
