import { describe, expect, it } from 'vitest';
import { dateiname, groesseText, versorgungsordnungAus } from './bav-versorgungsordnung';
import { oeffnenAus } from './unterschrift-link';

const FIRMA = '11111111-2222-4333-8444-555555555555';
const PFAD = `${FIRMA}/0123456789abcdef01234567.pdf`;
const nbsp = (s: string) => s.replace(/\u00a0/g, ' ');

describe('Die Angabe zur Versorgungsordnung aus der Datenbank', () => {
  it('liest Pfad, Name, Größe, Prüfsumme und Zeitpunkt', () => {
    expect(versorgungsordnungAus({ pfad: PFAD, name: ' Versorgungsordnung 2027.pdf ', groesse: 123456, pruefsumme: 'a'.repeat(64), hochgeladen_am: '2026-12-15T10:00:00Z' }))
      .toEqual({ pfad: PFAD, name: 'Versorgungsordnung 2027.pdf', groesse: 123456, pruefsumme: 'a'.repeat(64), hochgeladenAm: '2026-12-15T10:00:00Z' });
  });

  it('was nicht passt, gilt als „keine“ — vor allem ein Pfad außerhalb des Musters', () => {
    expect(versorgungsordnungAus(null)).toBeNull();
    expect(versorgungsordnungAus('x')).toBeNull();
    expect(versorgungsordnungAus({ pfad: '../geheim.pdf', name: 'x.pdf' })).toBeNull();
    expect(versorgungsordnungAus({ pfad: `${FIRMA}/0123456789abcdef01234567.exe`, name: 'x.pdf' })).toBeNull();
    expect(versorgungsordnungAus({ pfad: PFAD, name: '  ' })).toBeNull();
    // Fehlt Beiwerk, bleibt die Angabe brauchbar
    expect(versorgungsordnungAus({ pfad: PFAD, name: 'x.pdf' })).toEqual({ pfad: PFAD, name: 'x.pdf', groesse: 0, pruefsumme: '', hochgeladenAm: '' });
  });
});

describe('Dateiname und Größe', () => {
  it('ohne Pfad und Steuerzeichen, mit der Endung .pdf, höchstens 200 Zeichen', () => {
    expect(dateiname('C:\\Ablage\\VO  Muster\tGmbH.PDF')).toBe('VO Muster GmbH.PDF');
    expect(dateiname('ordner/unter/vo.pdf')).toBe('vo.pdf');
    expect(dateiname('Versorgungsordnung')).toBe('Versorgungsordnung.pdf');
    expect(dateiname('')).toBe('Versorgungsordnung.pdf');
    const lang = dateiname(`${'x'.repeat(300)}.pdf`);
    expect(lang.length).toBe(200);
    expect(lang.endsWith('.pdf')).toBe(true);
  });

  it('Kilobyte und Megabyte in deutscher Schreibweise', () => {
    expect(nbsp(groesseText(340 * 1024))).toBe('340 KB');
    expect(nbsp(groesseText(1.25 * 1024 * 1024))).toBe('1,3 MB');
    expect(nbsp(groesseText(10))).toBe('1 KB');
  });
});

describe('Die Seite der Unterschrift per Link', () => {
  const antwort = (mehr: Record<string, unknown>) => ({
    status: 'ok', mitarbeiter: 'Anna Beispiel', firma: 'Muster GmbH', entscheidung: 'teilnahme', axa: false, gueltig_bis: '2026-12-22T10:00:00Z',
    festgeschrieben_am: '2026-12-15T10:00:00Z', pruefsummen: { protokoll: 'p' }, unterlagen: { protokoll: '<p>x</p>', vereinbarung: '<p>y</p>' },
    berater: { name: 'Max Beispiel', telefon: '', email: '' }, unterschriften: [], ...mehr,
  });

  it('erfährt, ob eine Versorgungsordnung beiliegt — nur ihren Namen', () => {
    const mit = oeffnenAus(antwort({ versorgungsordnung: { name: 'VO.pdf', pfad: PFAD } }));
    expect(mit.status === 'ok' && mit.versorgungsordnung).toEqual({ name: 'VO.pdf' });
  });

  it('ohne den Schlüssel (ältere Datenbank) oder mit null: keine', () => {
    const ohne = oeffnenAus(antwort({}));
    expect(ohne.status === 'ok' && ohne.versorgungsordnung).toBeNull();
    const leer = oeffnenAus(antwort({ versorgungsordnung: null }));
    expect(leer.status === 'ok' && leer.versorgungsordnung).toBeNull();
  });
});
