import type { AvdParameter } from '@renten/engine';
import { euro, euroGenau } from '../components/Feld';
import { MINUS, euroMitVorzeichen, jahreDativ, jahreText, prozentText } from './texte';
import {
  KALKULATIONSZINS, RENTENBEGINN, STEUER_RATEN, steuerRaten, zulage, type Annahmen, type Vergleich,
} from './vergleich';

/**
 * DER RECHENWEG — wie die Posten der Aufstellung zustande kommen, Schritt
 * fuer Schritt und mit den Zahlen, die gerade auf der Seite stehen.
 *
 * Ein Berater soll dem Kunden zeigen koennen, woher „Abschlussgebühr samt
 * Zinsverlust“ oder der „Zinsvorteil“ kommt, ohne das Modell im Kopf zu
 * haben. Deshalb stehen hier keine Lehrbuchsaetze, sondern die Rechnung des
 * Falls: Bausparsumme mal Satz, Rate hier und Rate am Markt.
 *
 * Ohne Oberflaeche, damit sich der Wortlaut pruefen laesst. GERUNDETE ZAHLEN
 * MUESSEN ZUSAMMENPASSEN: Wo ein Schritt zwei gerundete Betraege und ihre
 * Differenz nennt, wird der dritte aus den beiden gerundeten gebildet — sonst
 * staende da „35.043 € − 32.628 € = 2.414 €“.
 */
export interface Rechenweg {
  id: 'zulagen' | 'ertraege' | 'gebuehr' | 'bausparsumme' | 'steuer' | 'zinsvorteil';
  titel: string;
  /** Die Zahl, die der Rechenweg erklaert — wie in der Aufstellung */
  wert: string;
  schritte: string[];
}

const cent = (satz: number) => `${Math.round(satz * 100)} Cent`;
/** Ein Aufzinsungsfaktor wie 1,0511 — vier Stellen, damit er sich nachrechnen laesst */
const faktor = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const zentGenau = (n: number) => Math.round(n * 100) / 100;

function zulagen(a: Annahmen, v: Vergleich, p: AvdParameter): Rechenweg {
  const E = a.eigenbeitrag;
  const schritte: string[] = [];
  if (E < p.mindesteigenbeitragJahr) {
    schritte.push(`Unter ${euro(p.mindesteigenbeitragJahr)} Eigenbeitrag im Jahr gibt es keine Zulage — nicht anteilig weniger, sondern gar keine.`);
  } else {
    const stufe1 = p.stufe1Satz * Math.min(E, p.stufe1Grenze);
    const ueber = Math.max(0, Math.min(E, p.stufe2Grenze) - p.stufe1Grenze);
    schritte.push(`${cent(p.stufe1Satz)} je Euro auf die ersten ${euro(Math.min(E, p.stufe1Grenze))} Eigenbeitrag: ${euro(stufe1)}.`);
    if (ueber > 0) schritte.push(`${cent(p.stufe2Satz)} je Euro auf die weiteren ${euro(ueber)}: ${euro(p.stufe2Satz * ueber)}.`);
    if (E > p.stufe2Grenze) schritte.push(`Über ${euro(p.stufe2Grenze)} Eigenbeitrag steigt die Zulage nicht weiter.`);
    if (a.kinder > 0) {
      const jeKind = Math.min(p.kinderzulage, E);
      schritte.push(`Kinderzulage: ${a.kinder} × ${euro(jeKind)} = ${euro(a.kinder * jeKind)} — je Kind ein Euro für jeden eigenen Euro, höchstens ${euro(p.kinderzulage)}.`);
    }
    const imJahr = zulage(E, a.kinder, a.alter, 2, p);
    schritte.push(`Zusammen ${euro(imJahr)} im Jahr, in ${jahreDativ(a.jahre)} ${euro(imJahr * a.jahre)}.`);
    if (a.alter < p.berufseinsteigerAlterMax) {
      schritte.push(`Dazu kommt einmalig der Einstiegsbonus von ${euro(p.berufseinsteigerbonus)} im ersten Jahr, weil das Alter unter ${p.berufseinsteigerAlterMax} liegt.`);
    }
  }
  schritte.push('Beide Verträge bekommen dieselbe Zulage. Gutgeschrieben wird sie im Modell zum Jahresende.');
  return { id: 'zulagen', titel: 'Zulagen', wert: euro(v.bauspar.zulagen), schritte };
}

function ertraege(a: Annahmen, v: Vergleich): Rechenweg {
  const B = v.bauspar;
  const D = v.depot;
  const schritte = [
    `Eingezahlt werden ${euroGenau(a.eigenbeitrag / 12)} im Monat; die Zulage kommt zum Jahresende dazu. Verzinst wird, was jeweils schon im Vertrag liegt.`,
    `Bausparvertrag: ${prozentText(a.guthabenzins, 2)} Guthabenzins bringen in ${jahreDativ(a.jahre)} ${euro(B.ertrag)}. Die Abschlussgebühr ist hier noch nicht abgezogen — sie steht in der Zeile darunter.`,
    `Depot: ${prozentText(a.rendite)} Rendite abzüglich ${prozentText(a.kosten, 2)} Kosten sind ${prozentText(v.renditeNetto, 2)} im Jahr.`,
  ];
  if (a.kurseinbruch > 0) {
    // Das Kapital vor dem Einbruch: das Kapital danach, geteilt durch den Rest, der bleibt.
    const einbruch = Math.round((D.kapital / (1 - a.kurseinbruch)) * a.kurseinbruch);
    schritte.push(
      `Ohne Kurseinbruch brächten sie ${euro(Math.round(D.ertrag) + einbruch)}. Der Einbruch von ${prozentText(a.kurseinbruch, 0)} kurz vor der Entnahme `
      + `nimmt ${euro(einbruch)} vom ganzen Depot weg — es bleiben ${D.ertrag >= 0 ? euro(D.ertrag) : euroMitVorzeichen(D.ertrag)}.`,
    );
  } else {
    schritte.push(`Das bringt in ${jahreDativ(a.jahre)} ${euro(D.ertrag)}.`);
  }
  return {
    id: 'ertraege', titel: 'Zinsen und Erträge',
    wert: `${euroMitVorzeichen(B.ertrag)} · ${euroMitVorzeichen(D.ertrag)}`,
    schritte,
  };
}

function gebuehr(a: Annahmen, v: Vergleich): Rechenweg {
  const B = v.bauspar;
  const titel = 'Abschlussgebühr samt Zinsverlust';
  if (a.abschlussgebuehr <= 0) {
    return { id: 'gebuehr', titel, wert: euroMitVorzeichen(-B.gebuehr), schritte: ['Ohne Abschlussgebühr geht nichts ab.'] };
  }
  const schritte = [
    `Die Abschlussgebühr beträgt ${prozentText(a.abschlussgebuehr)} der Bausparsumme: ${euro(B.bausparsumme)} × ${prozentText(a.abschlussgebuehr)} = ${euro(B.abschlussgebuehr)}.`,
  ];
  if (a.guthabenzins > 0) {
    // Die beiden Teile aus den gerundeten Betraegen, damit sie zusammen die Zahl der Aufstellung ergeben.
    const verlust = Math.round(B.gebuehr) - Math.round(B.abschlussgebuehr);
    schritte.push(
      `Sie wird mit den ersten Einzahlungen verrechnet. Dieses Geld fehlt im Guthaben von Anfang an — und mit ihm die Zinsen, die es bis zur Verwendung gebracht hätte.`,
      `${jahreText(a.jahre)} mit ${prozentText(a.guthabenzins, 2)} verzinst wären aus ${euro(B.abschlussgebuehr)} geworden: `
      + `${euro(B.abschlussgebuehr)} × ${faktor(Math.pow(1 + a.guthabenzins, a.jahre))} = ${euro(B.gebuehr)}.`,
      `Davon sind ${euro(B.abschlussgebuehr)} die Gebühr selbst und ${euro(verlust)} entgangene Zinsen.`,
    );
  } else {
    schritte.push('Sie wird mit den ersten Einzahlungen verrechnet. Ohne Guthabenzins entgehen darauf keine Zinsen.');
  }
  schritte.push(
    `Die Bausparsumme hängt selbst am Guthaben (es soll ${prozentText(a.ansparquote, 0)} von ihr erreichen). Gebühr und Bausparsumme sind deshalb so gerechnet, dass beides zusammenpasst.`,
  );
  return { id: 'gebuehr', titel, wert: euroMitVorzeichen(-B.gebuehr), schritte };
}

function bausparsumme(a: Annahmen, v: Vergleich): Rechenweg {
  const B = v.bauspar;
  // Das Darlehen aus den gerundeten Betraegen, damit die Rechnung im Text aufgeht.
  const darlehen = Math.round(B.bausparsumme) - Math.round(B.kapital);
  return {
    id: 'bausparsumme', titel: 'Bausparsumme und Darlehen', wert: euro(B.bausparsumme),
    schritte: [
      `Nach Abzug der Gebühr liegen bei der Verwendung ${euro(B.kapital)} Guthaben im Vertrag.`,
      `Die Bausparsumme ist so gewählt, dass das genau ${prozentText(a.ansparquote, 0)} von ihr sind: ${euro(B.kapital)} ÷ ${prozentText(a.ansparquote, 0)} = ${euro(B.bausparsumme)}.`,
      `Den Rest gibt die Bausparkasse als Darlehen: ${euro(B.bausparsumme)} ${MINUS} ${euro(B.kapital)} = ${euro(darlehen)}.`,
      `Eine niedrigere Ansparquote heißt: mehr Darlehen aus demselben Guthaben — und damit mehr Zinsvorteil, aber auch mehr Abschlussgebühr.`,
    ],
  };
}

function steuer(a: Annahmen, v: Vergleich): Rechenweg {
  const B = v.bauspar;
  const D = v.depot;
  const titel = 'Steuer im Ruhestand, Barwert';
  const wert = `${euroMitVorzeichen(-B.steuer)} · ${euroMitVorzeichen(-D.steuer)}`;
  if (a.steuersatz <= 0) return { id: 'steuer', titel, wert, schritte: ['Ohne Steuersatz im Ruhestand fällt keine Steuer an.'] };
  const r = steuerRaten(B.kapital, a.steuersatz, a.alter, a.jahre);
  const alterErste = a.alter + a.jahre + r.ersteNachJahren;
  return {
    id: 'steuer', titel, wert,
    schritte: [
      `Das entnommene Kapital wird auf dem Wohnförderkonto festgehalten und im Ruhestand versteuert. Beim Bausparvertrag: ${euro(B.kapital)} × ${prozentText(a.steuersatz, 0)} = ${euro(r.nominal)}.`,
      `Fällig wird das in ${STEUER_RATEN} Jahresraten von je ${euro(r.rate)}, ab dem Jahr nach Rentenbeginn mit ${RENTENBEGINN} — hier also mit ${alterErste} bis ${alterErste + STEUER_RATEN - 1}, `
      + `vom Tag der Verwendung aus in ${r.ersteNachJahren} bis ${jahreDativ(r.letzteNachJahren)}.`,
      `Geld, das erst später fällig wird, wiegt heute weniger. Mit ${prozentText(KALKULATIONSZINS, 0)} pro Jahr abgezinst sind die ${STEUER_RATEN} Raten am Tag der Verwendung ${euro(B.steuer)} wert.`,
      `Beim Depot dieselbe Rechnung auf ${euro(D.kapital)}: ${euro(D.kapital * a.steuersatz)} Steuer, heute ${euro(D.steuer)} wert.`,
    ],
  };
}

function zinsvorteil(a: Annahmen, v: Vergleich): Rechenweg {
  const B = v.bauspar;
  const schritte = [
    `Das Bauspardarlehen: ${euro(B.darlehen)} zu ${prozentText(a.darlehenszins, 2)} Sollzins über ${jahreText(a.darlehenJahre)} — das sind ${euroGenau(zentGenau(B.rate))} im Monat.`,
  ];
  if (B.zinsvorteil > 0) {
    // Aus den gerundeten Betraegen, damit „Darlehen − Darlehen am Markt = Zinsvorteil“ im Text aufgeht.
    const amMarkt = Math.round(B.darlehen) - Math.round(B.zinsvorteil);
    const mehr = zentGenau(B.rateAmMarkt) - zentGenau(B.rate);
    schritte.push(
      `Für dieselbe Monatsrate gäbe es am Markt bei ${prozentText(a.marktzins, 2)} nur ${euro(amMarkt)} Darlehen.`,
      `Der Unterschied ist der Zinsvorteil: ${euro(B.darlehen)} ${MINUS} ${euro(amMarkt)} = ${euro(B.zinsvorteil)}.`,
      `Anders gesehen: Ein Marktdarlehen über ${euro(B.darlehen)} kostete ${euroGenau(zentGenau(B.rateAmMarkt))} im Monat, also ${euroGenau(zentGenau(mehr))} mehr — `
      + `über ${jahreText(a.darlehenJahre)} zusammen ${euro(mehr * 12 * a.darlehenJahre)}. Weil diese Ersparnis erst nach und nach anfällt, ist sie am Tag der Auszahlung ${euro(B.zinsvorteil)} wert.`,
    );
  } else {
    schritte.push(
      `Am Markt kostet ein Darlehen ${prozentText(a.marktzins, 2)} — nicht mehr als das Bauspardarlehen. Einen Vorteil gibt es dann nicht; der Rechner setzt ihn auf null, nicht ins Minus.`,
    );
  }
  schritte.push('Verglichen wird mit einem Marktdarlehen gleicher Höhe und Laufzeit; abgezinst wird mit dem Marktzins.');
  return { id: 'zinsvorteil', titel: 'Zinsvorteil Bauspardarlehen', wert: euroMitVorzeichen(B.zinsvorteil), schritte };
}

/** Alle Rechenwege, in der Reihenfolge der Aufstellung. */
export function rechenwege(a: Annahmen, v: Vergleich, p: AvdParameter): Rechenweg[] {
  return [zulagen(a, v, p), ertraege(a, v), gebuehr(a, v), bausparsumme(a, v), steuer(a, v), zinsvorteil(a, v)];
}
