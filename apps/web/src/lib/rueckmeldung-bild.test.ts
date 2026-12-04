import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BILD_MAX_DATENBANK, BILD_MAX_ZEICHEN, bildBlob, bildGueltig } from './rueckmeldung-bild';

describe('bildGueltig', () => {
  it('nimmt PNG, JPEG und WebP als Data-URL', () => {
    for (const typ of ['png', 'jpeg', 'webp']) {
      expect(bildGueltig(`data:image/${typ};base64,AAAA`), typ).toBe(true);
      expect(bildGueltig(`data:image/${typ};base64,AAA=`), typ).toBe(true);
    }
  });

  it('weist alles andere ab — vor allem SVG und fremde Adressen', () => {
    expect(bildGueltig('data:image/svg+xml;base64,AAAA')).toBe(false);
    expect(bildGueltig('data:text/html;base64,AAAA')).toBe(false);
    expect(bildGueltig('https://example.org/bild.png')).toBe(false);
    expect(bildGueltig('data:image/png;base64,')).toBe(false);
    expect(bildGueltig('data:image/png;base64,AA AA')).toBe(false);
    expect(bildGueltig('data:image/png;base64,AAAA" onerror="x')).toBe(false);
    expect(bildGueltig('')).toBe(false);
  });

  it('haelt die Grenze ein', () => {
    const kopf = 'data:image/webp;base64,';
    expect(bildGueltig(kopf + 'A'.repeat(BILD_MAX_ZEICHEN - kopf.length))).toBe(true);
    expect(bildGueltig(kopf + 'A'.repeat(BILD_MAX_ZEICHEN - kopf.length + 1))).toBe(false);
  });

  it('bleibt unter der Grenze der Datenbank', () => {
    const sql = readFileSync(
      fileURLToPath(new URL('../../../../supabase/migrations/20261204150000_rueckmeldung_anhang.sql', import.meta.url)),
      'utf8',
    );
    const grenze = /char_length\(bild\) <= (\d+)/.exec(sql);
    expect(grenze, 'Grenze in der Migration').not.toBeNull();
    expect(BILD_MAX_DATENBANK).toBe(Number(grenze![1]));
    expect(BILD_MAX_ZEICHEN).toBeLessThan(BILD_MAX_DATENBANK);
  });
});

describe('bildBlob', () => {
  it('macht aus der Data-URL eine Datei mit ihrem Typ', async () => {
    const blob = bildBlob(`data:image/png;base64,${btoa('PNG-Inhalt')}`);
    expect(blob?.type).toBe('image/png');
    expect(await blob!.text()).toBe('PNG-Inhalt');
  });

  it('gibt nichts her, was kein Bild der drei Arten ist', () => {
    expect(bildBlob('data:image/svg+xml;base64,AAAA')).toBeNull();
    expect(bildBlob('data:text/html;base64,AAAA')).toBeNull();
    expect(bildBlob('https://example.org/bild.png')).toBeNull();
    expect(bildBlob('data:image/png;base64,A')).toBeNull(); // kein gueltiges Base64
  });
});
