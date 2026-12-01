import { describe, expect, it } from 'vitest';
import { gezeigtesJahrAus, ruhestandsjahre } from './uebersichtsjahr';

describe('das Jahr der Übersicht', () => {
  it('eine Person: ihr Rentenbeginn ist beides', () => {
    expect(ruhestandsjahre(['01.07.2041'])).toEqual({ erster: 2041, beide: 2041 });
  });

  it('ein Paar: der Regler beginnt beim Ersten, vorbelegt ist das Jahr, in dem beide im Ruhestand sind', () => {
    const r = ruhestandsjahre(['01.03.2038', '01.11.2044']);
    expect(r).toEqual({ erster: 2038, beide: 2044 });
    const waehlbar = Array.from({ length: 30 }, (_, i) => 2038 + i);
    expect(gezeigtesJahrAus(null, waehlbar, r.beide)).toBe(2044);
    // Die Reihenfolge der Personen spielt keine Rolle.
    expect(ruhestandsjahre(['01.11.2044', '01.03.2038'])).toEqual(r);
  });

  it('die Wahl am Regler gilt — auch die gemischte Phase davor', () => {
    const waehlbar = [2038, 2039, 2040, 2041, 2042, 2043, 2044, 2045];
    expect(gezeigtesJahrAus(2040, waehlbar, 2044)).toBe(2040);
    expect(gezeigtesJahrAus(2045, waehlbar, 2044)).toBe(2045);
  });

  it('eine Wahl außerhalb der Zeitachse fällt auf die Vorbelegung zurück', () => {
    expect(gezeigtesJahrAus(2030, [2038, 2039, 2044], 2044)).toBe(2044);
  });

  it('ein unlesbares Datum zählt nicht; ohne lesbares gibt es kein Jahr', () => {
    expect(ruhestandsjahre(['', '01.01.2040'])).toEqual({ erster: 2040, beide: 2040 });
    expect(ruhestandsjahre(['', 'x'])).toEqual({ erster: null, beide: null });
    expect(gezeigtesJahrAus(null, [], null)).toBeNull();
  });
});
