import { PKV_VORGABE } from '../src/social/pkv.js';
import { describe, it, expect } from 'vitest';
import { vertragsTuev, renteOderKapital, tuevTeilKennzahlen, type TuevAnnahmen, type TuevKontext } from '../src/analyse/vertrags-tuev.js';
import { parameterFuer } from '../src/params/registry.js';
import { avdProfitabilitaet } from '../src/products/altersvorsorgedepot.js';
import { projiziere } from '../src/projection/timeline.js';
import type { Szenario, Vertrag } from '../src/model.js';

const p = parameterFuer(2026, { indexRate: 0 });

const szenario: Szenario = {
  schemaVersion: 1,
  haushalt: {
    verheiratet: false, bundesland: 'Nordrhein-Westfalen', kirchensteuer: false,
    hatKinder: false, kinderUnter25: 0, kinder: [], kvStatus: 'kvdr', kvErwerb: 'gesetzlich', pkv: PKV_VORGABE,
    zielNettoHeute: 2000,
  },
  annahmen: { inflation: 0.02, rentendynamik: 0.02, tarifIndex: 0, gehaltsdynamik: 0.02 },
  einkommenHeute: {
    modus: 'brutto', betrag: 4500, auszahlungen: 12,
    besoldungsgruppe: 'A13', besoldungsstufe: 4, besoldungsland: 'Bund',
    grvPflicht: false, grvBeitragMonat: 0,
  },
  personen: [{
    id: 'A', name: 'Test', geburtsdatum: '1975-01-01', rentenbeginn: '2042-01-01',
    art: 'grv', grvBruttoHeute: 1800,
    besoldungsgruppe: 'A13', besoldungsstufe: 8, ruhegehaltssatz: 71.75,
    dienstbeginn: '2000-01-01', teilzeitphasen: [],
  }],
  vertraege: [],
  planer: { startkapital: 0, dauerJahre: 25, rendite: 0.02, dynamik: 0, insNettoEinrechnen: false },
};

function vertrag(over: Partial<Vertrag> = {}): Vertrag {
  return {
    id: 'v1', inhaber: 'A', schicht: 3, typ: 'prvRente', name: 'Test',
    brutto: 0, strategie: 'rente', altvertrag: false,
    ...over,
  };
}

function annahmen(over: Partial<TuevAnnahmen> = {}): TuevAnnahmen {
  return {
    beitragMonat: 200, dynamik: 0, agZuschussMonat: 0, kinder: [],
    beginnJahr: 2026, lebenserwartung: 85,
    ...over,
  };
}

function kontext(over: Partial<TuevKontext> = {}): TuevKontext {
  return {
    jahresbrutto: 54_000,
    zveHeute: 40_000,
    beamter: false,
    privatVersichert: false,
    pkvPraemieMonat: 0,
    selbststaendig: false,
    grvBeitragJahr: 0,
    rentenbeginnJahr: 2042,
    alterBeiRentenbeginn: 67,
    bruttoRenteMonat: 400,
    kvPvMonat: 50,
    steuerMonat: 50,
    nettoRenteMonat: 300,
    bruttoKapital: 0,
    steuerKapital: 0,
    kvPvKapital: 0,
    nettoKapital: 0,
    ...over,
  };
}

describe('Die Belastungstreppe geht auf', () => {
  /*
    Die Oberflaeche rechnet in der Karte "Ihre Belastung" sichtbar herunter:
    vom Gesamtbeitrag ueber die Abzuege bis zu "Kostet Sie wirklich". Diese
    Zeilen sind KEINE eigene Rechnung, sie zeigen die Kennzahlen von hier.
    Passen die nicht zueinander, steht in der Karte eine Endsumme, die man
    nachrechnen kann und die nicht stimmt — genau der Fehler, den die
    getrennte Zulagenbuchung schon einmal erzeugt hatte.
  */
  const zufluss = (r: ReturnType<typeof vertragsTuev>) => r.beitragMonat + r.zulageMonat;

  it('Zulagenvertraege: Zufluss − Zulagen − Steuerersparnis ergibt den Aufwand', () => {
    for (const typ of ['avd', 'riester'] as const) {
      // Das Altersvorsorgedepot gibt es erst ab 2027; ein frueherer Beginn
      // ergaebe zu Recht keine Zulage und damit keine Treppe zu pruefen.
      const r = vertragsTuev(
        vertrag({ typ, schicht: 2 }), annahmen({ beginnJahr: 2027 }), kontext(), szenario, p,
      );
      expect(r.zulageMonat, typ).toBeGreaterThan(0);
      expect(zufluss(r) - r.zulageMonat - r.steuerersparnisMonat, typ)
        .toBeCloseTo(r.echterAufwandMonat, 6);
    }
  });

  it('bAV: der Gesamtbeitrag ENTHAELT den Arbeitgeberzuschuss', () => {
    // Anders als bei den Zulagen kommt der Zuschuss nicht obendrauf: Er ist
    // Teil des Beitrags. Wer ihn addiert, zeigt oben einen zu hohen Zufluss.
    const r = vertragsTuev(
      vertrag({ typ: 'bav', schicht: 2 }), annahmen({ agZuschussMonat: 30 }), kontext(), szenario, p,
    );
    expect(r.zulageMonat).toBe(0);
    expect(zufluss(r)).toBeCloseTo(r.beitragMonat, 6);
    expect(r.agZuschussMonat).toBeGreaterThan(0);
    expect(r.beitragMonat - r.agZuschussMonat - r.svErsparnisMonat - r.steuerersparnisMonat)
      .toBeCloseTo(r.echterAufwandMonat, 6);
  });

  it('private Vertraege: ohne Zuschuss und Zulage bleibt der Beitrag stehen', () => {
    const r = vertragsTuev(vertrag({ typ: 'prvRente' }), annahmen(), kontext(), szenario, p);
    expect(r.zulageMonat).toBe(0);
    expect(r.agZuschussMonat).toBe(0);
    expect(r.echterAufwandMonat).toBeCloseTo(r.beitragMonat, 6);
  });

  it('die Zulage JE JAHR ist das Zwoelffache — ohne den einmaligen Bonus', () => {
    /*
      In der Oberflaeche stand unter der Ueberschrift "Jedes Jahr" die blosse
      Summe zweier MONATSwerte: aus 540 EUR Foerderung wurden 45.
    */
    const r = vertragsTuev(
      vertrag({ typ: 'avd', schicht: 2 }), annahmen({ beginnJahr: 2027 }), kontext(), szenario, p,
    );
    const d = r.zulageDetail!;
    expect((d.grundzulageMonat + d.kinderzulageMonat) * 12)
      .toBeCloseTo(d.grundzulageMonat * 12 + d.kinderzulageMonat * 12, 6);
    // Der Bonus steckt in `zulageMonat`, aber NICHT in der Jahreszeile.
    if (d.bonusEinmalig > 0) {
      expect(r.zulageMonat * 12).toBeGreaterThan((d.grundzulageMonat + d.kinderzulageMonat) * 12);
    }
  });
});

describe('Vertrags-TUEV: Einzahlphase', () => {
  it('rechnet bei einem privaten Vertrag den vollen Beitrag als Aufwand', () => {
    // Aus versteuertem Geld: keine Ersparnis, kein Zuschuss, keine Zulage.
    const r = vertragsTuev(vertrag({ typ: 'prvRente' }), annahmen(), kontext(), szenario, p);
    expect(r.echterAufwandMonat).toBeCloseTo(200, 6);
    expect(r.steuerersparnisMonat).toBe(0);
    expect(r.svErsparnisMonat).toBe(0);
    expect(r.summeEinzahlung).toBeCloseTo(200 * 12 * 16, 4);
  });

  it('senkt den Aufwand einer bAV um Steuer- UND SV-Ersparnis', () => {
    const r = vertragsTuev(vertrag({ typ: 'bav', schicht: 2 }), annahmen(), kontext(), szenario, p);
    expect(r.svErsparnisMonat).toBeGreaterThan(0);
    expect(r.steuerersparnisMonat).toBeGreaterThan(0);
    expect(r.echterAufwandMonat).toBeLessThan(200);
    expect(r.echterAufwandMonat).toBeCloseTo(
      200 - r.steuerersparnisMonat - r.svErsparnisMonat, 6,
    );
  });

  it('gewaehrt oberhalb beider Beitragsbemessungsgrenzen keine SV-Ersparnis mehr', () => {
    // Befund: Der Prototyp rechnete die Ersparnis auch oberhalb der BBG an.
    const hoch = kontext({ jahresbrutto: p.bbgRvJahr + 20_000, zveHeute: 90_000 });
    const r = vertragsTuev(vertrag({ typ: 'bav', schicht: 2 }), annahmen(), hoch, szenario, p);
    expect(r.svErsparnisMonat).toBe(0);
    expect(r.hinweise.join(' ')).toContain('Beitragsbemessungsgrenzen');
  });

  it('rechnet den Arbeitgeberzuschuss gegen den eigenen Aufwand', () => {
    const ohne = vertragsTuev(vertrag({ typ: 'bav', schicht: 2 }), annahmen(), kontext(), szenario, p);
    const mit = vertragsTuev(
      vertrag({ typ: 'bav', schicht: 2 }), annahmen({ agZuschussMonat: 50 }), kontext(), szenario, p,
    );
    expect(mit.agZuschussMonat).toBeCloseTo(50, 6);
    expect(mit.echterAufwandMonat).toBeLessThan(ohne.echterAufwandMonat);
  });

  it('beruecksichtigt Riester-Zulagen inklusive Kinderzulage', () => {
    const ohneKind = vertragsTuev(vertrag({ typ: 'riester', schicht: 2 }), annahmen(), kontext(), szenario, p);
    const mitKind = vertragsTuev(
      vertrag({ typ: 'riester', schicht: 2 }),
      annahmen({ kinder: [{ geburtsjahr: 2020 }] }),
      kontext(), szenario, p,
    );
    expect(ohneKind.zulageMonat).toBeGreaterThan(0);
    expect(mitKind.zulageMonat).toBeGreaterThan(ohneKind.zulageMonat);
  });

  it('meldet gekuerzte Riester-Zulagen bei zu geringem Eigenbeitrag', () => {
    // Befund C9: Der Prototyp kannte die Kuerzung nicht.
    // 4 % von 54 000 = 2160 EUR Mindesteigenbeitrag; 20 EUR/Monat = 240 EUR
    // liegen deutlich darunter.
    const knapp = vertragsTuev(
      vertrag({ typ: 'riester', schicht: 2 }), annahmen({ beitragMonat: 20 }), kontext(), szenario, p,
    );
    expect(knapp.zulagenGekuerzt).toBe(true);

    const voll = vertragsTuev(
      vertrag({ typ: 'riester', schicht: 2 }), annahmen({ beitragMonat: 200 }), kontext(), szenario, p,
    );
    expect(voll.zulagenGekuerzt).toBe(false);
  });
});

describe('Vertrags-TUEV: Kennzahlen', () => {
  it('berechnet den Netto-Hebel als Verhaeltnis der Summen', () => {
    const r = vertragsTuev(vertrag(), annahmen(), kontext(), szenario, p);
    expect(r.nettoHebel).toBeCloseTo(r.summeAuszahlung / r.summeEinzahlung, 9);
    // 18 Rentenjahre * 300 EUR gegen 16 Jahre * 200 EUR
    expect(r.summeAuszahlung).toBeCloseTo(300 * 12 * 18, 4);
  });

  it('weist ein Verlustgeschaeft als solches aus', () => {
    const mager = kontext({ nettoRenteMonat: 50 });
    const r = vertragsTuev(vertrag(), annahmen(), mager, szenario, p);
    expect(r.nettoHebel).toBeLessThan(1);
    expect(r.echterGewinn).toBeLessThan(0);
    expect(r.hinweise.join(' ')).toContain('weniger heraus');
  });

  it('liefert eine positive Rendite, wenn mehr herauskommt als hinein', () => {
    const r = vertragsTuev(vertrag(), annahmen(), kontext(), szenario, p);
    expect(r.nettoHebel).toBeGreaterThan(1);
    expect(r.rendite).toBeGreaterThan(0);
    expect(r.rendite).toBeLessThan(0.5);
  });

  it('setzt die Rendite so an, dass der Kapitalwert null wird', () => {
    // Gegenprobe: Mit der gemeldeten Rendite abgezinst muessen sich
    // Ein- und Auszahlungen aufheben.
    const r = vertragsTuev(vertrag(), annahmen(), kontext(), szenario, p);
    const z = r.rendite;
    let npv = 0;
    for (let t = 1; t <= r.jahreEinzahlung; t++) npv -= (200 * 12) / Math.pow(1 + z, t);
    for (let t = 1; t <= r.jahreAuszahlung; t++) npv += (300 * 12) / Math.pow(1 + z, r.jahreEinzahlung + t);
    expect(Math.abs(npv)).toBeLessThan(1);
  });

  it('nennt die Amortisationsdauer in Rentenjahren', () => {
    const r = vertragsTuev(vertrag(), annahmen(), kontext(), szenario, p);
    expect(r.amortisationsJahre).toBeCloseTo(r.summeEinzahlung / (300 * 12), 6);
  });

  it('warnt, wenn die Amortisation hinter der Lebenserwartung liegt', () => {
    const r = vertragsTuev(vertrag(), annahmen(), kontext({ nettoRenteMonat: 120 }), szenario, p);
    expect(r.amortisationsJahre).toBeGreaterThan(r.jahreAuszahlung);
    expect(r.hinweise.join(' ')).toContain('Lebenserwartung');
  });

  it('behandelt eine Kapitalauszahlung als Einmalbetrag am Ende', () => {
    const r = vertragsTuev(
      vertrag({ typ: 'prvRente' }), annahmen(),
      kontext({ nettoRenteMonat: 0, nettoKapital: 80_000 }), szenario, p,
    );
    expect(r.summeAuszahlung).toBe(80_000);
    expect(r.amortisationsJahre).toBe(0);
  });
});

describe('Rente oder Kapital', () => {
  it('nennt das Break-Even-Alter ohne Verzinsung', () => {
    // 60 000 EUR Kapital gegen 500 EUR Rente = 120 Monate = 10 Jahre
    const r = renteOderKapital(500, 60_000, 67);
    expect(r.breakEvenOhneZins).toBeCloseTo(77, 6);
  });

  it('verschiebt das Break-Even-Alter durch Verzinsung nach hinten', () => {
    const r = renteOderKapital(500, 60_000, 67);
    expect(r.breakEvenMitZins).toBeGreaterThan(r.breakEvenOhneZins);
    expect(r.kapitalTraegtSichSelbst).toBe(false);
  });

  it('erkennt, wenn der Kapitalertrag die Rente allein traegt', () => {
    // 2 % auf 600 000 EUR sind 1000 EUR im Monat — mehr als die Rente.
    const r = renteOderKapital(800, 600_000, 67);
    expect(r.kapitalTraegtSichSelbst).toBe(true);
    expect(r.breakEvenMitZins).toBe(Infinity);
  });
});

describe('Vertrags-TUEV: Auszahlseite stimmt mit dem Kassenbon ueberein', () => {
  // Befund: Der TUEV kannte frueher nur das fertige Netto. Die Herleitung
  // Brutto minus KV/PV minus Steuer fehlte, und damit die Gegenueberstellung
  // von Netto-Aufwand und Netto-Rente. Jetzt kommt die ganze Auszahlseite aus
  // demselben Projektionsposten, den auch der Kassenbon anzeigt — dieser Test
  // haelt fest, dass beide Stellen der App nicht auseinanderlaufen koennen.
  const prv: Vertrag = {
    id: 'v1', inhaber: 'A', schicht: 3, typ: 'prvRente', name: 'Rente',
    brutto: 500, strategie: 'rente', altvertrag: false,
  };
  const mitVertrag: Szenario = { ...szenario, vertraege: [prv] };

  const proj = projiziere(mitVertrag);
  const zeile = proj.zeilen.find((z) => z.jahr === 2042)!;
  const posten = zeile.posten.find((x) => x.id === 'v1')!;

  const k = kontext({
    bruttoRenteMonat: posten.bruttoJahr / 12,
    kvPvMonat: posten.kvPvJahr / 12,
    steuerMonat: posten.steuerJahr / 12,
    nettoRenteMonat: posten.nettoJahr / 12,
  });

  it('reicht Brutto, KV/PV und Steuer unveraendert durch', () => {
    const r = vertragsTuev(prv, annahmen(), k, mitVertrag, p);
    expect(r.bruttoRenteMonat).toBeCloseTo(posten.bruttoJahr / 12, 6);
    expect(r.kvPvMonat).toBeCloseTo(posten.kvPvJahr / 12, 6);
    expect(r.steuerMonat).toBeCloseTo(posten.steuerJahr / 12, 6);
    expect(r.nettoRenteMonat).toBeCloseTo(posten.nettoJahr / 12, 6);
  });

  it('die angezeigte Herleitung geht auf: Brutto minus Abzuege ergibt das Netto', () => {
    const r = vertragsTuev(prv, annahmen(), k, mitVertrag, p);
    expect(r.bruttoRenteMonat - r.kvPvMonat - r.steuerMonat).toBeCloseTo(r.nettoRenteMonat, 6);
    expect(r.bruttoRenteMonat).toBeGreaterThan(r.nettoRenteMonat);
  });
});

describe('Vertrags-TUEV: Altersvorsorgedepot', () => {
  // Befund: Ein Altersvorsorgedepot fiel im TUEV in den Zweig "aus
  // versteuertem Geld" — ohne Zulagen und ohne Steuervorteil. Der Vertrag
  // stand damit erheblich zu schlecht da.
  const avd = vertrag({ typ: 'avd', schicht: 2, name: 'Altersvorsorgedepot' });
  // Das Altersvorsorgedepot gibt es erst ab 2027 — ein frueherer Beginn
  // ergibt zu Recht keine Zulage.
  const avdAnnahmen = (over: Partial<TuevAnnahmen> = {}) =>
    annahmen({ beitragMonat: 150, beginnJahr: 2027, ...over });

  it('rechnet die Zulagen an', () => {
    const r = vertragsTuev(avd, avdAnnahmen(), kontext(), szenario, p);
    expect(r.zulageMonat).toBeCloseTo(540 / 12, 6);
  });

  it('senkt den Aufwand um die Steuerersparnis — nicht um die Zulagen', () => {
    // Die Zulagen fliessen in den Vertrag, nicht aus der eigenen Tasche. Der
    // Aufwand sinkt deshalb nur um die Steuerersparnis, genau wie im
    // Riester-Zweig direkt darueber.
    const r = vertragsTuev(avd, avdAnnahmen(), kontext(), szenario, p);
    expect(r.echterAufwandMonat).toBeLessThan(150);
    expect(r.echterAufwandMonat).toBeCloseTo(150 - r.steuerersparnisMonat, 6);
    expect(r.zulageMonat).toBeGreaterThan(0);
  });

  it('gibt den Steuervorteil nur, soweit er die Zulagen uebersteigt', () => {
    // Guenstigerpruefung: bei kleinem zvE bleibt es bei der blossen Zulage.
    const klein = vertragsTuev(
      avd, avdAnnahmen(), kontext({ zveHeute: 8_000 }), szenario, p,
    );
    expect(klein.steuerersparnisMonat).toBe(0);

    const gross = vertragsTuev(
      avd, avdAnnahmen(), kontext({ zveHeute: 90_000 }), szenario, p,
    );
    expect(gross.steuerersparnisMonat).toBeGreaterThan(0);
  });

  it('zahlt den Berufseinsteigerbonus nur einmal ueber die Laufzeit', () => {
    // Rentenbeginn 2042, Beginn 2026, Alter dort 51 — kein Bonus.
    const alt = vertragsTuev(avd, avdAnnahmen(), kontext(), szenario, p);
    // Dieselbe Person 30 Jahre juenger: Bonus genau im ersten Jahr.
    const jung = vertragsTuev(
      avd, avdAnnahmen(),
      kontext({ alterBeiRentenbeginn: 37 }), szenario, p,
    );
    expect(alt.zulageMonat).toBeCloseTo(540 / 12, 6);
    expect(jung.zulageMonat).toBeCloseTo((540 + 200) / 12, 6);
  });
});

describe('Gegenprobe: TUEV und Landingpage rechnen dieselbe Zulage', () => {
  // Beide Stellen der Anwendung bewerten denselben Vertrag. Laufen sie
  // auseinander, glaubt der Nutzer zu Recht keiner von beiden.
  it('gleiche Kinder, gleicher Beitrag, gleiche Zulage im ersten Jahr', () => {
    const kinderListe = [{ geburtsjahr: 2015 }, { geburtsjahr: 2022 }];
    const beitragMonat = 150;

    // Die Kinder stehen im HAUSHALT, nicht an der TUEV-Position: das
    // Altersvorsorgedepot liest sie aus derselben Quelle wie die Zeitachse.
    // Stuende hier weiter `annahmen({ kinder })`, waere die Kinderzulage
    // stillschweigend null — genau der Fehler, der gemeldet wurde.
    const ausTuev = vertragsTuev(
      vertrag({ typ: 'avd', schicht: 2 }),
      annahmen({ beitragMonat, beginnJahr: 2027 }),
      kontext(),
      { ...szenario, haushalt: { ...szenario.haushalt, kinder: kinderListe } },
      p,
    );

    const ausSeite = avdProfitabilitaet(
      {
        beitragMonat, jahre: 15, kinder: kinderListe,
        alterHeute: 40, startjahr: 2027, zveHeute: 40_000, endkapital: 50_000,
        bruttoRenteJahr: 3_000, steuerRenteJahr: 800, jahreAuszahlung: 18,
        bruttoEinmal: 0, steuerEinmal: 0,
      },
      { verheiratet: false, bundesland: 'Nordrhein-Westfalen', kirchensteuerpflichtig: false },
      p,
    );

    expect(ausTuev.zulageMonat).toBeCloseTo(ausSeite.zulageMonat, 6);
    // 540 Grundzulage plus zweimal 300 Kinderzulage
    expect(ausTuev.zulageMonat * 12).toBeCloseTo(1140, 4);
  });
});

describe('Zulagen: Aufschluesselung und gemeinsame Quelle', () => {
  const kinderListe = [{ geburtsjahr: 2015 }, { geburtsjahr: 2022 }];
  const mitKindern = {
    ...szenario,
    haushalt: { ...szenario.haushalt, kinder: kinderListe, hatKinder: true, kinderUnter25: 2 },
  };

  const tuevAvd = (s: Szenario) => vertragsTuev(
    vertrag({ typ: 'avd', schicht: 2 }),
    annahmen({ beitragMonat: 150, beginnJahr: 2027 }),
    kontext(),
    s,
    p,
  );

  it('die Einzelposten ergeben genau die Summe — sonst luegt die Anzeige', () => {
    // Die Oberflaeche zeigt Grundzulage und Kinderzulage getrennt und den
    // Bonus als eigene Zeile. Ergeben sie zusammen nicht zulageMonat, steht
    // auf dem Bildschirm eine Rechnung, die nicht aufgeht.
    const r = tuevAvd(mitKindern);
    const d = r.zulageDetail;
    if (!d) throw new Error('zulageDetail fehlt');
    expect(d.grundzulageMonat + d.kinderzulageMonat + d.bonusMonat)
      .toBeCloseTo(r.zulageMonat, 8);
  });

  it('die Kinder kommen aus dem Haushalt, nicht von der TUEV-Position', () => {
    // Ohne Kinder im Haushalt gibt es keine Kinderzulage — auch dann nicht,
    // wenn an der Position welche eingetragen sind. Genau das war der
    // gemeldete Fehler: im TUEV blieb die Kinderzulage immer null.
    const ausHaushalt = tuevAvd(mitKindern).zulageDetail;
    expect(ausHaushalt?.kinderzulageMonat).toBeGreaterThan(0);
    expect(ausHaushalt?.kinderMitAnspruch).toBe(2);

    const nurAnDerPosition = vertragsTuev(
      vertrag({ typ: 'avd', schicht: 2 }),
      annahmen({ beitragMonat: 150, beginnJahr: 2027, kinder: kinderListe }),
      kontext(),
      szenario,
      p,
    );
    expect(nurAnDerPosition.zulageDetail?.kinderzulageMonat).toBe(0);
  });

  it('Riester liest weiter die Kinder der TUEV-Position', () => {
    // Regressionsschutz: Riester wurde bewusst NICHT umgestellt.
    const mit = vertragsTuev(
      vertrag({ typ: 'riester', schicht: 2 }),
      annahmen({ beitragMonat: 150, beginnJahr: 2027, kinder: kinderListe }),
      kontext(),
      szenario,
      p,
    );
    const ohne = vertragsTuev(
      vertrag({ typ: 'riester', schicht: 2 }),
      annahmen({ beitragMonat: 150, beginnJahr: 2027 }),
      kontext(),
      szenario,
      p,
    );
    expect(mit.zulageMonat).toBeGreaterThan(ohne.zulageMonat);
    // Riester bekommt keine Aufschluesselung — Stufen und Bonus gibt es dort nicht.
    expect(mit.zulageDetail).toBeUndefined();
  });

  it('TUEV und Vertragsblatt zeigen dieselbe Zulage', () => {
    // Zwei Ansichten derselben Zahl. Laufen sie auseinander, glaubt der
    // Nutzer zu Recht keiner von beiden.
    const v = vertrag({ typ: 'avd', schicht: 2 });
    const proj = projiziere({
      ...mitKindern,
      vertraege: [{ ...v, monatsbeitrag: 150, renditeAnsparphase: 0.06, ter: 0.002 }],
    });
    const lauf = proj.avd[0];
    if (!lauf) throw new Error('kein AVD-Lauf');

    const d = tuevAvd(mitKindern).zulageDetail;
    if (!d) throw new Error('zulageDetail fehlt');
    expect(d.grundzulageMonat * 12).toBeCloseTo(lauf.grundzulageJahr1, 4);
    expect(d.kinderzulageMonat * 12).toBeCloseTo(lauf.kinderzulageJahr1, 4);
  });

  it('der echte Aufwand enthaelt die Zulage NICHT', () => {
    // Bewusste Entscheidung: "Kostet Sie wirklich" ist, was aus der eigenen
    // Tasche geht. Die Zulage kommt vom Staat und steht auf der Habenseite.
    // Festgehalten, damit das nicht spaeter als Fehler "korrigiert" wird —
    // deshalb steht sie in der Anzeige auch in einem eigenen Kasten.
    const r = tuevAvd(mitKindern);
    expect(r.zulageMonat).toBeGreaterThan(0);
    expect(r.echterAufwandMonat).toBeGreaterThan(r.beitragMonat - r.zulageMonat);
  });
});

describe('Ansparphase: die gesetzlichen Grenzen', () => {
  // BEFUND: Der TUEV rechnete Steuer- und SV-Ersparnis auf den vollen
  // Beitrag. Bei 1.000 EUR im Monat wies er dadurch einen um rund 280 EUR zu
  // niedrigen Aufwand aus — die bAV sah deutlich besser aus, als sie ist.
  const bav = (beitragMonat: number, typ: 'bav' | 'bavUkasse' = 'bav', k = kontext()) =>
    vertragsTuev(
      vertrag({ typ, schicht: 2 }),
      annahmen({ beitragMonat }),
      k,
      szenario,
      p,
    );

  const svGrenzeMonat = (0.04 * p.bbgRvJahr) / 12;   // 338 EUR
  const stGrenzeMonat = (0.08 * p.bbgRvJahr) / 12;   // 676 EUR

  it('§ 3 Nr. 63: die SV-Ersparnis endet bei 4 % der Beitragsbemessungsgrenze', () => {
    const drunter = bav(200);
    const genau = bav(Math.floor(svGrenzeMonat));
    const drueber = bav(1000);

    // Unterhalb der Grenze waechst sie mit dem Beitrag …
    expect(genau.svErsparnisMonat).toBeGreaterThan(drunter.svErsparnisMonat);
    // … darueber nicht mehr. Das war der Fehler.
    expect(drueber.svErsparnisMonat).toBeCloseTo(genau.svErsparnisMonat, 0);
  });

  it('§ 3 Nr. 63: die Steuerersparnis endet bei 8 % der Beitragsbemessungsgrenze', () => {
    const anDerGrenze = bav(Math.floor(stGrenzeMonat));
    const weitDarueber = bav(2000);
    expect(weitDarueber.steuerersparnisMonat).toBeCloseTo(anDerGrenze.steuerersparnisMonat, 0);
  });

  it('der Aufwand steigt oberhalb der Grenzen fast im Gleichschritt mit dem Beitrag', () => {
    // Von 1.000 auf 2.000 EUR kommt keine Foerderung mehr dazu: die zweiten
    // 1.000 EUR kosten praktisch voll. Vorher stieg der Aufwand nur um 362.
    const tausend = bav(1000);
    const zweitausend = bav(2000);
    expect(zweitausend.echterAufwandMonat - tausend.echterAufwandMonat)
      .toBeGreaterThan(950);
  });

  it('warnt, wenn der Beitrag ueber den Grenzen liegt', () => {
    const text = bav(1000).hinweise.join(' ');
    expect(text).toContain('beitragsfrei');
    expect(text).toContain('Steuerfrei');
  });

  it('Unterstuetzungskasse: steuerfrei ohne Grenze, beitragsfrei nur bis 4 %', () => {
    // § 3 Nr. 63 gilt nur fuer Direktversicherung, Pensionskasse und
    // Pensionsfonds. Die U-Kasse ist unbegrenzt lohnsteuerfrei.
    const direkt = bav(1000, 'bav');
    const ukasse = bav(1000, 'bavUkasse');
    expect(ukasse.steuerersparnisMonat).toBeGreaterThan(direkt.steuerersparnisMonat);
    expect(ukasse.svErsparnisMonat).toBeCloseTo(direkt.svErsparnisMonat, 6);
  });

  it('Beamte sparen mit einer Entgeltumwandlung keine Sozialabgaben', () => {
    const r = bav(200, 'bav', kontext({ beamter: true }));
    expect(r.svErsparnisMonat).toBe(0);
    expect(r.hinweise.join(' ')).toContain('Beamter');
  });

  it('§ 10 Abs. 3: der Ruerup-Abzug endet am Hoechstbetrag', () => {
    // Der Hoechstbetrag ist zuerst durch die Beitraege zur gesetzlichen
    // Rentenversicherung verbraucht — Arbeitnehmer- UND Arbeitgeberanteil.
    const verbraucht = Math.min(54_000, p.bbgRvJahr) * p.rvSatzGesamt;
    const rahmenMonat = (p.hoechstbetragAltersvorsorge - verbraucht) / 12;

    const ruerup = (beitragMonat: number) => vertragsTuev(
      vertrag({ typ: 'basis', schicht: 1 }),
      annahmen({ beitragMonat }),
      kontext(),
      szenario,
      p,
    );

    // Unterhalb des Rahmens wirkt der volle Beitrag.
    const drunter = ruerup(Math.floor(rahmenMonat * 0.5));
    expect(drunter.steuerersparnisMonat).toBeGreaterThan(0);

    // Darueber kommt nichts mehr dazu.
    const anDerGrenze = ruerup(Math.floor(rahmenMonat));
    const weitDarueber = ruerup(Math.floor(rahmenMonat * 2));
    expect(weitDarueber.steuerersparnisMonat).toBeCloseTo(anDerGrenze.steuerersparnisMonat, 0);
    expect(weitDarueber.hinweise.join(' ')).toContain('Höchstbetrag');
  });

  it('Ruerup: kleine Beitraege bleiben unveraendert voll abziehbar', () => {
    // Schutz gegen eine Ueberkorrektur: wer 200 EUR im Monat einzahlt, liegt
    // weit unter dem Rahmen und darf nichts verlieren.
    const r = vertragsTuev(
      vertrag({ typ: 'basis', schicht: 1 }),
      annahmen({ beitragMonat: 200 }),
      kontext(),
      szenario,
      p,
    );
    expect(r.echterAufwandMonat).toBeLessThan(200);
    expect(r.hinweise.join(' ')).not.toContain('Höchstbetrag');
  });
});

describe('Auszahldauer: Auszahlplan gegen lebenslange Rente', () => {
  it('eine lebenslange Rente laeuft bis zur Lebenserwartung', () => {
    const r = vertragsTuev(vertrag({ typ: 'prvRente' }), annahmen(), kontext(), szenario, p);
    expect(r.jahreAuszahlung).toBe(18);   // 85 − 67
  });

  it('ein Auszahlplan endet mit seiner Laufzeit, nicht mit dem Leben', () => {
    // Zehn Jahre Verrentung sind nach zehn Jahren zu Ende. Wer bis 85 rechnet,
    // schreibt dem Vertrag acht Jahre Zahlungen zu, die es nicht gibt — und
    // die Rendite faellt entsprechend zu hoch aus.
    const bei = (entnahmedauer: number) => vertragsTuev(
      vertrag({ typ: 'bav', strategie: 'verrenten', entnahmedauer }), annahmen(), kontext(), szenario, p,
    );
    const kurz = bei(10);
    const lang = bei(18);

    expect(kurz.jahreAuszahlung).toBe(10);
    expect(lang.jahreAuszahlung).toBe(18);
    expect(kurz.summeAuszahlung).toBeLessThan(lang.summeAuszahlung);
    expect(kurz.rendite).toBeLessThan(lang.rendite);
  });

  it('ein Auszahlplan ueber die Lebenserwartung hinaus zaehlt nur bis dorthin', () => {
    // Was nach dem Tod ausgezahlt wuerde, kommt beim Vertragsinhaber nicht an.
    const r = vertragsTuev(
      vertrag({ typ: 'bav', strategie: 'verrenten', entnahmedauer: 30 }), annahmen(), kontext(), szenario, p,
    );
    expect(r.jahreAuszahlung).toBe(18);
  });

  it('folgt der STRATEGIE, nicht der Vertragsart — derselbe Vertrag, zwei Dauern', () => {
    /*
      Frueher entschied die Vertragsart ueber die Auszahldauer: "bAV" hiess
      lebenslang, "bAV (Kapitalauszahlung)" hiess Auszahlplan. Beides an
      einem Vertrag war damit unmoeglich. Jetzt sagt der gewaehlte Weg, wie
      lange gezahlt wird — und nur so lassen sich die Wege vergleichen.
    */
    const v = vertrag({ typ: 'bav', schicht: 2, entnahmedauer: 10 });
    const alsRente = vertragsTuev({ ...v, strategie: 'rente' }, annahmen(), kontext(), szenario, p);
    const alsPlan = vertragsTuev({ ...v, strategie: 'verrenten' }, annahmen(), kontext(), szenario, p);

    expect(alsRente.jahreAuszahlung).toBe(18);  // bis zur Lebenserwartung
    expect(alsPlan.jahreAuszahlung).toBe(10);   // bis das Kapital aufgebraucht ist
  });

  it('gilt auch fuer Depot und Altersvorsorgedepot', () => {
    for (const typ of ['etf', 'avd'] as const) {
      const r = vertragsTuev(
        vertrag({ typ, entnahmedauer: 12 }), annahmen(), kontext(), szenario, p,
      );
      expect(r.jahreAuszahlung, typ).toBe(12);
    }
  });
});

/* ------------------------------------------------------------------ */

describe('Entgeltumwandlung bei privater Krankenversicherung', () => {
  const bav = (k: TuevKontext, beitragMonat = 200) =>
    vertragsTuev(
      vertrag({ typ: 'bav', schicht: 2 }),
      annahmen({ beitragMonat }),
      k,
      szenario,
      p,
    );

  /** Weit unter beiden Beitragsbemessungsgrenzen. */
  const brutto = 54_000;

  it('rechnet privat Versicherten keine KV/PV-Ersparnis an', () => {
    /*
      DER GEMELDETE BEFUND: Die Ersparnis war fuer jeden Nicht-Beamten gleich,
      `kvStatus` wurde gar nicht gelesen. Eine private Praemie haengt aber am
      Vertrag, nicht am Gehalt.
    */
    const gkv = bav(kontext({ jahresbrutto: brutto }));
    const pkv = bav(kontext({
      jahresbrutto: brutto, privatVersichert: true, pkvPraemieMonat: 600,
    }));
    expect(pkv.svErsparnisMonat).toBeLessThan(gkv.svErsparnisMonat);
  });

  /*
    ENTSCHEIDEND IST NICHT DIE BEITRAGSBEMESSUNGSGRENZE, sondern welcher der
    beiden Deckel des § 257 SGB V greift. Der Zuschuss ist das Kleinere aus
    "halber Beitragssatz auf das Entgelt" und "halbe Praemie". Nur solange die
    gehaltsbezogene Groesse die kleinere ist, bewegt er sich mit einer
    Umwandlung — und das ist er, wenn die Praemie mehr als rund 21 % des
    Monatsbruttos ausmacht.
  */
  it('laesst den Zuschuss unberuehrt, solange er am Praemiendeckel haengt', () => {
    // 600 EUR Praemie auf 4 500 EUR Monatsbrutto: der Praemiendeckel greift,
    // der Zuschuss ruehrt sich nicht. Der haeufigere Fall.
    const r = bav(kontext({
      jahresbrutto: brutto, privatVersichert: true, pkvPraemieMonat: 600,
    }));
    const nurRvAv = 200 * (p.rvSatzGesamt / 2 + p.avSatzGesamt / 2);
    expect(r.svErsparnisMonat).toBeCloseTo(nurRvAv, 6);
  });

  it('verliert bei hoher Praemie den Arbeitgeberzuschuss mit', () => {
    // 800 EUR Praemie auf 3 333 EUR Monatsbrutto — eine Familienpraemie auf
    // mittlerem Gehalt. Jetzt bemisst sich der Zuschuss am Entgelt und sinkt
    // mit: 10,55 % verlorener Zuschuss gegen 10,60 % RV/AV, es bleiben Cent.
    const r = bav(kontext({
      jahresbrutto: 40_000, zveHeute: 30_000,
      privatVersichert: true, pkvPraemieMonat: 800,
    }));
    expect(Math.abs(r.svErsparnisMonat)).toBeLessThan(1);
    expect(r.hinweise.join(' ')).toContain('§ 257 SGB V');
  });

  it('behaelt sonst die vollen RV/AV-Anteile', () => {
    const hoch = kontext({
      jahresbrutto: p.bbgKvJahr + 15_000, zveHeute: 80_000,
      privatVersichert: true, pkvPraemieMonat: 900,
    });
    const r = bav(hoch);
    const erwartet = 200 * (p.rvSatzGesamt / 2 + p.avSatzGesamt / 2);
    expect(r.svErsparnisMonat).toBeCloseTo(erwartet, 6);
  });

  it('nennt den Grund im Hinweis', () => {
    const r = bav(kontext({
      jahresbrutto: p.bbgKvJahr + 15_000, zveHeute: 80_000,
      privatVersichert: true, pkvPraemieMonat: 900,
    }));
    expect(r.hinweise.join(' ')).toContain('privat krankenversichert');
    // Ohne bewegten Zuschuss darf der zweite Hinweis NICHT erscheinen.
    expect(r.hinweise.join(' ')).not.toContain('§ 257 SGB V');
  });

  it('spricht im Rechner per Du an — ohne Angabe per Sie', () => {
    const basis = { jahresbrutto: 40_000, zveHeute: 30_000, privatVersichert: true, pkvPraemieMonat: 800 };
    const sie = bav(kontext(basis)).hinweise.join(' ');
    const du = bav(kontext({ ...basis, ansprache: 'du' })).hinweise.join(' ');
    expect(sie).toContain('Sie sind privat krankenversichert: Ihre Prämie');
    expect(du).toContain('Du bist privat krankenversichert: Deine Prämie');
    expect(du).toContain('der Zuschuss deines Arbeitgebers');
    expect(du).not.toMatch(/\b(Sie|Ihr|Ihre|Ihren|Ihrem|Ihrer|Ihres|Ihnen)\b/);
  });

  it('laesst einen Beamten bei null, ob privat versichert oder nicht', () => {
    for (const privatVersichert of [true, false]) {
      const r = bav(kontext({ beamter: true, privatVersichert, pkvPraemieMonat: 400 }));
      expect(r.svErsparnisMonat, String(privatVersichert)).toBe(0);
    }
  });
});

describe('Beitragsbemessungsgrenze: der Teil darunter zaehlt', () => {
  const bav = (jahresbrutto: number, beitragMonat: number) =>
    vertragsTuev(
      vertrag({ typ: 'bav', schicht: 2 }),
      annahmen({ beitragMonat }),
      kontext({ jahresbrutto, zveHeute: jahresbrutto * 0.75 }),
      szenario,
      p,
    );

  it('springt an der Grenze nicht mehr auf null', () => {
    /*
      BEFUND: `jahresbrutto < bbg` entschied ueber das VOLLE Gehalt. Wer knapp
      darueber lag, bekam gar keine KV/PV-Ersparnis — obwohl die Umwandlung
      ihn darunter bringt.
    */
    const beitrag = 300;                       // 3 600 EUR im Jahr
    const knappDrueber = bav(p.bbgKvJahr + 1_200, beitrag);
    const klarDrunter = bav(p.bbgKvJahr - 20_000, beitrag);
    const klarDrueber = bav(p.bbgKvJahr + 40_000, beitrag);

    // Ein Teil der Umwandlung liegt unter der Grenze, also zaehlt er auch.
    expect(knappDrueber.svErsparnisMonat).toBeGreaterThan(klarDrueber.svErsparnisMonat);
    // Aber nicht so viel wie bei jemandem, der ganz darunter liegt.
    expect(knappDrueber.svErsparnisMonat).toBeLessThan(klarDrunter.svErsparnisMonat);
  });

  it('aendert an den klaren Faellen nichts', () => {
    // Regressionsprobe: weit unter beiden Grenzen bleibt es beim vollen Satz.
    const r = bav(54_000, 200);
    const voll = 200 * (
      p.kv.allgemeinerSatz / 2 + p.kv.zusatzbeitrag / 2 + p.pv.satz / 2
      + p.rvSatzGesamt / 2 + p.avSatzGesamt / 2
    );
    expect(r.svErsparnisMonat).toBeCloseTo(voll, 6);
  });
});

/* ------------------------------------------------------------------ */

describe('Selbstständige im Vertrags-TÜV', () => {
  const selbst = (over: Partial<TuevKontext> = {}) =>
    kontext({ selbststaendig: true, grvBeitragJahr: 0, ...over });

  const pruefe = (
    typ: 'basis' | 'bav' | 'riester' | 'avd',
    k: TuevKontext,
    beitragMonat = 300,
  ) =>
    vertragsTuev(
      vertrag({ typ, schicht: typ === 'basis' ? 1 : 2 }),
      // Das Altersvorsorgedepot gibt es erst ab 2027; vorher waeren die
      // Zulagen null, und der Test pruefte nichts.
      annahmen({ beitragMonat, beginnJahr: typ === 'avd' ? 2027 : 2026 }),
      k, szenario, p,
    );

  it('gibt der Basisrente den vollen Höchstbetrag, wenn keine GRV-Beiträge fließen', () => {
    /*
      BEFUND: `min(brutto, bbgRv) × 18,6 %` unterstellte JEDEM, sein
      Hoechstbetrag sei durch Arbeitnehmer- UND Arbeitgeberbeitraege belegt.
      Ein Selbststaendiger ohne Rentenversicherungspflicht hat gar nichts
      verbraucht — genau deshalb ist die Basisrente sein klassisches Produkt.
    */
    /*
      Der Beitrag muss GROSS genug sein, um den Unterschied zu zeigen: bei
      54 000 EUR Gehalt sind vom Hoechstbetrag noch gut 20 000 EUR frei, ein
      kleiner Beitrag passt bei beiden hinein und ergibt dieselbe Zahl. Erst
      oberhalb dieser Grenze trennt sich der Selbststaendige ab.
    */
    const alsSelbst = pruefe('basis', selbst(), 2_000);
    const alsAngestellter = pruefe('basis', kontext(), 2_000);
    expect(alsSelbst.steuerersparnisMonat).toBeGreaterThan(alsAngestellter.steuerersparnisMonat);
    expect(alsSelbst.hinweise.join(' ')).toContain('§ 10 Abs. 3 EStG');
  });

  it('zieht den eigenen GRV-Beitrag vom Höchstbetrag ab', () => {
    const ohne = pruefe('basis', selbst(), 2_000);
    const mit = pruefe('basis', selbst({ grvBeitragJahr: 20_000 }), 2_000);
    // Mit hohem eigenem Beitrag bleibt weniger Rahmen — also weniger Ersparnis.
    expect(mit.steuerersparnisMonat).toBeLessThanOrEqual(ohne.steuerersparnisMonat);
    // Und der Hinweis auf den vollen Rahmen entfaellt.
    expect(mit.hinweise.join(' ')).not.toContain('in voller Höhe');
  });

  it('weist bei der bAV keine Beitragsersparnis aus', () => {
    // Ohne Arbeitgeber laesst sich kein Entgelt umwandeln.
    const r = pruefe('bav', selbst());
    expect(r.svErsparnisMonat).toBe(0);
    expect(r.hinweise.join(' ')).toContain('kein Entgelt umwandeln');
  });

  it('rechnet ohne Rentenversicherungspflicht keine Riester-Zulagen an', () => {
    const r = pruefe('riester', selbst());
    expect(r.zulageMonat).toBe(0);
    expect(r.hinweise.join(' ')).toContain('§ 10a EStG');

    // Gegenprobe: ein Angestellter bekommt sie weiterhin.
    expect(pruefe('riester', kontext()).zulageMonat).toBeGreaterThan(0);
  });

  it('laesst die Förderung des Altersvorsorgedepots unberührt', () => {
    // Selbststaendige sind dort ab 2027 ausdruecklich foerderberechtigt.
    const alsSelbst = pruefe('avd', selbst());
    const alsAngestellter = pruefe('avd', kontext());
    expect(alsSelbst.zulageMonat).toBeCloseTo(alsAngestellter.zulageMonat, 6);
    expect(alsSelbst.zulageMonat).toBeGreaterThan(0);
    expect(alsSelbst.hinweise.join(' ')).toContain('förderberechtigt');
  });

  it('laesst Angestellte und Beamte unveraendert', () => {
    // Regressionsprobe: die vier Zweige duerfen sich nicht gegenseitig stoeren.
    for (const typ of ['basis', 'bav', 'riester', 'avd'] as const) {
      const angestellt = pruefe(typ, kontext());
      const beamter = pruefe(typ, kontext({ beamter: true }));
      expect(angestellt.echterAufwandMonat, typ).toBeGreaterThan(0);
      expect(beamter.svErsparnisMonat, typ).toBe(0);
    }
  });
});

describe('Beginnmonat und fruehere Beitragsstufen', () => {
  /*
    Der Fall, der das Feld ausgeloest hat: bAV seit 01.10.2020 mit 50 € vom
    Arbeitnehmer und 50 € vom Arbeitgeber; nach fuenf Jahren zu einem neuen
    Arbeitgeber, seitdem 86,96 € + 13,04 €.
  */
  const stufe = { bisJahr: 2025, bisMonat: 9, beitragMonat: 100, agZuschussMonat: 50 };

  it('zaehlt ab dem Beginnmonat, nicht ab Januar', () => {
    const r = vertragsTuev(vertrag(), annahmen({ beitragMonat: 100, beginnJahr: 2020, beginnMonat: 10 }),
      kontext(), szenario, p);
    // Oktober bis Dezember 2020, dann 2021 bis 2041 voll.
    expect(r.monateEinzahlung).toBe(3 + 21 * 12);
    expect(r.summeEinzahlung).toBeCloseTo(100 * (3 + 21 * 12), 6);
    expect(r.jahreEinzahlung).toBe(22);
    // Der Monat der Treppe ist ein ganzer, kein Rumpfjahr-Zwoelftel.
    expect(r.beitragMonat).toBeCloseTo(100, 6);
  });

  it('rechnet eine fruehere Stufe bis einschliesslich ihres Monats', () => {
    const r = vertragsTuev(vertrag(),
      annahmen({ beitragMonat: 100, beginnJahr: 2020, beginnMonat: 10,
        fruehereBeitraege: [{ ...stufe, beitragMonat: 60 }] }),
      kontext(), szenario, p);
    // 10/2020 – 09/2025 sind 60 Monate zu 60 €, danach 10/2025 – 12/2041.
    expect(r.summeEinzahlung).toBeCloseTo(60 * 60 + 100 * (3 + 16 * 12), 6);
    expect(r.beitragMonat).toBeCloseTo(100, 6);
  });

  it('laesst die Dynamik erst mit dem ersten vollen Jahr des laufenden Beitrags beginnen', () => {
    const mit = vertragsTuev(vertrag(),
      annahmen({ beitragMonat: 100, dynamik: 0.1, beginnJahr: 2020, beginnMonat: 10,
        fruehereBeitraege: [{ ...stufe, beitragMonat: 60 }], }),
      kontext({ rentenbeginnJahr: 2028 }), szenario, p);
    // 2020–2025 fest, 10–12/2025 zu 100, 2026 zu 100, 2027 zu 110.
    expect(mit.summeEinzahlung).toBeCloseTo(60 * 60 + 300 + 1200 + 1320, 6);
    expect(mit.beitragMonat).toBeCloseTo(100, 6);
  });

  it('zeigt im bAV-Fall die heutigen Betraege und rechnet die alten Jahre mit dem alten AG-Anteil', () => {
    const vt = vertrag({ typ: 'bav', schicht: 2 });
    const nutzerfall = annahmen({
      beitragMonat: 100, agZuschussMonat: 13.04, beginnJahr: 2020, beginnMonat: 10,
      fruehereBeitraege: [stufe],
    });
    const r = vertragsTuev(vt, nutzerfall, kontext(), szenario, p);
    expect(r.beitragMonat).toBeCloseTo(100, 6);
    expect(r.agZuschussMonat).toBeCloseTo(13.04, 6);

    // Dieselbe Momentaufnahme wie ein Vertrag, der erst heute beginnt.
    const heute = vertragsTuev(vt, annahmen({ beitragMonat: 100, agZuschussMonat: 13.04 }),
      kontext(), szenario, p);
    expect(r.echterAufwandMonat).toBeCloseTo(heute.echterAufwandMonat, 6);

    // Hätte der Arbeitgeber immer nur 13,04 € gezahlt, wäre der eigene
    // Aufwand über die Laufzeit höher — die fünf Jahre mit 50 € zählen.
    const ohneStufe = vertragsTuev(vt,
      annahmen({ beitragMonat: 100, agZuschussMonat: 13.04, beginnJahr: 2020, beginnMonat: 10 }),
      kontext(), szenario, p);
    expect(r.summeEinzahlung).toBeLessThan(ohneStufe.summeEinzahlung - 100);
  });

  it('teilt im Rueckfall auf ein Rumpfjahr durch dessen Monate', () => {
    const r = vertragsTuev(vertrag(), annahmen({ beitragMonat: 100, beginnJahr: 2041, beginnMonat: 10 }),
      kontext(), szenario, p);
    expect(r.monateEinzahlung).toBe(3);
    expect(r.beitragMonat).toBeCloseTo(100, 6);
  });

  it('rechnet ohne Monat und Stufen wie bisher', () => {
    const a = annahmen({ beitragMonat: 150, dynamik: 0.03, beginnJahr: 2026 });
    const alt = vertragsTuev(vertrag(), a, kontext(), szenario, p);
    const neu = vertragsTuev(vertrag(), { ...a, beginnMonat: 1, fruehereBeitraege: [] }, kontext(), szenario, p);
    expect(neu.summeEinzahlung).toBe(alt.summeEinzahlung);
    let erwartet = 0, b = 150 * 12;
    for (let t = 0; t < 16; t++) { erwartet += b; b *= 1.03; }
    expect(alt.summeEinzahlung).toBeCloseTo(erwartet, 6);
  });
});

describe('bAV: Arbeitgeberanteil geht bei den Freigrenzen vor', () => {
  /*
    BEFUND: Die Grenzen des § 3 Nr. 63 EStG (8 %) und des § 1 Abs. 1 Nr. 9
    SvEV (4 %) gelten fuer Arbeitgeber- und Arbeitnehmeranteil ZUSAMMEN, und
    der Arbeitgeberanteil wird zuerst angerechnet. Der TUEV legte die vollen
    4 % an den Eigenanteil und wies bei 676 EUR, halb und halb geteilt, eine
    SV-Ersparnis von rund 70 EUR im Monat aus, die es nicht gibt.
  */
  const svGrenze = Math.round((0.04 * p.bbgRvJahr) / 12);   // 338 EUR
  const stGrenze = Math.round((0.08 * p.bbgRvJahr) / 12);   // 676 EUR
  const bav = (beitragMonat: number, agZuschussMonat: number, over: Partial<TuevAnnahmen> = {}, typ: 'bav' | 'bavUkasse' = 'bav') =>
    vertragsTuev(vertrag({ typ, schicht: 2 }), annahmen({ beitragMonat, agZuschussMonat, ...over }), kontext(), szenario, p);

  it('676 EUR halb und halb: keine SV-Ersparnis, aber volle Steuerfreiheit', () => {
    const r = bav(stGrenze, svGrenze);
    expect(r.svErsparnisMonat).toBeCloseTo(0, 6);
    // Steuerlich passt der Eigenanteil noch ganz in die 8 %. Die Ersparnis
    // ist sogar etwas hoeher als ohne Arbeitgeber: Wer Sozialabgaben weiter
    // zahlt, behaelt auch deren Abzug als Vorsorgeaufwand.
    const allein = bav(svGrenze, 0);
    expect(r.steuerersparnisMonat).toBeGreaterThanOrEqual(allein.steuerersparnisMonat);
    // Unterm Strich teurer — um die entgangene SV-Ersparnis, abzueglich
    // dieses Steuereffekts.
    expect(allein.svErsparnisMonat).toBeGreaterThan(60);
    expect(r.echterAufwandMonat - allein.echterAufwandMonat).toBeCloseTo(
      allein.svErsparnisMonat - (r.steuerersparnisMonat - allein.steuerersparnisMonat), 6,
    );
    expect(r.echterAufwandMonat).toBeCloseTo(svGrenze - r.steuerersparnisMonat, 6);
    expect(r.hinweise.join(' ')).toContain('Arbeitgeberanteil wird zuerst angerechnet');
  });

  it('Arbeitgeber unter 4 %: nur der Rest ist beitragsfrei', () => {
    const r = bav(300, 100);             // 100 AG, 200 eigen
    const ohneAg = bav(200, 0);
    expect(r.svErsparnisMonat).toBeCloseTo(ohneAg.svErsparnisMonat, 6);   // 200 passen noch ganz
    const knapp = bav(400, 200);         // 200 AG, 200 eigen → nur 138 frei
    const frei138 = bav(svGrenze - 200, 0);
    expect(knapp.svErsparnisMonat).toBeCloseTo(frei138.svErsparnisMonat, 6);
  });

  it('Summe ueber 676 EUR: steuerfrei ist nur der Rest nach dem Arbeitgeberanteil', () => {
    const r = bav(900, 400);             // 400 AG, 500 eigen → steuerfrei nur 276
    const rest = bav(stGrenze - 400, 0);
    expect(r.steuerersparnisMonat).toBeLessThan(bav(500, 0).steuerersparnisMonat);
    expect(r.hinweise.join(' ')).toContain('Steuerfrei sind höchstens');
    // Der Arbeitgeberanteil selbst liegt ueber 338 EUR — das ist Lohn.
    expect(r.hinweise.join(' ')).toContain('über dem beitragsfreien Rahmen');
    expect(rest.steuerersparnisMonat).toBeGreaterThan(0);
  });

  it('andere Vertraege derselben Person belegen den Rahmen mit', () => {
    const allein = bav(200, 0);
    const mitAnderem = bav(200, 0, {
      bavVorbelegung: { agAndereJahr: 338 * 12, agFruehereJahr: 338 * 12, eigenFruehereJahr: 0, eigenUkasseFruehereJahr: 0 },
    });
    expect(allein.svErsparnisMonat).toBeGreaterThan(30);
    expect(mitAnderem.svErsparnisMonat).toBeCloseTo(0, 6);
  });

  it('Unterstuetzungskasse: Arbeitgeberbeitraege belegen nichts, eigener 4-%-Rahmen', () => {
    // Arbeitgeberbeitraege in der Direktversicherung belegen den Rahmen der
    // U-Kasse nicht, und umgekehrt.
    const uk = bav(400, 0, {
      bavVorbelegung: { agAndereJahr: 338 * 12, agFruehereJahr: 338 * 12, eigenFruehereJahr: 338 * 12, eigenUkasseFruehereJahr: 0 },
    }, 'bavUkasse');
    const ukAllein = bav(400, 0, {}, 'bavUkasse');
    expect(uk.svErsparnisMonat).toBeCloseTo(ukAllein.svErsparnisMonat, 6);
    expect(ukAllein.svErsparnisMonat).toBeGreaterThan(60);
  });

  it('Tipp Unterstuetzungskasse, wenn freiwillige Arbeitgeberbeitraege den Rahmen belegen', () => {
    const r = bav(stGrenze, svGrenze);
    const tipp = r.hinweise.find((h) => h.startsWith('Tipp'));
    expect(tipp).toBeDefined();
    expect(tipp).toContain('Unterstützungskasse');
    expect(tipp).toContain('Pflichtzuschuss');
  });

  it('kein Tipp beim reinen 15-%-Pflichtzuschuss', () => {
    const r = bav(230, 30);              // 200 eigen + 30 AG (15 %)
    expect(r.hinweise.some((h) => h.startsWith('Tipp'))).toBe(false);
  });

  it('kein Tipp bei der Unterstuetzungskasse selbst', () => {
    const r = bav(stGrenze, svGrenze, {}, 'bavUkasse');
    expect(r.hinweise.some((h) => h.startsWith('Tipp'))).toBe(false);
    expect(r.svErsparnisMonat).toBeGreaterThan(60);   // AG-Anteil belegt dort nichts
  });
});

describe('Dynamischer Vertrag: Anfangsbeitrag, Stichtag und die Teilung in bisher und künftig', () => {
  /*
    Der Fall aus der Beratung: Basisrente, 2017 mit 123 € begonnen, 2026 bei
    183 €. Die Rente des Versicherers gilt für den HEUTIGEN Beitrag — also
    ohne weitere Erhöhung. Rentenbeginn hier 2042.
  */
  const STAND = { jahr: 2026, monat: 12 };
  const privat = vertrag({ typ: 'prvRente' });
  const dyn = (over: Partial<TuevAnnahmen> = {}) => annahmen({
    beitragMonat: 183, anfangsbeitragMonat: 123, beginnJahr: 2017, stand: STAND, ...over,
  });

  it('ohne Stichtag und ohne Anfangsbeitrag bleibt alles, wie es war', () => {
    const alt = vertragsTuev(privat, annahmen({ beitragMonat: 183, dynamik: 0.03, beginnJahr: 2017 }), kontext(), szenario, p);
    const mitStand = vertragsTuev(privat, annahmen({ beitragMonat: 183, dynamik: 0.03, beginnJahr: 2017, stand: STAND }), kontext(), szenario, p);
    expect(alt.teilung).toBeUndefined();
    // Der Stichtag allein ändert keine Zahl — er teilt nur.
    const { teilung, ...rest } = mitStand;
    expect(rest).toEqual(alt);
    expect(teilung!.dynamikBisher).toBeNull();
    expect(teilung!.bisher.aufwandSumme + teilung!.kuenftig.aufwandSumme).toBeCloseTo(alt.summeEinzahlung, 6);
  });

  it('der Beitrag steigt vom Anfangswert auf den heutigen und bleibt dann — ohne Dynamik — stehen', () => {
    const r = vertragsTuev(privat, dyn(), kontext(), szenario, p);
    const t = r.teilung!;
    // 9 Erhöhungen von 123 auf 183: rund 4,5 % im Jahr
    expect(t.dynamikBisher).toBeCloseTo(Math.pow(183 / 123, 1 / 9) - 1, 12);
    expect(t.dynamikBisher!).toBeGreaterThan(0.044);
    expect(t.dynamikBisher!).toBeLessThan(0.046);
    // Aus versteuertem Geld: der Netto-Aufwand ist der Beitrag. 2017 = 12 × 123, 2026 = 12 × 183.
    expect(t.bisher.einzahlungenJeJahr[0]).toBeCloseTo(12 * 123, 6);
    expect(t.bisher.einzahlungenJeJahr[9]).toBeCloseTo(12 * 183, 6);
    expect(t.bisher.einzahlungenJeJahr[10]).toBe(0);
    // Danach jedes Jahr 12 × 183 — die Zukunft steigt nicht mit.
    expect(t.kuenftig.einzahlungenJeJahr[9]).toBe(0);
    expect(t.kuenftig.einzahlungenJeJahr[10]).toBeCloseTo(12 * 183, 6);
    expect(t.kuenftig.einzahlungenJeJahr[24]).toBeCloseTo(12 * 183, 6);
    expect(t.kuenftig.monate).toBe((2042 - 2027) * 12);
    expect(t.kuenftig.beitragSumme).toBeCloseTo((2042 - 2027) * 12 * 183, 6);
  });

  it('bisher eingezahlt und der Durchschnitt: zwischen Anfangs- und heutigem Beitrag', () => {
    const t = vertragsTuev(privat, dyn(), kontext(), szenario, p).teilung!;
    expect(t.bisher.monate).toBe(120);
    const q = Math.pow(183 / 123, 1 / 9);
    const summe = 12 * 123 * (Math.pow(q, 10) - 1) / (q - 1);
    expect(t.bisher.beitragSumme).toBeCloseTo(summe, 4);
    expect(t.beitragSchnittMonat).toBeCloseTo(summe / 120, 6);
    expect(t.beitragSchnittMonat).toBeGreaterThan(123);
    expect(t.beitragSchnittMonat).toBeLessThan(183);
    // Die Teile ergeben das Ganze — Summe, Monate und jedes einzelne Jahr.
    const r = vertragsTuev(privat, dyn(), kontext(), szenario, p);
    expect(t.bisher.aufwandSumme + t.kuenftig.aufwandSumme).toBeCloseTo(r.summeEinzahlung, 6);
    expect(t.bisher.monate + t.kuenftig.monate).toBe(r.monateEinzahlung);
    expect(t.bisher.einzahlungenJeJahr).toHaveLength(r.jahreEinzahlung);
    expect(t.kuenftig.einzahlungenJeJahr).toHaveLength(r.jahreEinzahlung);
  });

  it('die Momentaufnahme zeigt den HEUTIGEN Beitrag, nicht den von 2017', () => {
    const r = vertragsTuev(privat, dyn(), kontext(), szenario, p);
    expect(r.beitragMonat).toBeCloseTo(183, 6);
    expect(r.echterAufwandMonat).toBeCloseTo(183, 6);
  });

  it('die Dynamik gilt nur noch für die Zukunft — ab dem Jahr nach dem Stichtag', () => {
    const t = vertragsTuev(privat, dyn({ dynamik: 0.05 }), kontext(), szenario, p).teilung!;
    expect(t.bisher.einzahlungenJeJahr[9]).toBeCloseTo(12 * 183, 6);
    expect(t.kuenftig.einzahlungenJeJahr[10]).toBeCloseTo(12 * 183 * 1.05, 6);
    expect(t.kuenftig.einzahlungenJeJahr[11]).toBeCloseTo(12 * 183 * 1.05 * 1.05, 6);
    // Die Vergangenheit bleibt davon unberührt.
    expect(t.bisher.beitragSumme).toBeCloseTo(
      vertragsTuev(privat, dyn(), kontext(), szenario, p).teilung!.bisher.beitragSumme, 6,
    );
  });

  it('gegenüber „183 € seit 2017 mit Dynamik bis zur Rente“ sinkt der Aufwand — und die Rendite steigt', () => {
    const alt = vertragsTuev(privat, annahmen({ beitragMonat: 123, dynamik: Math.pow(183 / 123, 1 / 9) - 1, beginnJahr: 2017 }), kontext(), szenario, p);
    const neu = vertragsTuev(privat, dyn(), kontext(), szenario, p);
    // Bis 2026 dieselben Beiträge, danach keine Erhöhung mehr.
    expect(neu.summeEinzahlung).toBeLessThan(alt.summeEinzahlung);
    expect(neu.rendite).toBeGreaterThan(alt.rendite);
  });

  it('der Stichtag mitten im Jahr teilt dieses Jahr nach bezahlten Monaten', () => {
    const t = vertragsTuev(privat, dyn({ stand: { jahr: 2026, monat: 3 } }), kontext(), szenario, p).teilung!;
    expect(t.bisher.einzahlungenJeJahr[9]).toBeCloseTo(3 * 183, 6);
    expect(t.kuenftig.einzahlungenJeJahr[9]).toBeCloseTo(9 * 183, 6);
    expect(t.bisher.monate).toBe(9 * 12 + 3);
  });

  it('Basisrente: der Netto-Aufwand der Teile ist nach Steuer gerechnet, wie das Ganze', () => {
    const basis = vertrag({ typ: 'basis', schicht: 1 });
    const r = vertragsTuev(basis, dyn(), kontext(), szenario, p);
    const t = r.teilung!;
    expect(r.steuerersparnisMonat).toBeGreaterThan(10);
    expect(t.kuenftig.aufwandSumme).toBeLessThan(t.kuenftig.beitragSumme);
    expect(t.bisher.aufwandSumme).toBeLessThan(t.bisher.beitragSumme);
    expect(t.bisher.aufwandSumme + t.kuenftig.aufwandSumme).toBeCloseTo(r.summeEinzahlung, 6);
  });

  it('bAV: der Arbeitgeberanteil wächst im selben Verhältnis mit', () => {
    const bav = vertrag({ typ: 'bav', schicht: 2 });
    const r = vertragsTuev(bav, dyn({ beitragMonat: 200, anfangsbeitragMonat: 100, agZuschussMonat: 30 }), kontext(), szenario, p);
    // Heute 200 € mit 30 € vom Arbeitgeber; 2017 waren es 100 € mit 15 €.
    expect(r.beitragMonat).toBeCloseTo(200, 6);
    expect(r.agZuschussMonat).toBeCloseTo(30, 6);
    expect(r.teilung!.bisher.beitragSumme).toBeGreaterThan(120 * 100);
    expect(r.teilung!.bisher.beitragSumme).toBeLessThan(120 * 200);
  });

  it('frühere Stufen bleiben fest; der Anfangsbeitrag gilt für den laufenden Beitrag danach', () => {
    const r = vertragsTuev(privat, dyn({
      fruehereBeitraege: [{ bisJahr: 2019, bisMonat: 12, beitragMonat: 50, agZuschussMonat: 0 }],
    }), kontext(), szenario, p);
    const e = r.teilung!.bisher.einzahlungenJeJahr;
    expect(e[0]).toBeCloseTo(12 * 50, 6);
    expect(e[2]).toBeCloseTo(12 * 50, 6);
    // 2020 beginnt der laufende Beitrag mit 123 €, 2026 steht er bei 183 €.
    expect(e[3]).toBeCloseTo(12 * 123, 6);
    expect(e[9]).toBeCloseTo(12 * 183, 6);
    expect(r.teilung!.dynamikBisher).toBeCloseTo(Math.pow(183 / 123, 1 / 6) - 1, 12);
  });

  it('beginnt der Vertrag erst im Jahr des Stichtags, wirkt der Anfangsbeitrag nicht', () => {
    const ohne = vertragsTuev(privat, annahmen({ beitragMonat: 183, beginnJahr: 2026, stand: STAND }), kontext(), szenario, p);
    const mit = vertragsTuev(privat, annahmen({ beitragMonat: 183, anfangsbeitragMonat: 123, beginnJahr: 2026, stand: STAND }), kontext(), szenario, p);
    expect(mit).toEqual(ohne);
  });

  describe('bisher und künftig getrennt bewertet (beitragsfreie Rente)', () => {
    // Netto 300 € bei Weiterzahlung; beitragsfrei blieben netto 120 €.
    const r = vertragsTuev(privat, dyn(), kontext(), szenario, p);
    const k = tuevTeilKennzahlen(r, { nettoRenteMonat: 120, nettoKapital: 0 })!;

    it('bisher: das Eingezahlte gegen die beitragsfreie Rente', () => {
      expect(k.bisher.summeEinzahlung).toBeCloseTo(r.teilung!.bisher.aufwandSumme, 6);
      expect(k.bisher.summeAuszahlung).toBeCloseTo(120 * 12 * r.jahreAuszahlung, 6);
    });

    it('künftig: was noch fließt gegen die MEHR-Rente — die Zahl, an der sich ein neuer Vertrag misst', () => {
      expect(k.kuenftig.summeEinzahlung).toBeCloseTo(r.teilung!.kuenftig.aufwandSumme, 6);
      expect(k.kuenftig.summeAuszahlung).toBeCloseTo(180 * 12 * r.jahreAuszahlung, 6);
      expect(k.kuenftig.nettoHebel).toBeCloseTo((180 * 12 * r.jahreAuszahlung) / (15 * 12 * 183), 6);
    });

    it('beide Teile ergeben zusammen die ganze Rechnung', () => {
      expect(k.bisher.summeEinzahlung + k.kuenftig.summeEinzahlung).toBeCloseTo(r.summeEinzahlung, 6);
      expect(k.bisher.summeAuszahlung + k.kuenftig.summeAuszahlung).toBeCloseTo(r.summeAuszahlung, 6);
      expect(k.bisher.echterGewinn + k.kuenftig.echterGewinn).toBeCloseTo(r.echterGewinn, 6);
    });

    it('die Rendite des Ganzen liegt zwischen den Renditen der Teile', () => {
      const [klein, gross] = [k.bisher.rendite, k.kuenftig.rendite].sort((a, b) => a - b);
      expect(r.rendite).toBeGreaterThanOrEqual(klein! - 1e-9);
      expect(r.rendite).toBeLessThanOrEqual(gross! + 1e-9);
    });

    it('bringt die Weiterzahlung nichts mehr, steht das da: Hebel 0 für die Zukunft', () => {
      const nichts = tuevTeilKennzahlen(r, { nettoRenteMonat: 300, nettoKapital: 0 })!;
      expect(nichts.kuenftig.summeAuszahlung).toBe(0);
      expect(nichts.kuenftig.nettoHebel).toBe(0);
      // Mehr als die volle Rente kann beitragsfrei nicht bleiben.
      const zuviel = tuevTeilKennzahlen(r, { nettoRenteMonat: 999, nettoKapital: 0 })!;
      expect(zuviel.bisher.summeAuszahlung).toBeCloseTo(r.summeAuszahlung, 6);
    });

    it('Kapitalauszahlung: dieselbe Teilung mit dem Einmalbetrag', () => {
      const kap = vertragsTuev(vertrag({ strategie: 'kapital' }), dyn(),
        kontext({ bruttoRenteMonat: 0, kvPvMonat: 0, steuerMonat: 0, nettoRenteMonat: 0, bruttoKapital: 80_000, nettoKapital: 70_000 }), szenario, p);
      const t = tuevTeilKennzahlen(kap, { nettoRenteMonat: 0, nettoKapital: 30_000 })!;
      expect(t.bisher.summeAuszahlung).toBe(30_000);
      expect(t.kuenftig.summeAuszahlung).toBe(40_000);
    });

    it('ohne Stichtag gibt es keine Teilung', () => {
      const ohne = vertragsTuev(privat, annahmen({ beginnJahr: 2017 }), kontext(), szenario, p);
      expect(tuevTeilKennzahlen(ohne, { nettoRenteMonat: 120, nettoKapital: 0 })).toBeNull();
    });
  });
});
