import { describe, expect, it } from 'vitest';
import { BERATER_CODE, beraterCodeAus, beraterLink, kontaktAus } from './berater-link';

const CODE = '3f2c1a9e-7b4d-4c8a-9e1f-0a2b3c4d5e6f';

describe('der persönliche Link eines Beraters', () => {
  it('der Code steht als ?b= in der Adresse — nur eine UUID zählt', () => {
    expect(beraterCodeAus(`?b=${CODE}`)).toBe(CODE);
    expect(beraterCodeAus(`?x=1&b=${CODE.toUpperCase()}`)).toBe(CODE);
    expect(beraterCodeAus('')).toBeNull();
    expect(beraterCodeAus('?b=')).toBeNull();
    expect(beraterCodeAus('?b=anna@beispiel.de')).toBeNull();
    expect(beraterCodeAus(`?b=${CODE}x`)).toBeNull();
    expect(beraterCodeAus(`?a=${CODE}`)).toBeNull();
    expect(BERATER_CODE.test(CODE)).toBe(true);
  });

  it('der Link, den der Berater weitergibt', () => {
    expect(beraterLink('/altersvorsorgedepot', CODE, 'https://js-rentenplaner.de'))
      .toBe(`https://js-rentenplaner.de/altersvorsorgedepot?b=${CODE}`);
    expect(beraterCodeAus(new URL(beraterLink('/altersvorsorgedepot', CODE, 'https://js-rentenplaner.de')).search)).toBe(CODE);
  });
});

describe('wer hinter dem Code steht', () => {
  it('Name und Adresse, ohne Rand', () => {
    expect(kontaktAus({ name: ' Anna Beispiel ', email: ' anna@beispiel.de ' })).toEqual({ name: 'Anna Beispiel', email: 'anna@beispiel.de' });
    expect(kontaktAus({ name: '', email: 'anna@beispiel.de' })).toEqual({ name: '', email: 'anna@beispiel.de' });
    expect(kontaktAus({ email: 'anna@beispiel.de', code: CODE })).toEqual({ name: '', email: 'anna@beispiel.de' });
  });

  it('ohne brauchbare Adresse gibt es keinen Kontakt — die Seite bleibt dann ohne Adresse', () => {
    expect(kontaktAus(null)).toBeNull();
    expect(kontaktAus([])).toBeNull();
    expect(kontaktAus('anna@beispiel.de')).toBeNull();
    expect(kontaktAus({ name: 'Anna', email: '' })).toBeNull();
    expect(kontaktAus({ name: 'Anna', email: 'anna@beispiel' })).toBeNull();
    // Ein angehaengtes „?bcc=“ ist keine Adresse — so kommt nichts Fremdes in den mailto-Link.
    expect(kontaktAus({ name: 'Anna', email: 'a@b.de?bcc=x@y.de' })).toBeNull();
    expect(kontaktAus({ name: 'Anna', email: 'kein name@beispiel.de' })).toBeNull();
  });

  it('ein überlanger Name wird gekappt, ein fremder Typ ist kein Name', () => {
    expect(kontaktAus({ name: 'x'.repeat(300), email: 'a@b.de' })!.name).toHaveLength(120);
    expect(kontaktAus({ name: 42, email: 'a@b.de' })).toEqual({ name: '', email: 'a@b.de' });
  });
});
