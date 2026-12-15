import { describe, expect, it } from 'vitest';
import { firmenAngebotSchema } from '@renten/schema';
import { saetzeAus, versorgungsordnungLesen, vorschlagLeer, vorschlagUebernehmen } from './versorgungsordnung-lesen';

const nbsp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
/** Fuellt den Text auf, wie eine Versorgungsordnung ihn hat: Abschnitte davor und danach, die nichts zum Zuschuss sagen. */
const ordnung = (kern: string) => [
  '§ 1 Geltungsbereich. Diese Versorgungsordnung gilt für alle Mitarbeiter der Muster GmbH, die in einem ungekündigten Arbeitsverhältnis stehen.',
  '§ 2 Entgeltumwandlung. Jeder Mitarbeiter kann nach § 1a Abs. 1 BetrAVG verlangen, dass von seinen künftigen Entgeltansprüchen bis zu 4 % der',
  'Beitragsbemessungsgrenze in der allgemeinen Rentenversicherung durch Entgeltumwandlung für seine betriebliche Altersversorgung verwendet werden.',
  kern,
  '§ 9 Unverfallbarkeit. Die Anwartschaften aus Entgeltumwandlung sind sofort unverfallbar. Der Garantiezins beträgt derzeit 1,00 %.',
].join('\n');

describe('Sätze aus dem Text einer PDF', () => {
  it('Zeilenumbrüche und Trennstriche verschwinden, Abkürzungen teilen keinen Satz', () => {
    const s = saetzeAus('Der Zuschuss nach § 1a Abs. 1a BetrAVG beträgt 15 % der Entgelt-\numwandlung.\nEr wird z. B. zum 1. Januar gezahlt. Danach gilt Nr. 3.');
    expect(s).toEqual([
      'Der Zuschuss nach § 1a Abs. 1a BetrAVG beträgt 15 % der Entgeltumwandlung.',
      'Er wird z. B. zum 1. Januar gezahlt.',
      'Danach gilt Nr. 3.',
    ]);
  });

  it('der Trennstrich der PDF (U+2010) und der weiche Trennstrich fügen das Wort wieder zusammen — außer vor „und“', () => {
    const s = saetzeAus('Die Direktversicherung besteht bei der Muster Lebens\u2010\nversicherung AG; die Entgeltum\u00ad\nwandlung ist steuer\u2010\nund sozialversicherungsfrei.');
    expect(s).toEqual(['Die Direktversicherung besteht bei der Muster Lebensversicherung AG; die Entgeltumwandlung ist steuer- und sozialversicherungsfrei.']);
  });
});

describe('Die Staffel mit festen Beträgen', () => {
  it('Schwelle und Zuschuss in einem Satz, die höhere Stufe im nächsten', () => {
    const v = versorgungsordnungLesen(ordnung(
      '§ 3 Arbeitgeberzuschuss. Mitarbeiter, die mindestens 50,00 € monatlich von ihrem Entgelt umwandeln, erhalten einen Arbeitgeberzuschuss '
      + 'in Höhe von 50,00 € monatlich. Bei einer Entgeltumwandlung von mindestens 70,00 € monatlich erhöht sich der Arbeitgeberzuschuss auf 70,00 € monatlich.',
    ));
    expect(v.modell).toEqual({ art: 'frei', quote: 0, deckelMonat: 0, stufen: [{ abMonat: 50, betragMonat: 50 }, { abMonat: 70, betragMonat: 70 }] });
    expect(v.funde.map((f) => nbsp(f.was))).toEqual(['Zuschuss 50,00 € ab 50,00 € Umwandlung', 'Zuschuss 70,00 € ab 70,00 € Umwandlung']);
    expect(v.funde[0]!.stelle).toContain('erhalten einen Arbeitgeberzuschuss');
  });

  it('die Schwelle im Satz davor: „wandelt mindestens € 50,00 um. Hierfür erhält er …“', () => {
    const v = versorgungsordnungLesen(ordnung(
      'Der Mitarbeiter wandelt mindestens einen Betrag in Höhe von € 50,00 monatlich von seinem Entgelt in eine Direktversicherung um. '
      + 'Hierfür erhält er in diesen Vertrag einen Zuschuss des Arbeitgebers in Höhe von € 50,00 monatlich. '
      + 'Sofern der Mitarbeiter mindestens € 70,00 monatlich von seinem Entgelt wandelt, erhöht sich der Zuschuss des Arbeitgebers auf € 70,00.',
    ));
    expect(v.modell).toEqual({ art: 'frei', quote: 0, deckelMonat: 0, stufen: [{ abMonat: 50, betragMonat: 50 }, { abMonat: 70, betragMonat: 70 }] });
  });

  it('als Aufzählung: „ab 50 € Umwandlung: 50 € Zuschuss; ab 70 € Umwandlung: 70 € Zuschuss“', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber gewährt: ab 50 € Umwandlung: 50 € Zuschuss; ab 70 € Umwandlung: 70 € Zuschuss; ab 100 Euro Umwandlung: 90 Euro Zuschuss.'));
    expect(v.modell).toEqual({
      art: 'frei', quote: 0, deckelMonat: 0,
      stufen: [{ abMonat: 50, betragMonat: 50 }, { abMonat: 70, betragMonat: 70 }, { abMonat: 100, betragMonat: 90 }],
    });
  });

  it('beim zweiten Mal fehlt das Wort: „… der Zuschuss 50 €, bei mindestens 70 € Umwandlung 70 €“', () => {
    const v = versorgungsordnungLesen(ordnung('Bei mindestens 50 € Umwandlung beträgt der Zuschuss 50 €, bei mindestens 70 € Umwandlung 70 €.'));
    expect(v.modell).toEqual({ art: 'frei', quote: 0, deckelMonat: 0, stufen: [{ abMonat: 50, betragMonat: 50 }, { abMonat: 70, betragMonat: 70 }] });
  });
});

describe('Festbetrag und Anteil', () => {
  it('ein fester Betrag mit Mindestumwandlung — die Schwelle steht hinter dem Zuschuss', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber zahlt einen festen Arbeitgeberbeitrag von 30 Euro monatlich, sofern der Mitarbeiter mindestens 40 Euro monatlich umwandelt.'));
    expect(v.modell).toEqual({ art: 'festbetrag', festbetragMonat: 30, mindestUmwandlungMonat: 40 });
    const w = versorgungsordnungLesen(ordnung('Der Arbeitgeberzuschuss beträgt 30,00 EUR monatlich bei einem Eigenbeitrag von mindestens 50,00 EUR.'));
    expect(w.modell).toEqual({ art: 'festbetrag', festbetragMonat: 30, mindestUmwandlungMonat: 50 });
  });

  it('ein fester Betrag ohne Bedingung', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber gewährt jedem teilnehmenden Mitarbeiter einen Zuschuss von EUR 25,- monatlich.'));
    expect(v.modell).toEqual({ art: 'festbetrag', festbetragMonat: 25, mindestUmwandlungMonat: 0 });
  });

  it('Prozent der Umwandlung, mit und ohne Deckel', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber bezuschusst die Entgeltumwandlung mit 50 %, maximal jedoch 100,00 EUR monatlich.'));
    expect(v.modell).toEqual({ art: 'zuschuss', quote: 0.5, deckelMonat: 100 });
    expect(nbsp(v.funde[0]!.was)).toBe('Zuschuss 50 % der Umwandlung, höchstens 100,00 € im Monat');
    const w = versorgungsordnungLesen(ordnung('Der Arbeitgeber gewährt einen Zuschuss in Höhe von 20 Prozent des umgewandelten Betrags.'));
    expect(w.modell).toEqual({ art: 'zuschuss', quote: 0.2, deckelMonat: 0 });
  });

  it('Prozent der Beitragsbemessungsgrenze sind kein Zuschuss', () => {
    const v = versorgungsordnungLesen(ordnung('Zuschüsse des Arbeitgebers und die Umwandlung sind zusammen bis zu 8 % der Beitragsbemessungsgrenze steuerfrei. Der Arbeitgeberzuschuss beträgt 25 %.'));
    expect(v.modell).toEqual({ art: 'zuschuss', quote: 0.25, deckelMonat: 0 });
  });

  it('Anteil und Staffel zusammen sind das individuelle Modell', () => {
    const v = versorgungsordnungLesen(ordnung(
      'Der Arbeitgeber gewährt einen Zuschuss in Höhe von 20 % der Entgeltumwandlung, höchstens 40,00 € monatlich. '
      + 'Zusätzlich erhalten Mitarbeiter ab einer Entgeltumwandlung von 50,00 € einen festen Zuschuss von 25,00 € monatlich.',
    ));
    expect(v.modell).toEqual({ art: 'frei', quote: 0.2, deckelMonat: 40, stufen: [{ abMonat: 50, betragMonat: 25 }] });
  });

  it('nur der gesetzliche Zuschuss: das individuelle Modell ohne Regel', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber leistet den gesetzlichen Zuschuss in Höhe von 15 % des umgewandelten Entgelts, soweit er Sozialversicherungsbeiträge einspart.'));
    expect(v.modell).toEqual({ art: 'frei', quote: 0, deckelMonat: 0, stufen: [] });
    expect(v.funde[0]!.was).toBe('Gesetzlicher Zuschuss von 15 %');
  });

  it('Beträge im Jahr werden auf den Monat gerechnet — mit Hinweis', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber gewährt einen Zuschuss von 600 € jährlich.'));
    expect(v.modell).toEqual({ art: 'festbetrag', festbetragMonat: 50, mindestUmwandlungMonat: 0 });
    expect(v.hinweise).toContain('Beträge im Jahr sind auf den Monat umgerechnet.');
  });
});

describe('Durchführungsweg und Versicherer', () => {
  it('der meistgenannte Weg und der Name des Versicherers', () => {
    const v = versorgungsordnungLesen(ordnung(
      'Die betriebliche Altersversorgung wird über eine Direktversicherung bei der Muster Lebensversicherung AG durchgeführt. '
      + 'Die Direktversicherung wird vom Arbeitgeber abgeschlossen. Der Arbeitgeberzuschuss beträgt 20 %.',
    ));
    expect(v.durchfuehrungsweg).toBe('direktversicherung');
    expect(v.versicherer).toBe('Muster Lebensversicherung AG');
    expect(v.funde.map((f) => f.was)).toEqual(expect.arrayContaining(['Durchführungsweg: Direktversicherung', 'Versicherer: Muster Lebensversicherung AG']));
  });

  it('andere Schreibweisen des Versicherers', () => {
    expect(versorgungsordnungLesen(ordnung('Versorgungsträger ist die Beispiel Pensionskasse AG. Durchführungsweg ist die Pensionskasse.')).versicherer).toBe('Beispiel Pensionskasse AG');
    expect(versorgungsordnungLesen(ordnung('Die Beiträge fließen in eine Direktversicherung bei der R+V Muster Lebensversicherungs-AG.')).versicherer).toBe('R+V Muster Lebensversicherungs-AG');
    expect(versorgungsordnungLesen(ordnung('Der Vertrag besteht bei der ALTE MUSTER Lebensversicherung a. G. in Musterstadt.')).versicherer).toBe('ALTE MUSTER Lebensversicherung a. G.');
  });

  it('„bei der betrieblichen Altersversorgung“ ist kein Versicherer; zwei gleich oft genannte Wege bleiben offen', () => {
    const v = versorgungsordnungLesen(ordnung('Bei der Betrieblichen Versicherung gilt: Die Durchführung erfolgt über eine Direktversicherung oder eine Pensionskasse.'));
    expect(v.versicherer).toBeNull();
    expect(v.durchfuehrungsweg).toBeNull();
  });

  it('eine Unterstützungskasse wird genannt, aber kein Matching vorgeschlagen', () => {
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeberbeitrag von 100,00 € monatlich fließt in die Unterstützungskasse.'));
    expect(v.hinweise.join(' ')).toContain('Unterstützungskasse');
    expect(v.modell?.art).not.toBe('matching');
  });
});

describe('Was sich nicht lesen lässt', () => {
  it('eine PDF ohne Text: vermutlich ein Scan', () => {
    const v = versorgungsordnungLesen('  \n \n ');
    expect(v.ohneText).toBe(true);
    expect(vorschlagLeer(v)).toBe(true);
  });

  it('ein Text ohne Aussage zum Arbeitgeber: kein Vorschlag — Beträge anderswo zählen nicht', () => {
    const v = versorgungsordnungLesen(ordnung('§ 3 Höhe. Der Mitarbeiter kann mindestens 20,00 € und höchstens 300,00 € monatlich umwandeln. Die Verwaltungskosten betragen 2,5 %.'));
    expect(v.modell).toBeNull();
    expect(vorschlagLeer(v)).toBe(true);
    expect(v.ohneText).toBe(false);
  });

  it('mehr Stufen, als das Modell fasst: die ersten zehn, mit Hinweis', () => {
    const stufen = Array.from({ length: 12 }, (_, i) => `ab ${50 + i * 10} € Umwandlung: ${20 + i * 5} € Zuschuss`).join('; ');
    const v = versorgungsordnungLesen(ordnung(`Der Arbeitgeber gewährt: ${stufen}.`));
    expect(v.modell?.art === 'frei' && v.modell.stufen.length).toBe(10);
    expect(v.hinweise.join(' ')).toContain('mehr Stufen');
  });
});

describe('Den Vorschlag übernehmen', () => {
  it('setzt nur, was erkannt wurde — alles andere bleibt', () => {
    const a = firmenAngebotSchema.parse({ versicherer: 'Bisher AG', tarif: 'Tarif A', anschrift: 'Musterweg 1', modell: { art: 'zuschuss', quote: 0.5, deckelMonat: 100 } });
    const v = versorgungsordnungLesen(ordnung('Der Arbeitgeber gewährt einen Zuschuss von 40,00 € monatlich ab einer Entgeltumwandlung von 60,00 €.'));
    const neu = vorschlagUebernehmen(a, v);
    expect(neu.modell).toEqual({ art: 'festbetrag', festbetragMonat: 40, mindestUmwandlungMonat: 60 });
    expect(neu.versicherer).toBe('Bisher AG');
    expect(neu.tarif).toBe('Tarif A');
    expect(neu.anschrift).toBe('Musterweg 1');
    expect(firmenAngebotSchema.safeParse(neu).success).toBe(true);
  });
});
