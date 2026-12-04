import { afterEach, describe, expect, it } from 'vitest';
import { falldatenAnmelden, falldatenLesen, falldatenVorhanden } from './falldaten';

const abmelden: (() => void)[] = [];
afterEach(() => { while (abmelden.length) abmelden.pop()!(); });
const an = (q: () => unknown) => { const ab = falldatenAnmelden(q); abmelden.push(ab); return ab; };

describe('falldaten', () => {
  it('ohne angemeldete Seite gibt es keinen Fall — und keinen Haken', () => {
    expect(falldatenVorhanden()).toBe(false);
    expect(falldatenLesen()).toBeNull();
  });

  it('liest erst beim Aufruf: den Stand von jetzt, nicht den beim Anmelden', () => {
    let stand = { ziel: 1 };
    an(() => stand);
    expect(falldatenVorhanden()).toBe(true);
    stand = { ziel: 2 };
    expect(falldatenLesen()).toEqual({ ziel: 2 });
  });

  it('abmelden nimmt nur die eigene Quelle zurueck', () => {
    const erste = an(() => ({ seite: 1 }));
    an(() => ({ seite: 2 }));
    erste(); // die erste Seite ist laengst weg — die zweite bleibt
    expect(falldatenLesen()).toEqual({ seite: 2 });
  });

  it('gibt nur ein Objekt weiter; ein Fehler der Quelle sendet nichts', () => {
    an(() => [1, 2]);
    expect(falldatenLesen()).toBeNull();
    an(() => 'text');
    expect(falldatenLesen()).toBeNull();
    an(() => null);
    expect(falldatenLesen()).toBeNull();
    an(() => { throw new Error('kaputt'); });
    expect(falldatenLesen()).toBeNull();
  });
});
