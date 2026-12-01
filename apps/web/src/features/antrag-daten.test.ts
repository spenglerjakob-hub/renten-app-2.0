import { beforeEach, describe, expect, it } from 'vitest';
import { antragLoesungSchema } from '@renten/schema';
import {
  angabenBereinigt, angabenFuer, antragMail, antragText, antragsbogenHtml, htmlText, mailAdresseGueltig,
  MAILTO_SICHER_BIS,
} from './antrag-daten';
import { useAntragsangaben } from '../store/antragsangaben';

const loesung = (x: Partial<Parameters<typeof antragLoesungSchema.parse>[0]>) =>
  antragLoesungSchema.parse({ id: 'p', art: 'privat', anbieter: 'Musterleben', ...x });

const daten = {
  kunde: 'Familie <Muster>',
  loesungen: [
    loesung({ id: 'p', anbieter: 'Musterleben "Plus"', person: 'Max', beitragMonat: 100, renteMonat: 250 }),
    loesung({ id: 'g', art: 'bav', anbieter: 'GGF', person: 'Max', agZuschussMonat: 300, renteMonat: 400 }),
  ],
  angaben: { bezugsrecht: { p: 2, g: 1 }, bank: { inhaber: 'Max <script>', iban: 'DE89370400440532013000' } },
  stand: new Date('2026-12-01T12:00:00Z'),
};

describe('Angaben je Loesung', () => {
  it('vorbelegt der erste Punkt, Fremdes faellt weg, die Bank bleibt', () => {
    const l = [loesung({ id: 'p' }), loesung({ id: 'g', art: 'bav' })];
    expect(angabenFuer({ bezugsrecht: { p: 3, alt: 2 }, bank: { inhaber: 'A', iban: 'DE89' } }, l))
      .toEqual({ bezugsrecht: { p: 3, g: 1 }, bank: { inhaber: 'A', iban: 'DE89' } });
  });

  it('bereinigt: IBAN ohne Leerzeichen, Inhaber ohne Rand, eine leere Bank faellt weg', () => {
    expect(angabenBereinigt({ bezugsrecht: { p: 1 }, bank: { inhaber: ' Max ', iban: 'de89 3704' } }))
      .toEqual({ bezugsrecht: { p: 1 }, bank: { inhaber: 'Max', iban: 'DE893704' } });
    expect(angabenBereinigt({ bezugsrecht: {}, bank: { inhaber: ' ', iban: '' } })).toEqual({ bezugsrecht: {} });
  });
});

describe('die E-Mail an den Berater', () => {
  const mail = { ...daten, kunde: 'Familie Muster', mitBank: true, berater: 'Büro Beispiel' };

  it('der Text nennt Kunde, Lösungen, Bezugsrecht mit Nummer und die Bankverbindung', () => {
    const t = antragText(mail);
    expect(t).toContain('Angaben für den Antrag\nKunde: Familie Muster\nStand: 1.12.2026\nBerater: Büro Beispiel');
    expect(t).toContain('1. Musterleben "Plus" (Private Rente) – für Max\n   Beitrag im Monat: 100 €\n   Laut Angebot: 250 € Rente im Monat\n'
      + '   Bezugsrecht im Todesfall: 2 – Kinder, ersatzweise der Ehegatte');
    expect(t).toContain('2. GGF (Betriebsrente) – für Max\n   Beitrag im Monat: Arbeitgeber 300 €');
    expect(t).toContain('Bankverbindung\nKontoinhaber: Max <script>\nIBAN: DE89 3704 0044 0532 0130 00');
    // Der Wortlaut des Bezugsrechts steht im Antragsbogen, nicht in der E-Mail — sie bleibt kurz.
    expect(t).not.toContain('i.S.v. § 10');
    expect(t.endsWith('Erstellt mit dem JS-Rentenplaner.')).toBe(true);
  });

  it('ohne Haken bleibt die Bankverbindung draussen — die IBAN steht dann nirgends im Text', () => {
    const t = antragText({ ...mail, mitBank: false });
    expect(t).toContain('Bankverbindung\nNicht in dieser E-Mail — sie folgt getrennt.');
    expect(t).not.toMatch(/DE89|Kontoinhaber/);
  });

  it('nur Betriebsrente: keine Bankverbindung; eine falsche IBAN steht mit dem Grund da', () => {
    expect(antragText({ ...mail, loesungen: [mail.loesungen[1]!] })).not.toContain('Bankverbindung');
    const falsch = antragText({ ...mail, angaben: { ...mail.angaben, bank: { inhaber: 'Max', iban: 'DE23660555555555' } } });
    expect(falsch).toMatch(/IBAN: DE23 6605 5555 5555 \(bitte prüfen: Eine deutsche IBAN hat 22 Stellen/);
    expect(antragText({ ...mail, angaben: { bezugsrecht: {} } })).toContain('Bezugsrecht im Todesfall: noch offen');
    expect(antragText({ ...mail, angaben: { bezugsrecht: {} } })).toContain('Bankverbindung\nnoch offen');
  });

  it('als mailto: Empfänger, Betreff und Text, mit CRLF — über unseren Server läuft nichts', () => {
    const m = antragMail('berater@beispiel.de', mail);
    expect(m.startsWith('mailto:berater@beispiel.de?subject=')).toBe(true);
    const u = new URL(m);
    expect(u.searchParams.get('subject')).toBe('Angaben für den Antrag – Familie Muster');
    expect(u.searchParams.get('body')).toBe(antragText(mail).replace(/\n/g, '\r\n'));
    expect(m).not.toMatch(/\n/);
    expect(m).not.toContain('https://');
  });

  it('eine unbrauchbare Adresse kommt nicht in den Verweis — der Empfänger bleibt leer', () => {
    expect(antragMail('', mail).startsWith('mailto:?subject=')).toBe(true);
    expect(antragMail('a@b.de?bcc=x@y.de', mail).startsWith('mailto:?subject=')).toBe(true);
    expect(antragMail('kein name@beispiel.de', mail).startsWith('mailto:?subject=')).toBe(true);
    expect(mailAdresseGueltig(' berater@beispiel.de ')).toBe(true);
    expect(mailAdresseGueltig('berater@beispiel')).toBe(false);
  });

  it('vier Lösungen passen in einen Verweis, den jedes E-Mail-Programm annimmt', () => {
    const viele = ['a', 'b', 'c', 'd'].map((id) => loesung({ id, anbieter: 'Musterleben Flex', person: 'Maximilian', beitragMonat: 150, renteMonat: 250 }));
    const m = antragMail('berater@beispiel.de', {
      ...mail, loesungen: viele, angaben: { bezugsrecht: { a: 1, b: 2, c: 3, d: 4 }, bank: mail.angaben.bank },
    });
    expect(m.length).toBeLessThan(MAILTO_SICHER_BIS);
  });
});

describe('Antragsbogen', () => {
  it('alle Angaben als Text — nichts davon wird Markup', () => {
    const html = antragsbogenHtml(daten);
    expect(html).toContain('Familie &lt;Muster&gt;');
    expect(html).toContain('Max &lt;script&gt;');
    expect(html).toContain('Musterleben &quot;Plus&quot;');
    expect(html).not.toContain('<script>');
    expect(htmlText(`a&b'"`)).toBe('a&amp;b&#39;&quot;');
  });

  it('Bezugsrecht im Wortlaut, IBAN in Vierergruppen', () => {
    const html = antragsbogenHtml(daten);
    expect(html).toContain('2. die Kinder des Versicherungsnehmers (VN)');
    expect(html).toContain('DE89 3704 0044 0532 0130 00');
  });

  it('ohne Ausweiskopie und ohne Bilder — und mit dem Hinweis, dass nichts gespeichert ist', () => {
    const html = antragsbogenHtml(daten);
    expect(html).not.toMatch(/<img|Personalausweis|Ausweiskopie|90 Tage/);
    expect(html).toContain('Diese Angaben sind dort nicht gespeichert.');
  });

  it('eine falsche IBAN steht mit dem Grund daneben, eine fehlende als offen', () => {
    const mit = (iban: string) => antragsbogenHtml({ ...daten, angaben: { ...daten.angaben, bank: { inhaber: 'Max', iban } } });
    expect(mit('DE23 6605 5555 5555 54')).toContain(
      'DE23 6605 5555 5555 54 <span class="leer">(Eine deutsche IBAN hat 22 Stellen — hier sind es 18.)</span>');
    expect(mit('DE89 3704 0044 0532 0130 01')).toContain('(Die Prüfziffer stimmt nicht: Die zwei Ziffern nach „DE“');
    expect(mit('DE89 3704 0044 0532 0130 01')).not.toMatch(/\(\(|\)\)|\([^()]*\(/);
    expect(mit('')).toContain('<td class="wert"><span class="leer">noch offen</span></td>');
    expect(antragsbogenHtml(daten)).not.toMatch(/Prüfziffer|Stellen —/);
  });

  it('nur bAV: keine Bankverbindung', () => {
    expect(antragsbogenHtml({ ...daten, loesungen: [daten.loesungen[1]!] })).not.toContain('Bankverbindung');
  });
});

describe('die Angaben stehen nur im Arbeitsspeicher — und nie beim falschen Fall', () => {
  const store = () => useAntragsangaben.getState();
  const bank = { bezugsrecht: { p: 3 }, bank: { inhaber: 'Max Muster', iban: 'DE89370400440532013000' } };

  beforeEach(() => {
    store().leeren();
    useAntragsangaben.setState({ loesungen: [], konto: null });
  });

  it('der Store hat keinen dauerhaften Speicher', () => {
    expect('persist' in useAntragsangaben).toBe(false);
  });

  it('derselbe Fall behält die Angaben — auch wenn eine Lösung dazukommt oder wegfällt', () => {
    store().fuerFall(['p', 'g'], 'berater@beispiel.de');
    store().setze({ angaben: bank, kunde: 'Familie Muster', weitergegeben: true });
    store().fuerFall(['p', 'g', 'neu'], 'berater@beispiel.de');
    expect(store().angaben).toEqual(bank);
    store().fuerFall(['g'], 'berater@beispiel.de');
    expect(store()).toMatchObject({ angaben: bank, kunde: 'Familie Muster', weitergegeben: true, loesungen: ['g'] });
  });

  it('ein anderer Plan beginnt leer: Keine Lösung von vorhin ist mehr dabei', () => {
    store().fuerFall(['p', 'g'], 'berater@beispiel.de');
    store().setze({ angaben: bank, kunde: 'Familie Muster', empfaenger: 'innendienst@beispiel.de', mitBank: false, weitergegeben: true });
    store().fuerFall(['x', 'y'], 'berater@beispiel.de');
    expect(store()).toMatchObject({
      angaben: { bezugsrecht: {} }, kunde: null, empfaenger: null, mitBank: true, weitergegeben: false, loesungen: ['x', 'y'],
    });
  });

  it('nach „Neu beginnen“ und der nächsten Annahme ebenso — und bei einem anderen Konto', () => {
    store().fuerFall(['p'], 'berater@beispiel.de');
    store().setze({ angaben: bank });
    // Neu begonnen: nichts ist angenommen — die Angaben des Falls davor sind damit schon weg.
    store().fuerFall([], 'berater@beispiel.de');
    expect(store().angaben).toEqual({ bezugsrecht: {} });
    store().fuerFall(['q'], 'berater@beispiel.de');
    expect(store().angaben).toEqual({ bezugsrecht: {} });

    store().fuerFall(['q'], 'berater@beispiel.de');
    store().setze({ angaben: bank });
    store().fuerFall(['q'], 'kollege@beispiel.de');
    expect(store().angaben).toEqual({ bezugsrecht: {} });
    expect(store().konto).toBe('kollege@beispiel.de');
  });

  it('„Angaben leeren“ leert alles Eingetragene', () => {
    store().fuerFall(['p'], null);
    store().setze({ angaben: bank, kunde: 'x', weitergegeben: true });
    store().leeren();
    expect(store()).toMatchObject({ angaben: { bezugsrecht: {} }, kunde: null, weitergegeben: false });
  });
});
