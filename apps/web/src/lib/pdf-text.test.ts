import { describe, expect, it } from 'vitest';
import { istPdf, zeilenAus } from './pdf-text';

const bytes = (s: string) => new TextEncoder().encode(s);
const stueck = (str: string, y: number, hasEOL = false) => ({ str, hasEOL, transform: [1, 0, 0, 1, 0, y] });

describe('Ist das eine PDF?', () => {
  it('erkennt den Anfang „%PDF-“ — auch nach wenigen Bytes davor', () => {
    expect(istPdf(bytes('%PDF-1.7\n…'))).toBe(true);
    expect(istPdf(bytes('\ufeff\n%PDF-1.4'))).toBe(true);
    expect(istPdf(bytes('Das ist ein Text, der sich .pdf nennt.'))).toBe(false);
    expect(istPdf(new Uint8Array(0))).toBe(false);
    expect(istPdf(bytes('PK\u0003\u0004 docx').buffer as ArrayBuffer)).toBe(false);
  });
});

describe('Die Stücke einer Seite zu Zeilen', () => {
  it('ein Zeilenende, wo die Höhe wechselt oder pdf.js eines meldet', () => {
    expect(zeilenAus([
      stueck('Der Arbeitgeber gewährt', 700), stueck('einen Zuschuss', 700, true),
      stueck('von 50,00 €', 686), stueck('monatlich.', 686),
      stueck('§ 4 Durchführung', 660),
    ])).toBe('Der Arbeitgeber gewährt einen Zuschuss\nvon 50,00 € monatlich.\n§ 4 Durchführung');
  });

  it('kein Leerzeichen vor einem Satzzeichen, keines doppelt; leere Stücke und Fremdes zählen nicht', () => {
    expect(zeilenAus([stueck('höchstens 100,00 €', 500), stueck(', mindestens', 500), stueck('', 500), stueck(' 15 %', 500), stueck('.', 500), { type: 'beginMarkedContent' }]))
      .toBe('höchstens 100,00 €, mindestens 15 %.');
  });
});
