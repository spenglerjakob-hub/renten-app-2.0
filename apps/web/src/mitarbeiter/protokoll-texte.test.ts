import { describe, expect, it } from 'vitest';
import { beratungDatenSchema, firmenAngebotSchema, type FirmenModellDaten } from '@renten/schema';
import { beitragsRechnung } from './rechnung';
import {
  BETRAG_LEER, VORTEIL_ABGABEN, angebotPunkte, angebotVorteile, beratenVon, betragText, erklaerungPunkt, nettoZeile, ortUndDatum,
  umwandlungsWeg, vertragImSatz, verzichtText, type ProtokollPunkt, type ProtokollVorteil,
} from './protokoll-texte';

const nbsp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
/** Alle Saetze eines Punkts, eingerueckt nach der Ebene — so liest sich die Erklaerung auf dem Papier. */
const zeilen = (punkte: ProtokollPunkt[], ebene = 0): string[] =>
  punkte.flatMap((p) => [`${'  '.repeat(ebene)}${nbsp(p.text)}`, ...zeilen(p.unter ?? [], ebene + 1)]);

const angebot = (modell: FirmenModellDaten, over: Record<string, unknown> = {}) =>
  firmenAngebotSchema.parse({ bundesland: 'Bayern', versicherer: 'Muster Leben AG', ukasse: 'Muster-Kasse e. V.', modell, ...over });

/** Die Staffel aus dem Protokoll der Praxis: ab 50 € Umwandlung 50 € Zuschuss, ab 70 € 70 €. */
const STAFFEL: FirmenModellDaten = { art: 'frei', quote: 0, deckelMonat: 0, stufen: [{ abMonat: 70, betragMonat: 70 }, { abMonat: 50, betragMonat: 50 }] };

const beratung = (umwandlungMonat: number) => beratungDatenSchema.parse({
  angaben: { name: 'Anna Beispiel', geburtsdatum: '15.04.1990', jahresbrutto: 48_000 },
  umwandlungMonat,
});

const FREI_VON_ABGABEN = '  Diese Entgeltumwandlung ist steuer- und sozialversicherungsfrei bis zur Höhe der gesetzlich vorgegebenen Grenzen.';
const ERSETZT = '  Dieser ersetzt die Verpflichtung des Arbeitgebers nach dem Betriebsrentenstärkungsgesetz (BRSG) und beträgt mindestens den gesetzlichen Zuschuss.';

describe('Beträge und Vertrag im Satz', () => {
  it('Beträge immer mit Cent', () => {
    expect(nbsp(betragText(50))).toBe('50,00 €');
    expect(nbsp(betragText(1234.5))).toBe('1.234,50 €');
  });

  it('der Artikel folgt dem Weg: eine Direktversicherung, einen Pensionsfonds', () => {
    const a = angebot(STAFFEL);
    expect(vertragImSatz('direkt', a, 'unbestimmt')).toBe('eine Direktversicherung bei Muster Leben AG');
    expect(vertragImSatz('direkt', a, 'bestimmt')).toBe('die Direktversicherung bei Muster Leben AG');
    expect(vertragImSatz('direkt', a, 'mein', false)).toBe('meine Direktversicherung');
    expect(vertragImSatz('direkt', angebot(STAFFEL, { durchfuehrungsweg: 'pensionsfonds' }), 'unbestimmt')).toBe('einen Pensionsfonds bei Muster Leben AG');
    expect(vertragImSatz('direkt', angebot(STAFFEL, { durchfuehrungsweg: 'pensionskasse' }), 'mein', false)).toBe('meine Pensionskasse');
    expect(vertragImSatz('ukasse', a, 'bestimmt')).toBe('die Unterstützungskasse Muster-Kasse e. V.');
    // Die Kasse des Arbeitgebers: mit Namen nie „eine“, und nie „meine“
    expect(vertragImSatz('ukasse', a, 'unbestimmt')).toBe('die Unterstützungskasse Muster-Kasse e. V.');
    expect(vertragImSatz('ukasse', a, 'mein', false)).toBe('die Unterstützungskasse');
    expect(vertragImSatz('ukasse', angebot(STAFFEL, { ukasse: '' }), 'unbestimmt')).toBe('eine Unterstützungskasse');
  });

  it('ohne Versicherer steht nur die Art des Vertrags', () => {
    expect(vertragImSatz('direkt', angebot(STAFFEL, { versicherer: ' ' }), 'unbestimmt')).toBe('eine Direktversicherung');
  });

  it('die Umwandlung fließt nur beim Matching in die Unterstützungskasse dorthin', () => {
    expect(umwandlungsWeg(angebot(STAFFEL))).toBe('direkt');
    expect(umwandlungsWeg(angebot({ art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: false }))).toBe('direkt');
    expect(umwandlungsWeg(angebot({ art: 'matching', weg: 'ukasse', matchingMonat: 100, zuschussImMatching: false }))).toBe('ukasse');
  });
});

describe('Wer beraten hat', () => {
  it('Name und Firma, nur einer von beiden, oder eine Linie', () => {
    expect(beratenVon({ berater: 'Max Beispiel', firma: 'Muster Finanz GmbH' })).toBe('Max Beispiel (Muster Finanz GmbH)');
    expect(beratenVon({ berater: ' Max Beispiel ', firma: '' })).toBe('Max Beispiel');
    expect(beratenVon({ berater: '', firma: 'Muster Finanz GmbH' })).toBe('der Firma Muster Finanz GmbH');
    expect(beratenVon(null)).toMatch(/^_+$/);
  });
});

describe('Das Angebot in der Ich-Form', () => {
  it('die Staffel des Musters: Mindestbetrag, Zuschuss, höhere Stufe', () => {
    expect(zeilen(angebotPunkte(angebot(STAFFEL), null))).toEqual([
      'Ich werde mindestens einen Betrag in Höhe von 50,00 € monatlich von meinem Entgelt in eine Direktversicherung bei Muster Leben AG wandeln.',
      FREI_VON_ABGABEN,
      'Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von 50,00 € monatlich.',
      ERSETZT,
      'Sofern ich mindestens 70,00 € monatlich von meinem Entgelt wandle, erhöht sich der Zuschuss des Arbeitgebers auf 70,00 € monatlich.',
    ]);
  });

  it('wer die erste Stufe erreicht, liest dieselben Punkte wie im leeren Formular', () => {
    expect(angebotPunkte(angebot(STAFFEL), 50)).toEqual(angebotPunkte(angebot(STAFFEL), null));
    expect(angebotPunkte(angebot(STAFFEL), 120)).toEqual(angebotPunkte(angebot(STAFFEL), null));
  });

  it('unter der ersten Stufe wird aus der Zusage eine Bedingung — mit dem gesetzlichen Zuschuss bis dahin', () => {
    expect(zeilen(angebotPunkte(angebot(STAFFEL), 30))).toEqual([
      'Ich werde monatlich einen Betrag von meinem Entgelt in eine Direktversicherung bei Muster Leben AG wandeln.',
      FREI_VON_ABGABEN,
      'Sofern ich mindestens 50,00 € monatlich von meinem Entgelt wandle, erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von 50,00 € monatlich.',
      ERSETZT,
      '  Unterhalb dieses Betrags erhalte ich den gesetzlichen Zuschuss des Arbeitgebers.',
      'Sofern ich mindestens 70,00 € monatlich von meinem Entgelt wandle, erhöht sich der Zuschuss des Arbeitgebers auf 70,00 € monatlich.',
    ]);
  });

  it('Zuschussmodell: Anteil der Umwandlung, mit und ohne Deckel', () => {
    expect(zeilen(angebotPunkte(angebot({ art: 'zuschuss', quote: 0.5, deckelMonat: 100 }), null))).toEqual([
      'Ich werde monatlich einen Betrag von meinem Entgelt in eine Direktversicherung bei Muster Leben AG wandeln.',
      FREI_VON_ABGABEN,
      'Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von 50 % meines Umwandlungsbetrags, höchstens 100,00 € monatlich.',
      ERSETZT,
    ]);
    expect(zeilen(angebotPunkte(angebot({ art: 'zuschuss', quote: 0.25, deckelMonat: 0 }), 80))[2])
      .toBe('Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von 25 % meines Umwandlungsbetrags.');
  });

  it('Festbetrag: mit Mindestumwandlung eine Zusage, ohne sie irgendein Betrag', () => {
    const mit = zeilen(angebotPunkte(angebot({ art: 'festbetrag', festbetragMonat: 40, mindestUmwandlungMonat: 60 }), null));
    expect(mit[0]).toContain('Ich werde mindestens einen Betrag in Höhe von 60,00 € monatlich');
    expect(mit[2]).toBe('Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von 40,00 € monatlich.');
    const ohne = zeilen(angebotPunkte(angebot({ art: 'festbetrag', festbetragMonat: 40, mindestUmwandlungMonat: 0 }), null));
    expect(ohne[0]).toContain('Ich werde monatlich einen Betrag von meinem Entgelt');
    expect(ohne[2]).toBe(mit[2]);
  });

  it('individuelles Modell mit Anteil und Staffel: der feste Zuschuss kommt dazu', () => {
    const z = zeilen(angebotPunkte(angebot({
      art: 'frei', quote: 0.2, deckelMonat: 40, stufen: [{ abMonat: 50, betragMonat: 25 }, { abMonat: 70, betragMonat: 30 }],
    }), null));
    expect(z).toEqual([
      'Ich werde monatlich einen Betrag von meinem Entgelt in eine Direktversicherung bei Muster Leben AG wandeln.',
      FREI_VON_ABGABEN,
      'Deshalb erhalte ich in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von 20 % meines Umwandlungsbetrags, höchstens 40,00 € monatlich.',
      ERSETZT,
      'Sofern ich mindestens 50,00 € monatlich von meinem Entgelt wandle, erhalte ich zusätzlich einen festen Zuschuss des Arbeitgebers in Höhe von 25,00 € monatlich.',
      'Sofern ich mindestens 70,00 € monatlich von meinem Entgelt wandle, erhöht sich der feste Zuschuss des Arbeitgebers auf 30,00 € monatlich.',
    ]);
  });

  it('individuelles Modell ohne Regel: der gesetzliche Zuschuss', () => {
    expect(zeilen(angebotPunkte(angebot({ art: 'frei', quote: 0, deckelMonat: 0, stufen: [] }), null))[2])
      .toBe('Deshalb erhalte ich in diesen Vertrag den gesetzlichen Zuschuss des Arbeitgebers: 15 % meines Umwandlungsbetrags, soweit der Arbeitgeber dadurch Sozialabgaben spart.');
  });

  it('Matching: der Beitrag geht in die Unterstützungskasse, der gesetzliche Zuschuss in die Direktversicherung', () => {
    const dazu = zeilen(angebotPunkte(angebot({ art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: false }), null));
    expect(dazu.slice(2)).toEqual([
      'Deshalb erhalte ich in die Unterstützungskasse Muster-Kasse e. V. einen Beitrag des Arbeitgebers in Höhe von 100,00 € monatlich.',
      '  Den gesetzlichen Zuschuss erhalte ich zusätzlich in meine Direktversicherung.',
    ]);
    const darin = zeilen(angebotPunkte(angebot({ art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: true }), null));
    expect(darin.slice(2)).toEqual([
      'Deshalb erhalte ich einen Beitrag des Arbeitgebers in Höhe von insgesamt 100,00 € monatlich.',
      '  Davon fließt der gesetzliche Zuschuss in meine Direktversicherung; den übrigen Betrag zahlt der Arbeitgeber in die Unterstützungskasse Muster-Kasse e. V. ein.',
    ]);
    const kasse = zeilen(angebotPunkte(angebot({ art: 'matching', weg: 'ukasse', matchingMonat: 100, zuschussImMatching: false }), null));
    expect(kasse).toEqual([
      'Ich werde monatlich einen Betrag von meinem Entgelt in die Unterstützungskasse Muster-Kasse e. V. wandeln.',
      FREI_VON_ABGABEN,
      'Deshalb erhalte ich dorthin einen Beitrag des Arbeitgebers in Höhe von 100,00 € monatlich.',
    ]);
  });
});

describe('Die eigene Erklärung', () => {
  it('leer wie das Formular auf Papier', () => {
    expect(zeilen([erklaerungPunkt(angebot(STAFFEL), null)])).toEqual([
      `Ich werde einen Betrag in Höhe von ${nbsp(BETRAG_LEER)} monatlich von meinem Entgelt in die Direktversicherung bei Muster Leben AG wandeln.`,
      `  Somit fließen ${nbsp(BETRAG_LEER)} monatlich gesamt in meine Direktversicherung.`,
      '    Eine weitere Bezuschussung durch den Arbeitgeber findet hierfür nicht statt.',
    ]);
  });

  it('mit dem Ergebnis der Beratung: 100 € Umwandlung in der Staffel ergeben 170 € im Vertrag', () => {
    const a = angebot(STAFFEL);
    const r = beitragsRechnung(a, beratung(100));
    expect(r.arbeitgeberMonat).toBeCloseTo(70, 2);
    expect(zeilen([erklaerungPunkt(a, r, '01.02.2027')])).toEqual([
      'Ich werde ab dem 01.02.2027 einen Betrag in Höhe von 100,00 € monatlich von meinem Entgelt in die Direktversicherung bei Muster Leben AG wandeln.',
      '  Somit fließen 170,00 € monatlich gesamt in meine Direktversicherung (100,00 € von meinem Entgelt und 70,00 € vom Arbeitgeber).',
      '    Eine weitere Bezuschussung durch den Arbeitgeber findet hierfür nicht statt.',
    ]);
  });

  it('unter der ersten Stufe zahlt der Arbeitgeber den gesetzlichen Zuschuss — er steht im Betrag', () => {
    const a = angebot(STAFFEL);
    const r = beitragsRechnung(a, beratung(30));
    expect(r.arbeitgeberMonat).toBeCloseTo(4.5, 2);
    expect(zeilen([erklaerungPunkt(a, r)])[1])
      .toBe('  Somit fließen 34,50 € monatlich gesamt in meine Direktversicherung (30,00 € von meinem Entgelt und 4,50 € vom Arbeitgeber).');
  });

  it('Matching mit Direktversicherung: zwei Verträge, der Beitrag in die Kasse steht dabei', () => {
    const a = angebot({ art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: false });
    const r = beitragsRechnung(a, beratung(100));
    const z = zeilen([erklaerungPunkt(a, r)]);
    expect(z[1]).toBe('  Somit fließen 115,00 € monatlich gesamt in meine Direktversicherung (100,00 € von meinem Entgelt und 15,00 € vom '
      + 'Arbeitgeber). Dazu zahlt der Arbeitgeber 100,00 € monatlich in die Unterstützungskasse.');
    const leer = zeilen([erklaerungPunkt(a, null)]);
    expect(leer[1]).toContain('der Beitrag des Arbeitgebers in die Unterstützungskasse kommt hinzu.');
  });

  it('Matching in die Unterstützungskasse: Umwandlung und Beitrag in einem Vertrag', () => {
    const a = angebot({ art: 'matching', weg: 'ukasse', matchingMonat: 100, zuschussImMatching: false });
    const r = beitragsRechnung(a, beratung(100));
    expect(zeilen([erklaerungPunkt(a, r)]).slice(0, 2)).toEqual([
      'Ich werde einen Betrag in Höhe von 100,00 € monatlich von meinem Entgelt in die Unterstützungskasse Muster-Kasse e. V. wandeln.',
      '  Somit fließen 200,00 € monatlich gesamt in die Unterstützungskasse (100,00 € von meinem Entgelt und 100,00 € vom Arbeitgeber).',
    ]);
  });

  it('ohne Beitrag des Arbeitgebers steht auch keiner da', () => {
    const z = zeilen([erklaerungPunkt(angebot(STAFFEL), { umwandlungMonat: 40, arbeitgeberMonat: 0, vertraege: [{ weg: 'direkt', beitragMonat: 40, arbeitgeberMonat: 0 }] })]);
    expect(z.slice(1)).toEqual([
      '  Somit fließen 40,00 € monatlich gesamt in meine Direktversicherung.',
      '    Eine Bezuschussung durch den Arbeitgeber findet hierfür nicht statt.',
    ]);
  });
});

describe('Verzicht, Ort und Datum', () => {
  it('nennt in Klammern, worauf verzichtet wird', () => {
    expect(verzichtText(angebot(STAFFEL))).toBe('Hiermit verzichte ich auf die Einrichtung dieser Sozialleistung. Mir ist bekannt, dass ich die Möglichkeit '
      + 'habe, diese Sozialleistung (Arbeitgeberzuschuss Direktversicherung) zu einem späteren Zeitpunkt zu beantragen.');
    expect(verzichtText(angebot(STAFFEL, { durchfuehrungsweg: 'pensionskasse' }))).toContain('(Arbeitgeberzuschuss Pensionskasse)');
    expect(verzichtText(angebot({ art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: true }))).toContain('(Arbeitgeberbeitrag Unterstützungskasse)');
  });

  it('Ort und Datum — oder Linien, mit dem laufenden Jahr', () => {
    expect(ortUndDatum(' Musterstadt ', '08.12.2026')).toBe('Musterstadt, den 08.12.2026');
    expect(ortUndDatum('', '', new Date('2027-03-01T12:00:00'))).toBe('________________, den ___.___.2027');
    expect(ortUndDatum('Musterstadt', '', new Date('2027-03-01T12:00:00'))).toBe('Musterstadt, den ___.___.2027');
  });
});

describe('Die Vorteile für die Kacheln', () => {
  const kacheln = (v: ProtokollVorteil[]) => v.map((x) => nbsp(`${x.titel} | ${x.wert} | ${x.klein}`));

  it('die Staffel des Musters: je Stufe eine Kachel', () => {
    expect(kacheln(angebotVorteile(angebot(STAFFEL)))).toEqual([
      'Zuschuss des Arbeitgebers | 50,00 € | im Monat, ab 50,00 € Umwandlung',
      'Zuschuss des Arbeitgebers | 70,00 € | im Monat, ab 70,00 € Umwandlung',
    ]);
  });

  it('mehr Stufen, als Kacheln Platz haben, werden zu einer', () => {
    const viele: FirmenModellDaten = { art: 'frei', quote: 0, deckelMonat: 0, stufen: [{ abMonat: 50, betragMonat: 25 }, { abMonat: 70, betragMonat: 30 }, { abMonat: 100, betragMonat: 45 }] };
    expect(kacheln(angebotVorteile(angebot(viele)))).toEqual(['Zuschuss des Arbeitgebers | bis 45,00 € | im Monat, gestaffelt ab 50,00 € Umwandlung']);
  });

  it('Anteil und Staffel: zwei Kacheln, der feste Zuschuss heißt „zusätzlich“', () => {
    const beides: FirmenModellDaten = { art: 'frei', quote: 0.2, deckelMonat: 40, stufen: [{ abMonat: 50, betragMonat: 25 }, { abMonat: 70, betragMonat: 30 }] };
    expect(kacheln(angebotVorteile(angebot(beides)))).toEqual([
      'Zuschuss des Arbeitgebers | 20 % | meiner Umwandlung, höchstens 40,00 € im Monat',
      'Fester Zuschuss zusätzlich | bis 30,00 € | im Monat, gestaffelt ab 50,00 € Umwandlung',
    ]);
    const eineStufe: FirmenModellDaten = { art: 'frei', quote: 0.2, deckelMonat: 0, stufen: [{ abMonat: 0, betragMonat: 25 }] };
    expect(kacheln(angebotVorteile(angebot(eineStufe)))).toEqual([
      'Zuschuss des Arbeitgebers | 20 % | meiner Umwandlung',
      'Fester Zuschuss zusätzlich | 25,00 € | im Monat',
    ]);
  });

  it('Zuschuss, Festbetrag, gesetzlicher Zuschuss und Matching', () => {
    expect(kacheln(angebotVorteile(angebot({ art: 'zuschuss', quote: 0.5, deckelMonat: 100 }))))
      .toEqual(['Zuschuss des Arbeitgebers | 50 % | meiner Umwandlung, höchstens 100,00 € im Monat']);
    expect(kacheln(angebotVorteile(angebot({ art: 'festbetrag', festbetragMonat: 40, mindestUmwandlungMonat: 60 }))))
      .toEqual(['Zuschuss des Arbeitgebers | 40,00 € | im Monat, ab 60,00 € Umwandlung']);
    expect(kacheln(angebotVorteile(angebot({ art: 'frei', quote: 0, deckelMonat: 0, stufen: [] }))))
      .toEqual(['Gesetzlicher Zuschuss | 15 % | meiner Umwandlung, soweit der Arbeitgeber Sozialabgaben spart']);
    expect(kacheln(angebotVorteile(angebot({ art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: false }))))
      .toEqual(['Beitrag des Arbeitgebers | 100,00 € | im Monat in die Unterstützungskasse, dazu der gesetzliche Zuschuss']);
    expect(kacheln(angebotVorteile(angebot({ art: 'matching', weg: 'ukasse', matchingMonat: 100, zuschussImMatching: false }))))
      .toEqual(['Beitrag des Arbeitgebers | 100,00 € | im Monat in die Unterstützungskasse']);
  });

  it('die Kachel-Titel passen in Versalien auf eine Zeile', () => {
    const modelle: FirmenModellDaten[] = [
      STAFFEL, { art: 'zuschuss', quote: 0.5, deckelMonat: 100 }, { art: 'festbetrag', festbetragMonat: 40, mindestUmwandlungMonat: 60 },
      { art: 'frei', quote: 0.2, deckelMonat: 40, stufen: [{ abMonat: 50, betragMonat: 25 }] }, { art: 'frei', quote: 0, deckelMonat: 0, stufen: [] },
      { art: 'matching', weg: 'dv', matchingMonat: 100, zuschussImMatching: true },
    ];
    for (const m of modelle) for (const v of [...angebotVorteile(angebot(m)), VORTEIL_ABGABEN]) expect(v.titel.length).toBeLessThanOrEqual(26);
  });

  it('der Nettoaufwand in der Kachel — nur wo die Umwandlung netto spart', () => {
    const r = beitragsRechnung(angebot(STAFFEL), beratung(100));
    const zeile = nbsp(nettoZeile(r) ?? '');
    expect(zeile).toMatch(/^kostet mich netto rund \d+ €$/);
    expect(Number(zeile.match(/rund (\d+)/)?.[1])).toBe(Math.round(r.nettoAufwandMonat));
    expect(Math.round(r.nettoAufwandMonat)).toBeLessThan(100);
    expect(nettoZeile({ umwandlungMonat: 0, nettoAufwandMonat: 0 })).toBeNull();
    expect(nettoZeile({ umwandlungMonat: 100, nettoAufwandMonat: 100 })).toBeNull();
  });
});
