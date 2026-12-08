import { describe, expect, it } from 'vitest';
import { ALTE_SCHLUESSEL, altdatenEntfernen } from './altdaten';

describe('Aufräumen nach entfernten Seiten', () => {
  it('löscht die Belegschaft des Betriebs-Checks und lässt alles andere liegen', () => {
    const inhalt = new Map<string, string>([
      ['rentenplaner.betrieb.v1', '{"ohne":{"gruppen":[{"name":"Lager","anzahl":12,"jahresbrutto":36000}]}}'],
      ['rentenplaner.szenario', '{"version":1}'],
    ]);
    altdatenEntfernen({ removeItem: (s) => { inhalt.delete(s); } });
    expect([...inhalt.keys()]).toEqual(['rentenplaner.szenario']);
  });

  it('nennt den Schlüssel des Betriebs-Checks', () => {
    expect(ALTE_SCHLUESSEL).toContain('rentenplaner.betrieb.v1');
  });

  it('ein gesperrter oder fehlender Speicher stört nicht', () => {
    expect(() => altdatenEntfernen({ removeItem: () => { throw new Error('gesperrt'); } })).not.toThrow();
    expect(() => altdatenEntfernen(null)).not.toThrow();
  });
});
