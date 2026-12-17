import type { LegalParameters } from '../params/types.js';
import { bruttoZuNetto, type ErwerbsOptionen } from '../erwerb/netto.js';
import { einkommensteuer, kirchensteuersatz, solidaritaetszuschlag } from '../tax/estg.js';
import { abgeltungsteuer } from '../tax/haushalt.js';
import type { KinderStatus } from '../social/kv-pv.js';
import { STEUER_FREI_QUOTE, SV_FREI_QUOTE } from './vertrags-tuev.js';

/**
 * VERSORGUNG DES GESCHAEFTSFUEHRERS EINER GMBH.
 *
 * Gerechnet wird fuer den Geschaeftsfuehrer, der NICHT sozialversicherungs-
 * pflichtig ist — den Gesellschafter-Geschaeftsfuehrer mit mindestens der
 * Haelfte der Anteile oder einer Sperrminoritaet. Er ist steuerlich
 * Arbeitnehmer (Lohnsteuer, Arbeitnehmer-Pauschbetrag), zahlt aber keine
 * Renten- und Arbeitslosenversicherung; fuer die Krankenversicherung gibt es
 * keinen gesetzlichen Arbeitgeberanteil. Fuer sozialversicherungspflichtige
 * Geschaeftsfuehrer gelten die Regeln der uebrigen Belegschaft
 * (`bav-mitarbeiter.ts`).
 *
 * DREI FRAGEN, die die Seite beantwortet:
 *  1. Was kostet die Betriebsrente die GmbH — vor und nach Steuern? Der
 *     Beitrag ist Betriebsausgabe und mindert Koerperschaft- UND Gewerbesteuer.
 *  2. Was kaeme vom selben Geld beim Geschaeftsfuehrer an, wenn es als Gehalt
 *     oder als Gewinn ausgezahlt wuerde?
 *  3. Was bleibt daneben fuer die Basisrente? Mit einer Betriebsrente wird ihr
 *     Hoechstbetrag um den fiktiven Rentenbeitrag gekuerzt (§ 10 Abs. 3 S. 3
 *     Nr. 1 Buchst. b EStG) — der Fallstrick dieser Gruppe.
 *
 * DIE DURCHFUEHRUNGSWEGE, soweit gerechnet:
 *  - Direktversicherung: Beitraege bis 8 % der Beitragsbemessungsgrenze der
 *    Rentenversicherung steuerfrei (§ 3 Nr. 63 EStG); was darueber liegt, ist
 *    Arbeitslohn.
 *  - Unterstuetzungskasse (rueckgedeckt): Die Zuwendung ist kein Arbeitslohn,
 *    eine Grenze wie bei der Direktversicherung gibt es nicht; abziehbar nach
 *    § 4d EStG bei gleichbleibenden oder steigenden Beitraegen.
 * Die Pensionszusage (§ 6a EStG) rechnet das Modell nicht: Ihre Rueckstellung
 * haengt an einem versicherungsmathematischen Gutachten.
 *
 * NICHT ENTHALTEN: die Besteuerung und Verbeitragung der spaeteren Leistung.
 */

/** Messzahl der Gewerbesteuer (§ 11 Abs. 2 GewStG) */
export const GEWERBESTEUER_MESSZAHL = 0.035;

/**
 * Koerperschaftsteuersatz nach § 23 Abs. 1 KStG: 15 % bis einschliesslich
 * 2027, danach je Jahr ein Punkt weniger bis 10 % ab 2032 (Gesetz fuer ein
 * steuerliches Investitionssofortprogramm, BGBl. 2025 I Nr. 161).
 */
export function koerperschaftsteuersatz(jahr: number): number {
  if (jahr <= 2027) return 0.15;
  if (jahr >= 2032) return 0.10;
  return (15 - (jahr - 2027)) / 100;
}

export interface Unternehmenssteuer {
  koerperschaftsteuer: number;
  /** Solidaritaetszuschlag auf die Koerperschaftsteuer — ohne Freigrenze */
  soli: number;
  gewerbesteuer: number;
  gesamt: number;
}

/**
 * Die Steuersaetze einer GmbH auf ihren Gewinn. `hebesatz` in Prozent, wie
 * ihn die Gemeinde nennt (400 = 400 %). Die Gewerbesteuer ist selbst keine
 * Betriebsausgabe — die Saetze addieren sich deshalb einfach.
 */
export function unternehmenssteuer(hebesatz: number, jahr: number, p: LegalParameters): Unternehmenssteuer {
  const koerperschaftsteuer = koerperschaftsteuersatz(jahr);
  const soli = koerperschaftsteuer * p.soli.satz;
  const gewerbesteuer = GEWERBESTEUER_MESSZAHL * Math.max(0, hebesatz) / 100;
  return { koerperschaftsteuer, soli, gewerbesteuer, gesamt: koerperschaftsteuer + soli + gewerbesteuer };
}

export interface GfEingaben {
  /** Bruttogehalt des Geschaeftsfuehrers im Jahr, ohne die Betriebsrente */
  jahresbrutto: number;
  /** Beitrag zur Direktversicherung im Monat */
  beitragMonat: number;
  /**
   * Wer den Beitrag zur Direktversicherung traegt: die GmbH zusaetzlich zum
   * Gehalt, oder der Geschaeftsfuehrer aus seinem Gehalt (Entgeltumwandlung).
   */
  finanzierung: 'firma' | 'umwandlung';
  /** Zuwendung an die Unterstuetzungskasse im Monat — immer von der GmbH */
  ukasseMonat: number;
  privatVersichert: boolean;
  /** PKV-Praemie im Monat; bei freiwillig gesetzlich Versicherten ohne Bedeutung */
  pkvPraemieMonat: number;
  kinder: KinderStatus;
  /**
   * Die GmbH traegt die Haelfte der Kranken- und Pflegeversicherung, wie bei
   * Arbeitnehmern. Fuer den nicht versicherungspflichtigen Geschaeftsfuehrer
   * ist das eine Vereinbarung im Anstellungsvertrag, kein gesetzlicher
   * Anspruch — und der Zuschuss Arbeitslohn (§ 3 Nr. 62 EStG greift nicht).
   */
  kvZuschuss: boolean;
  /** Steuersatz der GmbH auf ihren Gewinn (Koerperschaftsteuer, Soli, Gewerbesteuer) */
  unternehmensSteuersatz: number;
  alter: number;
  /** Alter, ab dem die Versorgung laufen soll */
  rentenalter: number;
  /** Wertentwicklung der Vertraege nach Kosten, im Jahr */
  rendite: number;
  /** Beherrschender Gesellschafter: mehr als die Haelfte der Stimmen, oder gleichgerichtete Interessen */
  beherrschend: boolean;
}

export interface GfSteuerOptionen {
  verheiratet: boolean;
  bundesland: string;
  kirchensteuerpflichtig: boolean;
}

/** Ein Durchfuehrungsweg fuer sich. */
export interface GfTeil {
  beitragMonat: number;
  /** Was die GmbH dafuer zusaetzlich aufwendet — 0 bei einer Entgeltumwandlung */
  firmaAufwandMonat: number;
  firmaNettoMonat: number;
  /** Kapital zum Rentenalter aus diesem Weg */
  kapital: number;
}

/** Laesst sich eine Zusage der GmbH noch erdienen? */
export type Erdienbarkeit = 'erfuellt' | 'pruefen' | 'kritisch';

export interface GfErgebnis {
  jahr: number;
  /** § 3 Nr. 63 EStG: 8 % der Beitragsbemessungsgrenze, im Monat */
  rahmenSteuerfreiMonat: number;
  direkt: {
    beitragMonat: number;
    steuerfreiMonat: number;
    /** Der Teil ueber dem Rahmen — Arbeitslohn */
    steuerpflichtigMonat: number;
  };
  ukasseMonat: number;
  /** Was im Monat in die Versorgung fliesst */
  vorsorgeMonat: number;
  firma: {
    /** Was die GmbH zusaetzlich aufwendet; bei Entgeltumwandlung nur die Unterstuetzungskasse */
    aufwandMonat: number;
    betriebsausgabeJahr: number;
    steuerersparnisMonat: number;
    nettoMonat: number;
    /**
     * Die Kosten der Versorgung abzueglich dessen, was die GmbH am Anteil zur
     * Krankenversicherung spart, weil der Geschaeftsfuehrer privat versichert
     * ist (`kv.ersparnisNettoMonat`). Kann negativ werden.
     */
    nettoNachKvMonat: number;
  };
  /**
   * DER ANTEIL DER GMBH AN DER KRANKEN- UND PFLEGEVERSICHERUNG — und was sie
   * spart, weil der Geschaeftsfuehrer privat statt gesetzlich versichert ist.
   * Die Ersparnis entsteht durch die private Versicherung, nicht durch die
   * Betriebsrente; sie ist das Geld, aus dem sich die Betriebsrente bezahlen
   * laesst. Alles 0 ohne `kvZuschuss`.
   */
  kv: {
    /** Was die GmbH zur Versicherung beitraegt, Monat: die halbe Praemie, hoechstens der gesetzliche Anteil */
    anteilMonat: number;
    /** Was sie bei gesetzlicher Versicherung mit diesem Gehalt beitragen wuerde */
    anteilGesetzlichMonat: number;
    /** Die Differenz, vor Steuern */
    ersparnisMonat: number;
    /** Dieselbe Ersparnis nach Unternehmenssteuer — der Anteil waere Betriebsausgabe gewesen */
    ersparnisNettoMonat: number;
    /** Um so viel sinkt der Anteil durch eine Entgeltumwandlung (nur unter der Bemessungsgrenze) */
    wenigerDurchUmwandlungMonat: number;
  };
  gf: {
    nettoOhneMonat: number;
    nettoMitMonat: number;
    /** Worauf der Geschaeftsfuehrer netto verzichtet */
    nettoAufwandMonat: number;
    /** Bei Entgeltumwandlung: was er an Steuer (und Kassenbeitrag) spart */
    ersparnisMonat: number;
    /** Einkommensteuer auf den naechsten Euro, mit Soli und Kirchensteuer — ohne Kassenbeitraege */
    grenzsteuersatz: number;
  };
  /**
   * Derselbe Aufwand der GmbH vor Steuern, auf drei Wegen: in die
   * Betriebsrente, als Gehalt, als Gewinnausschuettung.
   */
  wege: {
    betragMonat: number;
    betriebsrenteMonat: number;
    gehaltNettoMonat: number;
    /** Nach Unternehmenssteuer — das, was ausgeschuettet werden kann */
    ausschuettungVorSteuerMonat: number;
    ausschuettungNettoMonat: number;
  };
  kapital: {
    jahre: number;
    eingezahlt: number;
    /** Kapital zum Rentenalter, vor Steuern und Abgaben im Alter */
    zumRentenalter: number;
  };
  /**
   * DIE BEIDEN WEGE NEBENEINANDER — Direktversicherung und
   * Unterstuetzungskasse je fuer sich: was hineinfliesst, was die GmbH dafuer
   * aufwendet und was daraus wird. Die Summen stehen in `firma` und `kapital`.
   */
  teile: { direkt: GfTeil; ukasse: GfTeil };
  /** Hoechstbeitrag fuer freiwillige Beitraege zur gesetzlichen Rentenversicherung, Monat */
  freiwilligeRenteMaxMonat: number;
  basisrente: {
    hoechstbetrag: number;
    /** Fiktiver Gesamtbeitrag zur Rentenversicherung, um den gekuerzt wird — 0 ohne Betriebsrente */
    kuerzung: number;
    /** Worauf der fiktive Beitrag gerechnet wird: das Gehalt, hoechstens die Beitragsbemessungsgrenze */
    kuerzungGrundlage: number;
    /** Der Satz dazu: Arbeitnehmer- und Arbeitgeberanteil zur Rentenversicherung zusammen */
    kuerzungSatz: number;
    rahmenJahr: number;
    /** Was der Rahmen ohne jede Betriebsrente waere */
    rahmenOhneBavJahr: number;
    /** Steuer, die der Geschaeftsfuehrer spart, wenn er den Rahmen ausschoepft */
    steuerersparnisJahr: number;
  };
  erdienbarkeit: {
    /** Nur Leistungen, die die GmbH zusagt, muessen erdient werden — eine Entgeltumwandlung nicht */
    noetig: boolean;
    jahreBisRente: number;
    stand: Erdienbarkeit;
  };
  hinweise: string[];
}

/**
 * Was ein Arbeitgeber fuer einen GESETZLICH Versicherten mit diesem Gehalt zur
 * Kranken- und Pflegeversicherung beitraegt, im Monat: die Haelfte von
 * allgemeinem Satz, durchschnittlichem Zusatzbeitrag und Pflegesatz, bis zur
 * Beitragsbemessungsgrenze. In Sachsen traegt der Arbeitgeber einen halben
 * Punkt weniger Pflegeversicherung. Zugleich der Hoechstbetrag fuer den
 * Zuschuss zu einer privaten Versicherung (§ 257 SGB V, § 61 SGB XI).
 */
export function arbeitgeberanteilGesetzlich(jahresbrutto: number, bundesland: string, p: LegalParameters): number {
  const bemessungMonat = Math.min(Math.max(0, jahresbrutto), p.bbgKvJahr) / 12;
  const sachsen = bundesland === 'Sachsen' ? p.pv.arbeitnehmerAnteilSachsenAufschlag : 0;
  return bemessungMonat * ((p.kv.allgemeinerSatz + p.kv.zusatzbeitrag) / 2 + p.pv.satz / 2 - sachsen);
}

/** Ab diesem Alter gilt eine Zusage an den beherrschenden Gesellschafter als nicht mehr erdienbar. */
export const ERDIENBAR_BIS_ALTER = 60;
/** So viele Jahre muessen zwischen Zusage und Rentenalter liegen. */
export const ERDIENBAR_JAHRE = 10;
/** Nicht beherrschend: so viele Jahre genuegen, wenn der Geschaeftsfuehrer dem Betrieb schon zwoelf Jahre angehoert. */
export const ERDIENBAR_JAHRE_LANGJAEHRIG = 3;

function erdienbarkeit(e: GfEingaben, jahreBisRente: number): Erdienbarkeit {
  if (jahreBisRente >= ERDIENBAR_JAHRE && (!e.beherrschend || e.alter < ERDIENBAR_BIS_ALTER)) return 'erfuellt';
  if (!e.beherrschend && jahreBisRente >= ERDIENBAR_JAHRE_LANGJAEHRIG) return 'pruefen';
  return 'kritisch';
}

export function gfVersorgung(e: GfEingaben, steuer: GfSteuerOptionen, p: LegalParameters): GfErgebnis {
  const brutto = Math.max(0, e.jahresbrutto);
  const beitrag = Math.max(0, e.beitragMonat);
  const ukasse = Math.max(0, e.ukasseMonat);
  const hinweise: string[] = [];

  /*
    `beamter` heisst im Rechenkern nichts weiter als „keine Renten- und
    Arbeitslosenversicherung, kein Arbeitgeberanteil zur Krankenversicherung,
    aber Arbeitslohn mit Arbeitnehmer-Pauschbetrag“ (erwerb/netto.ts) — genau
    die Lage des nicht versicherungspflichtigen Geschaeftsfuehrers.
  */
  const opt: ErwerbsOptionen = {
    ...steuer,
    kinder: e.kinder,
    beamter: true,
    privatVersichert: e.privatVersichert,
    pkvPraemieMonat: e.privatVersichert ? Math.max(0, e.pkvPraemieMonat) : 0,
  };
  const praemie = e.privatVersichert ? Math.max(0, e.pkvPraemieMonat) : 0;
  /** Der Anteil der GmbH an der Versicherung, im Monat — er haengt am beitragspflichtigen Gehalt. */
  const kvAnteil = (beitragsBrutto: number) => {
    if (!e.kvZuschuss) return 0;
    const gesetzlich = arbeitgeberanteilGesetzlich(beitragsBrutto, steuer.bundesland, p);
    return e.privatVersichert ? Math.min(praemie / 2, gesetzlich) : gesetzlich;
  };
  /*
    Der Zuschuss kommt als Arbeitslohn obendrauf: Der Geschaeftsfuehrer zahlt
    seine Versicherung weiter ganz selbst (so rechnet `beamter`) und bekommt
    den Anteil der GmbH ausgezahlt und versteuert. `beitragsBrutto`: das
    Gehalt, an dem der Zuschuss haengt — bei einer Entgeltumwandlung ein
    anderes als das steuerliche.
  */
  const netto = (steuerBrutto: number, beitragsBrutto = steuerBrutto) =>
    bruttoZuNetto(steuerBrutto + kvAnteil(beitragsBrutto) * 12, opt, p);
  const ohne = netto(brutto);
  /** Einkommensteuer mit Soli und Kirchensteuer auf ein zu versteuerndes Einkommen */
  const steuerAuf = (zve: number) => {
    const est = einkommensteuer(zve, steuer.verheiratet, p);
    const kist = steuer.kirchensteuerpflichtig ? est * kirchensteuersatz(steuer.bundesland) : 0;
    return est + solidaritaetszuschlag(est, steuer.verheiratet, p) + kist;
  };
  // Die Steuer auf die naechsten 1.000 € — ohne Kassenbeitraege, die bei Gehaeltern unter der Grenze dazukaemen.
  const grenzsteuersatz = (steuerAuf(ohne.zve + 1000) - steuerAuf(ohne.zve)) / 1000;

  const rahmen = (p.bbgRvJahr * STEUER_FREI_QUOTE) / 12;
  const steuerfrei = Math.min(beitrag, rahmen);
  const steuerpflichtig = beitrag - steuerfrei;

  let nettoMitJahr: number;
  if (e.finanzierung === 'firma') {
    // Der Teil ueber dem Rahmen ist Arbeitslohn, der in den Vertrag fliesst: Steuer ja, Auszahlung nein.
    nettoMitJahr = netto(brutto + steuerpflichtig * 12).jahresnetto - steuerpflichtig * 12;
  } else {
    /*
      ENTGELTUMWANDLUNG. Fuer die Steuer sinkt das Gehalt um den steuerfreien
      Teil. Fuer den Beitrag eines freiwillig gesetzlich Versicherten zaehlen
      dagegen nur 4 % der Beitragsbemessungsgrenze nicht mit — was darueber
      umgewandelt wird, bleibt beitragspflichtig. Bei Gehaeltern ueber der
      Grenze der Krankenversicherung aendert das nichts; darunter waere die
      Ersparnis sonst zu hoch gerechnet. Der hoehere Kassenbeitrag ist
      seinerseits abziehbar (zu 96 %, ohne den Anteil fuers Krankengeld).
    */
    const svFrei = Math.min(steuerfrei, (p.bbgRvJahr * SV_FREI_QUOTE) / 12);
    const beitragsBrutto = Math.max(0, brutto - svFrei * 12);
    const steuerlich = netto(Math.max(0, brutto - steuerfrei * 12), beitragsBrutto);
    const beitragsrechtlich = netto(beitragsBrutto);
    const mehrBeitrag = Math.max(0, beitragsrechtlich.sv - steuerlich.sv);
    nettoMitJahr = steuerlich.jahresnetto - mehrBeitrag * (1 - 0.96 * grenzsteuersatz) - steuerpflichtig * 12;
  }
  const nettoAufwandMonat = Math.max(0, (ohne.jahresnetto - nettoMitJahr) / 12);

  const aufwandMonat = (e.finanzierung === 'firma' ? beitrag : 0) + ukasse;
  const t = Math.min(1, Math.max(0, e.unternehmensSteuersatz));
  const steuerersparnisMonat = aufwandMonat * t;

  /*
    PRIVAT STATT GESETZLICH. Fuer einen gesetzlich Versicherten truege die
    GmbH die Haelfte des Beitrags bis zur Bemessungsgrenze; zur privaten
    Versicherung zahlt sie die halbe Praemie, hoechstens denselben Betrag.
    Die Differenz ist Aufwand, den sie nicht hat — nach Steuern weniger, weil
    er Betriebsausgabe gewesen waere.
  */
  const kvAnteilMonat = kvAnteil(brutto);
  const kvGesetzlichMonat = e.kvZuschuss ? arbeitgeberanteilGesetzlich(brutto, steuer.bundesland, p) : 0;
  const kvErsparnisMonat = Math.max(0, kvGesetzlichMonat - kvAnteilMonat);
  const kvErsparnisNettoMonat = kvErsparnisMonat * (1 - t);
  const kvNachUmwandlungMonat = e.finanzierung === 'umwandlung'
    ? kvAnteil(Math.max(0, brutto - Math.min(steuerfrei, (p.bbgRvJahr * SV_FREI_QUOTE) / 12) * 12))
    : kvAnteilMonat;

  /*
    DREI WEGE FUER DASSELBE GELD — gemessen am Gewinn der GmbH vor Steuern.
    Als Beitrag fliesst er ganz in den Vertrag. Als Gehalt kommt er nach
    Lohnsteuer an. Als Gewinn zahlt erst die GmbH ihre Steuern, dann der
    Gesellschafter Abgeltungsteuer auf das, was uebrig ist.
  */
  const wegBetrag = aufwandMonat > 0 ? aufwandMonat : beitrag;
  const gehaltNettoMonat = (netto(brutto + wegBetrag * 12).jahresnetto - ohne.jahresnetto) / 12;
  const ausschuettungVorSteuerMonat = wegBetrag * (1 - t);
  const ausschuettungNettoMonat = ausschuettungVorSteuerMonat
    - abgeltungsteuer(ausschuettungVorSteuerMonat * 12, steuer, p).steuer / 12;

  const jahreBisRente = Math.max(0, Math.round(e.rentenalter - e.alter));
  const vorsorgeMonat = beitrag + ukasse;
  const monat = Math.pow(1 + e.rendite, 1 / 12) - 1;
  const monate = jahreBisRente * 12;
  const endwertFaktor = Math.abs(monat) < 1e-10 ? monate : (Math.pow(1 + monat, monate) - 1) / monat;
  const zumRentenalter = vorsorgeMonat * endwertFaktor;
  const teil = (beitragMonat: number, firmaAufwandMonat: number): GfTeil => ({
    beitragMonat,
    firmaAufwandMonat,
    firmaNettoMonat: firmaAufwandMonat * (1 - t),
    kapital: beitragMonat * endwertFaktor,
  });

  /*
    BASISRENTE. Wer nicht rentenversicherungspflichtig ist und eine
    Anwartschaft auf betriebliche Altersversorgung hat, dem wird der
    Hoechstbetrag um den Beitrag gekuerzt, den er als Pflichtversicherter
    zusammen mit dem Arbeitgeber gezahlt haette — gleich, wer die
    Betriebsrente bezahlt. Ohne Betriebsrente bleibt der volle Rahmen.
  */
  const hoechstbetrag = p.hoechstbetragAltersvorsorge * (steuer.verheiratet ? 2 : 1);
  const kuerzungGrundlage = Math.min(brutto, p.bbgRvJahr);
  const kuerzung = vorsorgeMonat > 0 ? p.rvSatzGesamt * kuerzungGrundlage : 0;
  const rahmenJahr = Math.max(0, hoechstbetrag - kuerzung);
  const steuerersparnisBasis = steuerAuf(ohne.zve) - steuerAuf(Math.max(0, ohne.zve - rahmenJahr));

  const zusageDerFirma = aufwandMonat > 0;
  const stand = erdienbarkeit(e, jahreBisRente);

  if (steuerpflichtig > 0.005) {
    hinweise.push(
      `Steuerfrei sind Beiträge zur Direktversicherung bis ${Math.round(rahmen)} € im Monat (8 % der Beitragsbemessungsgrenze). `
      + 'Was darüber liegt, ist Arbeitslohn — für höhere Beträge eignet sich die Unterstützungskasse.',
    );
  }
  if (zusageDerFirma && stand === 'kritisch') {
    hinweise.push(
      e.beherrschend
        ? `Eine Zusage der GmbH an den beherrschenden Gesellschafter muss sich erdienen lassen: mindestens ${ERDIENBAR_JAHRE} Jahre bis zum Rentenalter `
          + `und erteilt vor dem ${ERDIENBAR_BIS_ALTER}. Geburtstag. Hier sind es ${jahreBisRente} Jahre im Alter von ${e.alter} — die Beiträge gelten sonst als verdeckte Gewinnausschüttung. `
          + 'Eine Entgeltumwandlung ist davon nicht betroffen.'
        : `Bis zum Rentenalter sind es nur ${jahreBisRente} Jahre. Eine Zusage der GmbH lässt sich in dieser Zeit nicht mehr erdienen; eine Entgeltumwandlung bleibt möglich.`,
    );
  }
  if (zusageDerFirma && stand === 'pruefen') {
    hinweise.push(
      `Bis zum Rentenalter sind es ${jahreBisRente} Jahre. Das genügt für eine Zusage der GmbH nur, wenn der Geschäftsführer dem Betrieb dann mindestens zwölf Jahre angehört.`,
    );
  }
  if (kuerzung > 0 && rahmenJahr < hoechstbetrag) {
    hinweise.push(
      'Mit einer Betriebsrente sinkt der Höchstbetrag für die Basisrente — nicht um die Betriebsrente selbst, sondern um den Beitrag, '
      + 'den ein Pflichtversicherter mit seinem Arbeitgeber in die Rentenversicherung zahlt. Das gilt ab dem ersten Euro Betriebsrente.',
    );
  }

  return {
    jahr: p.jahr,
    rahmenSteuerfreiMonat: rahmen,
    direkt: { beitragMonat: beitrag, steuerfreiMonat: steuerfrei, steuerpflichtigMonat: steuerpflichtig },
    ukasseMonat: ukasse,
    vorsorgeMonat,
    firma: {
      aufwandMonat,
      betriebsausgabeJahr: aufwandMonat * 12,
      steuerersparnisMonat,
      nettoMonat: aufwandMonat - steuerersparnisMonat,
      nettoNachKvMonat: aufwandMonat - steuerersparnisMonat - kvErsparnisNettoMonat,
    },
    kv: {
      anteilMonat: kvAnteilMonat,
      anteilGesetzlichMonat: kvGesetzlichMonat,
      ersparnisMonat: kvErsparnisMonat,
      ersparnisNettoMonat: kvErsparnisNettoMonat,
      wenigerDurchUmwandlungMonat: Math.max(0, kvAnteilMonat - kvNachUmwandlungMonat),
    },
    gf: {
      nettoOhneMonat: ohne.jahresnetto / 12,
      nettoMitMonat: nettoMitJahr / 12,
      nettoAufwandMonat,
      ersparnisMonat: e.finanzierung === 'umwandlung' ? Math.max(0, beitrag - nettoAufwandMonat) : 0,
      grenzsteuersatz,
    },
    wege: {
      betragMonat: wegBetrag,
      betriebsrenteMonat: wegBetrag,
      gehaltNettoMonat,
      ausschuettungVorSteuerMonat,
      ausschuettungNettoMonat,
    },
    kapital: { jahre: jahreBisRente, eingezahlt: vorsorgeMonat * monate, zumRentenalter },
    teile: {
      direkt: teil(beitrag, e.finanzierung === 'firma' ? beitrag : 0),
      ukasse: teil(ukasse, ukasse),
    },
    freiwilligeRenteMaxMonat: (p.rvSatzGesamt * p.bbgRvJahr) / 12,
    basisrente: {
      hoechstbetrag,
      kuerzung,
      kuerzungGrundlage,
      kuerzungSatz: p.rvSatzGesamt,
      rahmenJahr,
      rahmenOhneBavJahr: hoechstbetrag,
      steuerersparnisJahr: steuerersparnisBasis,
    },
    erdienbarkeit: { noetig: zusageDerFirma, jahreBisRente, stand },
    hinweise,
  };
}
