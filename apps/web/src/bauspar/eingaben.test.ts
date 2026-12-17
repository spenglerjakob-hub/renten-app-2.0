import { describe, expect, it } from 'vitest';
import { REGLER, REGLER_IDS, VORGABE, annahmenAus, aufSchritt, schrittweise } from './eingaben';

describe('die Regler der Vergleichsseite', () => {
  it('die Seite beginnt mit 10 Jahren, 6 % Rendite und 1.800 € Eigenbeitrag', () => {
    expect(VORGABE).toMatchObject({
      jahre: 10, rendite: 6, eigenbeitrag: 1800, kinder: 0, alter: 35,
      guthabenzins: 0.5, abschlussgebuehr: 1, ansparquote: 40, darlehenszins: 2.5, darlehenJahre: 10,
      kosten: 0.5, kurseinbruch: 0, marktzins: 4, steuersatz: 20,
    });
  });

  it('Vorgabe und beide Enden liegen bei jedem Regler auf seinem Raster', () => {
    for (const id of REGLER_IDS) {
      const { min, max, vorgabe } = REGLER[id];
      expect(aufSchritt(id, vorgabe), id).toBe(vorgabe);
      expect(aufSchritt(id, min), id).toBe(min);
      expect(aufSchritt(id, max), id).toBe(max);
    }
  });

  it('Schritt für Schritt von einem Ende zum anderen — ohne Rechenrauschen', () => {
    for (const id of REGLER_IDS) {
      const { min, max, schritt } = REGLER[id];
      const stellen = (String(schritt).split('.')[1] ?? '').length;
      let wert: number = min;
      let schritte = 0;
      while (wert < max && schritte < 1000) {
        wert = schrittweise(id, wert, 1);
        schritte++;
        expect(wert, id).toBe(Number(wert.toFixed(stellen)));
      }
      expect(wert, id).toBe(max);
      expect(schritte, id).toBe(Math.round((max - min) / schritt));
    }
  });

  it('über die Enden hinaus geht es nicht', () => {
    expect(schrittweise('jahre', 30, 1)).toBe(30);
    expect(schrittweise('jahre', 1, -1)).toBe(1);
    expect(aufSchritt('rendite', 14.2)).toBe(10);
    expect(aufSchritt('rendite', -3)).toBe(0);
  });

  it('ein Wert aus der Karte rastet auf den Schritt des Reglers', () => {
    expect(aufSchritt('rendite', 4.4370001)).toBe(4.4);
    expect(aufSchritt('rendite', 4.45)).toBe(4.5);
    expect(aufSchritt('eigenbeitrag', 1795)).toBe(1800);
    expect(aufSchritt('darlehenszins', 2.524)).toBe(2.5);
  });

  it('was keine Zahl ist, wird zur Vorgabe', () => {
    expect(aufSchritt('jahre', Number.NaN)).toBe(10);
  });

  it('für den Rechenkern werden Prozent zu Dezimalzahlen', () => {
    expect(annahmenAus(VORGABE)).toEqual({
      eigenbeitrag: 1800, kinder: 0, alter: 35, jahre: 10,
      rendite: 0.06, kosten: 0.005, kurseinbruch: 0,
      guthabenzins: 0.005, abschlussgebuehr: 0.01, ansparquote: 0.4,
      darlehenszins: 0.025, darlehenJahre: 10, marktzins: 0.04, steuersatz: 0.2,
    });
  });
});
