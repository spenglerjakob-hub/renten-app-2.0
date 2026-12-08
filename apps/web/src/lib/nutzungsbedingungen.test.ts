import { describe, expect, it } from 'vitest';
import { NUTZUNGSBEDINGUNGEN_FASSUNG, UNTERNEHMER_SATZ, hatZugestimmt, zustimmungDaten } from './nutzungsbedingungen';

// Relativ zur Fassung geschrieben: Er gilt auf dem Arbeitszweig wie auf live, wo die aeltere Fassung steht.
describe('hatZugestimmt', () => {
  it('laesst durch, wer der Fassung dieser Seite zugestimmt hat', () => {
    expect(hatZugestimmt({ nutzungsbedingungen: NUTZUNGSBEDINGUNGEN_FASSUNG })).toBe(true);
  });

  it('laesst durch, wer einer neueren Fassung zugestimmt hat — etwa auf der Testseite', () => {
    expect(hatZugestimmt({ nutzungsbedingungen: '2999-12-31' })).toBe(true);
  });

  it('fragt erneut nach einer aelteren Fassung', () => {
    expect(hatZugestimmt({ nutzungsbedingungen: '2026-01-01' })).toBe(false);
  });

  it('fragt ohne Zustimmung oder mit unbrauchbarem Wert', () => {
    expect(hatZugestimmt(undefined)).toBe(false);
    expect(hatZugestimmt({})).toBe(false);
    expect(hatZugestimmt({ nutzungsbedingungen: 'ja' })).toBe(false);
    expect(hatZugestimmt({ nutzungsbedingungen: 20261020 })).toBe(false);
  });
});

describe('zustimmungDaten', () => {
  it('haelt Fassung und Zeitpunkt fest — und dass das Konto beruflich handelt', () => {
    const d = zustimmungDaten();
    expect(d.nutzungsbedingungen).toBe(NUTZUNGSBEDINGUNGEN_FASSUNG);
    expect(d.unternehmer).toBe(true);
    expect(d.unternehmer_am).toBe(d.nutzungsbedingungen_am);
    expect(Number.isNaN(Date.parse(d.nutzungsbedingungen_am))).toBe(false);
    expect(hatZugestimmt(d)).toBe(true);
  });

  it('nennt im Satz zum Haken, worum es geht: Unternehmer, nicht Verbraucher', () => {
    expect(UNTERNEHMER_SATZ).toContain('Unternehmer (§ 14 BGB)');
    expect(UNTERNEHMER_SATZ).toContain('nicht als Verbraucher');
  });
});
