import { describe, expect, it } from 'vitest';
import { ARBEITGEBER, KUNDEN } from '../components/Seitenleiste';
import { zugangAus, type Zugang } from '../store/zugang';
import { RENTENPLANER, START_BEREICHE, bereichOffen, riegelText, seiteOffen } from './bereiche';

const JETZT = Date.parse('2026-12-02T10:00:00Z');
const zugang = (roh: Record<string, unknown>): Zugang => zugangAus(roh)!;
const [rente, ag] = START_BEREICHE;
const offeneTitel = (z: Zugang | null, ansicht: 'alles' | 'rente' | 'ag' | null = null) =>
  START_BEREICHE.flatMap((b) => b.seiten.filter((s) => seiteOffen({ zugang: z, ansicht }, b.bereich, s, JETZT)).map((s) => s.titel));

describe('die Startseite zeigt jede Seite der Seitenleiste — und den Rechner', () => {
  it('zwei Bereiche, wie die Pakete sie trennen', () => {
    expect(START_BEREICHE.map((b) => [b.bereich, b.paket])).toEqual([['rente', 'rente'], ['ag', 'ag']]);
    expect(rente!.seiten).toEqual([RENTENPLANER, ...KUNDEN]);
    expect(ag!.seiten).toEqual(ARBEITGEBER);
  });

  it('keine Adresse doppelt, genau ein Hauptweg', () => {
    const alle = START_BEREICHE.flatMap((b) => b.seiten);
    expect(new Set(alle.map((s) => s.href)).size).toBe(alle.length);
    expect(alle.filter((s) => s.haupt).map((s) => s.href)).toEqual(['/']);
  });
});

describe('der Riegel', () => {
  const ALLES = [...rente!.seiten, ...ag!.seiten].map((s) => s.titel);

  it('All inklusive, Testphase und Freizugang: alles offen', () => {
    expect(offeneTitel(zugang({ paket: 'alles', quelle: 'abo' }))).toEqual(ALLES);
    expect(offeneTitel(zugang({ paket: 'alles', quelle: 'test', bis: '2026-12-31T10:00:00Z' }))).toEqual(ALLES);
    expect(offeneTitel(zugang({ paket: 'alles', quelle: 'frei', freizugang: 'bestand' }))).toEqual(ALLES);
  });

  it('nur Vorsorgemodelle: Rentenplaner, Vorsorge-Check und Vertragsprüfung sind zu — die Depot-Seite bleibt offen', () => {
    const z = zugang({ paket: 'ag', quelle: 'abo' });
    expect(bereichOffen({ zugang: z }, 'rente', JETZT)).toBe(false);
    expect(bereichOffen({ zugang: z }, 'ag', JETZT)).toBe(true);
    expect(offeneTitel(z)).toEqual(['Altersvorsorgedepot', ...ARBEITGEBER.map((s) => s.titel)]);
  });

  it('nur Rentenplanung: die Arbeitgeber-Seiten sind zu', () => {
    expect(offeneTitel(zugang({ paket: 'rente', quelle: 'abo' }))).toEqual(rente!.seiten.map((s) => s.titel));
  });

  it('eine abgelaufene Testphase öffnet nichts mehr — auch aus dem Zwischenspeicher', () => {
    expect(offeneTitel(zugang({ paket: 'alles', quelle: 'test', bis: '2026-12-01T10:00:00Z' }))).toEqual(['Altersvorsorgedepot']);
  });

  it('ohne Zugang (lokal, ohne Konto-Dienst) ist alles offen, wie in der Zugangsschranke', () => {
    expect(offeneTitel(null)).toEqual(ALLES);
  });

  it('die Ansicht des Entwurfs geht dem Zugang vor', () => {
    const z = zugang({ paket: 'alles', quelle: 'frei', freizugang: 'betreiber' });
    expect(offeneTitel(z, 'ag')).toEqual(['Altersvorsorgedepot', ...ARBEITGEBER.map((s) => s.titel)]);
    expect(offeneTitel(z, 'rente')).toEqual(rente!.seiten.map((s) => s.titel));
    expect(offeneTitel(zugang({ paket: 'ag', quelle: 'abo' }), 'alles')).toEqual(ALLES);
  });
});

describe('was am Riegel steht', () => {
  it('mit Paket: welches man hat und welche den Bereich öffnen', () => {
    const r = riegelText({ zugang: zugang({ paket: 'ag', quelle: 'abo' }) }, rente!);
    expect(r).toEqual({
      agentur: false,
      warum: 'Nicht in Ihrem Paket',
      wie: 'Ihr Paket „Arbeitgeber-Vorsorgemodelle“ enthält diesen Bereich nicht. Freigeschaltet mit „Rentenplanung“ oder „All inklusive“.',
    });
    expect(riegelText({ zugang: zugang({ paket: 'rente', quelle: 'abo' }) }, ag!).wie)
      .toBe('Ihr Paket „Rentenplanung“ enthält diesen Bereich nicht. Freigeschaltet mit „Arbeitgeber-Vorsorgemodelle“ oder „All inklusive“.');
  });

  it('Zugang einer Agentur: kein Paket zu wechseln, nur ein eigenes zu buchen', () => {
    const r = riegelText({ zugang: zugang({ paket: 'ag', quelle: 'agentur', agentur: 'a1' }) }, rente!);
    expect(r.agentur).toBe(true);
    expect(r.warum).toBe('Nicht in Ihrem Zugang');
    expect(r.wie).toContain('Für die Rentenplanung brauchen Sie ein eigenes Paket.');
    // In der Ansicht des Entwurfs zaehlt das angenommene Paket, nicht die Agentur.
    expect(riegelText({ zugang: zugang({ paket: 'ag', quelle: 'agentur', agentur: 'a1' }), ansicht: 'rente' }, ag!).agentur).toBe(false);
  });
});
