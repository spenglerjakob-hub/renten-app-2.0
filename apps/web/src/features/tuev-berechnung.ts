import {
  vertragsTuev, renteOderKapital, tuevTeilKennzahlen, erwerbsBasisHeute, parameterFuer, parseDatum, pkvImJahr,
  versorgungsluecke, projiziere, kenntKapitalwahl, nurPerson, grenzsteuersatz, grenzLohnsteuersatz, SV_FREI_QUOTE, euroText,
  kinderpoliceAuszahlung, kinderRentenbeginn, beitragBisVorschlag, istKinderpolice,
  type Steuerklasse, type Jahreszeile, type TuevErgebnis, type RenteOderKapital, type Vertrag,
  type TuevAnnahmen, type VersichertePerson, type Datum, type Kennzahlen,
  type ProjektionsErgebnis, type Szenario, type TuevKontext,
  type LegalParameters, type FoerderKontext, type ErwerbsPersonHeute, type BavVorbelegung, type LoesungsOptionen,
} from '@renten/engine';
import type { SzenarioParsed } from '../store/szenario';
import { SIE, woerter, type AnspracheWoerter } from '../lib/ansprache';

/**
 * Die Vertrags-TUEV-Rechnung, herausgeloest aus der Oberflaeche.
 *
 * Sie stand bis dahin mitten im JSX von VertragsTuev.tsx. Fuer das gedruckte
 * Gutachten wird dieselbe Rechnung ein zweites Mal gebraucht — sie dort
 * nachzubauen hiesse, zwei Fassungen derselben Rechnung zu pflegen, und die
 * laufen auseinander. Deshalb: eine Funktion, zwei Aufrufer.
 */

export interface TuevPosition {
  vertrag: Vertrag;
  ergebnis: TuevErgebnis;
  vergleich: RenteOderKapital | null;
  /** Wird der Vertrag als Kapital ausgezahlt statt als Rente? */
  istKapital: boolean;
  alterBeiRentenbeginn: number;
  rentenbeginnJahr: number;
  /**
   * BEIDE Auszahlungswege desselben Vertrags, sobald beide Betraege erfasst
   * sind: die laufende Rente des Anbieters und seine Kapitalalternative.
   *
   * Jeder Weg ist eine VOLLSTAENDIGE Vertrags-TUEV-Rechnung — Netto-Hebel,
   * Rendite, echter Gewinn. Frueher waren das zwei Vertragsarten, und man
   * musste sich beim Anlegen entscheiden; verglichen werden konnte nie.
   */
  wege: {
    rente: TuevErgebnis;
    kapital: TuevErgebnis;
    /** Ab welchem Alter die Rente das Kapital ueberholt */
    breakEven: RenteOderKapital;
  } | null;
  /**
   * KINDERPOLICE: Der Kunde zahlt, ausgezahlt wird an ein Kind oder Enkel.
   * Fehlt bei allen anderen Vertraegen. Rentenbeginn und Alter oben sind
   * dann die DES KINDES.
   */
  kind?: KinderpoliceAngaben;
  /**
   * BISHER UND KUENFTIG GETRENNT — sobald am Eintrag steht, was der Vertrag
   * beitragsfrei leistet. Fehlt sonst.
   */
  beitragsfrei?: TuevBeitragsfrei;
  /**
   * BEITRAGSFREI STELLEN UND NEU ABSCHLIESSEN — der neue Vertrag des
   * Eintrags, gegen die Weiterzahlung gestellt. Fehlt ohne `beitragsfrei`
   * oder solange dem neuen Vertrag Beitrag oder Rente fehlen.
   */
  wechsel?: TuevWechsel;
}

/** Der Vertrag, als floesse ab heute kein Beitrag mehr — und was das fuer beide Teile der Zahlungsreihe heisst. */
export interface TuevBeitragsfrei {
  /**
   * Als was die beitragsfreie Leistung eingetragen ist: als Rente, wenn am
   * Vertrag eine Rente steht, sonst als Kapital. Das ist die ANGABE — gerechnet
   * wird der Auszahlungsweg, den der Vertrag gewaehlt hat (`istKapital`).
   */
  art: 'rente' | 'kapital';
  /** Die beitragsfreie Leistung, brutto: im Monat (Rente) oder einmalig (Kapital) — hoechstens die volle */
  brutto: number;
  /** Netto nach Steuer und Krankenversicherung, aus der Projektion mit dem verkleinerten Vertrag */
  nettoRenteMonat: number;
  nettoKapital: number;
  /** Das bis heute Eingezahlte gegen die beitragsfreie Leistung */
  bisher: Kennzahlen;
  /** Was noch eingezahlt wird gegen das, was der Vertrag dadurch MEHR leistet */
  kuenftig: Kennzahlen;
  /** Netto-Aufwand im Monat im ersten vollen Jahr nach heute — was die Weiterzahlung kostet */
  aufwandMonat: number;
}

type NeuerVertrag = NonNullable<SzenarioParsed['tuev'][number]['neuerVertrag']>;

export interface TuevWechsel {
  angaben: NeuerVertrag;
  /** Der neue Vertrag durch den Vertrags-TUEV — neben dem beitragsfreien alten, mit derselben Lebenserwartung */
  neu: TuevErgebnis;
  /**
   * Was im Ruhestand netto im Monat ankommt, je Weg: die volle Rente des
   * alten Vertrags gegen seine beitragsfreie plus die des neuen. Null, wenn
   * der alte Vertrag Kapital auszahlt — dann vergleichen sich nur die Summen.
   */
  nettoRenteMonat: { weiterzahlen: number; neu: number } | null;
  /**
   * Welcher Weg das KUENFTIGE Geld besser verzinst. Gemessen an der
   * Nettorendite, weil die Beitraege beider Wege verschieden sein koennen;
   * unter 0,05 Prozentpunkten Abstand gilt es als gleich.
   */
  besser: 'weiterzahlen' | 'neu' | 'gleich';
}

/**
 * Laesst sich fuer diesen Vertrag eine beitragsfreie Leistung eintragen, und
 * als was? Nur fuer Vertraege, an denen die Leistung als Betrag steht —
 * Rente oder Kapital laut Versicherer. Depot und Altersvorsorgedepot rechnen
 * ihr Kapital selbst; eine Kinderpolice ruht ohnehin nach Plan.
 */
export function beitragsfreiArt(v: Vertrag): 'rente' | 'kapital' | null {
  if (istKinderpolice(v)) return null;
  if (!['basis', 'bav', 'bavUkasse', 'riester', 'prvRente'].includes(v.typ)) return null;
  if (v.brutto > 0) return 'rente';
  return (v.kapitalAlternative ?? 0) > 0 ? 'kapital' : null;
}

/** Laesst sich der neue Vertrag rechnen? Ein Beitrag (bei der bAV genuegt der Arbeitgeber) und eine Rente. */
export const neuerVertragRechenbar = (n: NeuerVertrag | undefined): n is NeuerVertrag =>
  n !== undefined && n.renteMonat > 0 && n.beitragMonat + (n.loesung === 'bav' ? n.agZuschussMonat : 0) > 0;

/** Als welche Loesung ein bestehender Vertrag neu abgeschlossen wuerde — die Vorbelegung des neuen Vertrags. */
export const loesungWie = (typ: Vertrag['typ']): NeuerVertrag['loesung'] => (
  typ === 'basis' ? 'basis' : typ.startsWith('bav') ? 'bav' : typ === 'riester' || typ === 'avd' ? 'avd' : 'privat'
);

/** Was eine Kinderpolice ueber die versicherte Person weiss — fuer Bildschirm und Druck. */
export interface KinderpoliceAngaben {
  /** Vorname des Kindes; leer, solange nichts eingetragen ist */
  vorname: string;
  /** false, solange Geburtsdatum oder Rentenbeginn nicht lesbar sind — dann ist nur die Einzahlseite gerechnet */
  vollstaendig: boolean;
  rentenbeginn: Datum | null;
  alterBeiRentenbeginn: number;
  /** Letzter Beitragsmonat; null, solange das Geburtsdatum fehlt und nichts eingetragen ist */
  beitragBis: Datum | null;
  /** true, wenn „Beiträge bis“ der Vorschlag ist (18. Geburtstag) und nicht eingetragen */
  beitragBisVorgeschlagen: boolean;
  /** Jahre ohne Beitrag zwischen dem letzten Beitrag und dem Rentenbeginn */
  ruhezeitJahre: number;
  ertragsanteil: number;
  steuersatz: number;
  /** Kapitalauszahlung: nur der halbe Ertrag ist steuerpflichtig (12/62) */
  halbeinkuenfte: boolean;
  /** Preisniveau zum Rentenbeginn gegenueber heute — Netto geteilt durch ihn ist Netto in heutigem Geld */
  kaufkraftfaktor: number;
}

/** „bei Lena“ — oder „beim Kind“, solange kein Name eingetragen ist. */
export const beiKind = (k: Pick<KinderpoliceAngaben, 'vorname'>) => (k.vorname.trim() ? `bei ${k.vorname.trim()}` : 'beim Kind');
/** „Lena“ — oder „das Kind“. */
export const kindName = (k: Pick<KinderpoliceAngaben, 'vorname'>) => k.vorname.trim() || 'das Kind';
/** Fuer Beschriftungen: „Steuersatz Lena“ — oder „Steuersatz des Kindes“. */
export const desKindes = (k: Pick<KinderpoliceAngaben, 'vorname'>) => k.vorname.trim() || 'des Kindes';

/**
 * Bemessungsgrundlage: das tatsaechliche Bruttogehalt und das zvE.
 *
 * BEFUND: Hier stand eine EIGENE, verkuerzte Fassung der Einkommens-
 * ableitung — `betrag × auszahlungen` durch `bruttoZuNetto`. Sie war an vier
 * Stellen falsch, und alle vier trafen das zu versteuernde Einkommen, mit dem
 * der TUEV die Foerderung misst:
 *
 *  - ein eingegebenes NETTO ging als Brutto durch (die Vorbelegung der
 *    Eingabemaske, also der Regelfall),
 *  - eine BESOLDUNG ergab null, weil dort `betrag` gar nicht gefuellt ist,
 *  - das ZWEITE EINKOMMEN fehlte ganz, waehrend `verheiratet` den
 *    Splittingtarif ausloeste,
 *  - ein gemeinsames Haushaltseinkommen lief als EINE Person, womit
 *    Beitragsbemessungsgrenzen und Pauschbetraege nur einmal griffen.
 *
 * Gemessen an einem Steuerblatt der AXA (Basisrente, 3.600 EUR im Jahr,
 * verheiratet): 217 EUR Nettoaufwand im Monat statt 171 EUR. Die
 * Steuerrechnung selbst traf das Blatt dabei auf den Cent.
 *
 * Gerechnet wird deshalb mit `erwerbsBasisHeute` — derselben Funktion, die
 * auch die Zeitachse benutzt. Eine zweite Fassung derselben Ableitung laeuft
 * frueher oder spaeter auseinander; diese hier hatte es getan.
 */
export function tuevBasis(szenario: SzenarioParsed): {
  p: LegalParameters; jahresbrutto: number; zve: number; monatsbrutto: number;
  /**
   * Das geschaetzte Netto des Haushalts — fuer den Einkommensblock im TUEV.
   *
   * Es kommt aus derselben Rechnung wie das Brutto und ist damit in beide
   * Richtungen belastbar: Wer Brutto eintraegt, sieht hier sein Netto; wer
   * Netto eintraegt, sieht oben das Brutto, das `nettoZuBrutto` dazu
   * ermittelt hat. Beides ist dieselbe Funktion, einmal vorwaerts und einmal
   * rueckwaerts — die Zahlen koennen deshalb nicht auseinanderlaufen.
   */
  jahresnetto: number;
  jePerson: ErwerbsPersonHeute[];
} {
  const jahr = new Date().getFullYear();
  const p = parameterFuer(jahr, {
    indexRate: szenario.annahmen.tarifIndex,
    // Der individuelle Zusatzbeitrag wirkt auch hier: Der TUEV misst die
    // Ersparnis einer Entgeltumwandlung an genau diesen Saetzen.
    zusatzbeitrag: szenario.haushalt.zusatzbeitrag,
  });
  const b = erwerbsBasisHeute(szenario, p, jahr);
  return {
    p,
    jahresbrutto: b.jahresbrutto,
    zve: b.zve,
    monatsbrutto: b.jahresbrutto / 12,
    jahresnetto: b.haushalt.jahresnetto,
    jePerson: b.jePerson,
  };
}

/**
 * Die Erwerbslage EINER Person — fuer die Groessen, die am Vertragsinhaber
 * haengen und nicht am Haushalt.
 *
 * Das zvE ist eine Haushaltsgroesse (Splitting), Brutto und Erwerbsart sind
 * es nicht: Wieviel Entgeltumwandlung sozialabgabenfrei bleibt und wieviel
 * vom Hoechstbetrag des § 10 Abs. 3 EStG schon belegt ist, entscheidet sich
 * an der Person, der der Vertrag gehoert. Vorher galten fuer JEDEN Vertrag
 * die Angaben von Person A — auch fuer einen, der Person B gehoert.
 *
 * Faellt die Person aus (kein Geburtsdatum), bleibt Person A die Vorgabe;
 * dieselbe Regel, nach der die Zeitachse Vertraege ohne auffindbaren Inhaber
 * zuordnet.
 */
function erwerbVon(
  basis: ReturnType<typeof tuevBasis>,
  inhaber: string,
): ErwerbsPersonHeute | undefined {
  return basis.jePerson.find((x) => x.id === inhaber) ?? basis.jePerson[0];
}

/**
 * Privat krankenversichert IN DER ERWERBSPHASE.
 *
 * Der Vertrags-TUEV rechnet mit dem heutigen Netto und dem heutigen
 * Grenzsteuersatz — massgeblich ist deshalb die Erwerbsphase, nicht der
 * Ruhestand. Dieselbe Ableitung wie in der Zeitachse: bei Selbststaendigen
 * eine eigene Angabe, sonst aus dem Ruhestandsstatus.
 */
function privatImErwerb(szenario: SzenarioParsed): boolean {
  return szenario.einkommenHeute.modus === 'selbststaendig'
    ? szenario.haushalt.kvErwerb === 'pkv'
    : szenario.haushalt.kvStatus === 'pkv';
}

/** Alter von Person A heute — steuert den Praemienverlauf. */
function alterHeuteA(szenario: SzenarioParsed): number {
  const geburt = parseDatum(szenario.personen[0]?.geburtsdatum ?? '');
  return geburt ? new Date().getFullYear() - geburt.jahr : 40;
}

/** Ein Jahr aus einem Datumsfeld, egal ob TT.MM.JJJJ oder JJJJ-MM-TT. */
function jahrAus(datum: string, ersatz: number): number {
  return parseDatum(datum)?.jahr ?? ersatz;
}

/**
 * Die Auszahlseite eines Vertrags im GEGENTEILIGEN Weg.
 *
 * Die Zeitachse rechnet immer nur den gewaehlten Weg — den anderen gibt es
 * dort nicht. Statt ihn hier ein zweites Mal nachzubauen, wird die Projektion
 * mit umgestellter Strategie noch einmal gerechnet: dieselbe Funktion,
 * dieselben Regeln, kein Auseinanderlaufen. Das kostet wenige Millisekunden
 * und nur dann, wenn beide Betraege ueberhaupt erfasst sind.
 */
/** Durchfuehrungswege des § 3 Nr. 63 EStG: Direktversicherung, Pensionskasse, Pensionsfonds. */
const bav63 = (v: Vertrag) => v.typ.startsWith('bav') && v.typ !== 'bavUkasse';

/**
 * Was die UEBRIGEN bAV-Vertraege derselben Person von den Freigrenzen
 * belegen — heutige Beitraege, als Jahreswerte.
 *
 * Die Grenzen gelten je Person, nicht je Vertrag. Angerechnet werden zuerst
 * alle Arbeitgeberbeitraege, danach die Entgeltumwandlungen in der
 * Reihenfolge, in der die Vertraege erfasst sind.
 */
export function bavVorbelegung(szenario: SzenarioParsed, v: Vertrag): BavVorbelegung {
  const b: BavVorbelegung = { agAndereJahr: 0, agFruehereJahr: 0, eigenFruehereJahr: 0, eigenUkasseFruehereJahr: 0 };
  const eigene = szenario.vertraege.filter((x) => x.typ.startsWith('bav') && x.inhaber === v.inhaber);
  const position = eigene.findIndex((x) => x.id === v.id);
  eigene.forEach((x, i) => {
    if (x.id === v.id) return;
    const t = szenario.tuev.find((y) => y.vertragId === x.id);
    if (!t || t.beitragMonat <= 0) return;
    const ag = Math.min(Math.max(0, t.agZuschussMonat), t.beitragMonat) * 12;
    const eigen = t.beitragMonat * 12 - ag;
    const davor = i < position;
    if (bav63(x)) {
      b.agAndereJahr += ag;
      if (davor) { b.agFruehereJahr += ag; b.eigenFruehereJahr += eigen; }
    } else if (davor) {
      b.eigenUkasseFruehereJahr += eigen;
    }
  });
  return b;
}

function andererWeg(
  szenario: SzenarioParsed,
  v: Vertrag,
  strategie: Vertrag['strategie'],
): { posten: Jahreszeile['posten'][number] | undefined; einmal: ProjektionsErgebnis['kapitalauszahlungen'][number] | undefined } {
  return mitVertrag(szenario, { ...v, strategie });
}

/** Die Auszahlseite eines Vertrags, wenn er SO im Szenario stuende — dieselbe Projektion, ein geaenderter Vertrag. */
function mitVertrag(
  szenario: SzenarioParsed,
  ersatz: Vertrag,
): { posten: Jahreszeile['posten'][number] | undefined; einmal: ProjektionsErgebnis['kapitalauszahlungen'][number] | undefined } {
  const v = ersatz;
  const klon: Szenario = {
    ...szenario,
    vertraege: szenario.vertraege.map((x) => (x.id === v.id ? ersatz : x)),
  };
  const e = projiziere(klon);
  const zeile = e.zeilen.find((z) => z.jahr === e.ruhestandsjahr);
  return {
    posten: zeile?.posten.find((x) => x.id === v.id),
    einmal: e.kapitalauszahlungen.find((x) => x.vertragId === v.id),
  };
}

/**
 * Der Teil des TUEV-Kontexts, der nicht am Vertrag haengt: Gehalt, zvE,
 * Krankenversicherung und GRV-Beitrag des Inhabers. Geteilt von den
 * Vertraegen und den Angeboten des Loesungsvergleichs.
 */
function stammKontext(
  szenario: SzenarioParsed,
  basis: ReturnType<typeof tuevBasis>,
  erwerb: ErwerbsPersonHeute | undefined,
): Pick<TuevKontext, 'jahresbrutto' | 'zveHeute' | 'beamter' | 'privatVersichert' | 'pkvPraemieMonat'
  | 'selbststaendig' | 'grvBeitragJahr' | 'ansprache'> {
  return {
    // Der Rechner spricht den Kunden per Du an — auch in den Hinweisen des Rechenkerns.
    ansprache: 'du',
    /*
      DAS zvE KOMMT VOM HAUSHALT, BRUTTO UND ERWERBSART VOM INHABER.
      Die Einkommensteuer wird bei Verheirateten gemeinsam veranlagt —
      dafuer zaehlt das zusammengerechnete zvE. Wieviel Entgeltumwandlung
      beitragsfrei bleibt und wieviel vom Hoechstbetrag des § 10 Abs. 3
      EStG belegt ist, entscheidet sich dagegen an der Person, der der
      Vertrag gehoert. Vorher galten beide Male die Angaben von Person A.
    */
    jahresbrutto: erwerb?.brutto ?? basis.jahresbrutto,
    zveHeute: basis.zve,
    beamter: erwerb?.beamter ?? false,
    /*
      Ohne diese beiden Angaben rechnete der TUEV jedem Nicht-Beamten den
      KV/PV-Anteil als Ersparnis an — bei einem privat Versicherten das
      Doppelte des Richtigen. Die Praemie ist Bezugsgroesse fuer den
      Arbeitgeberzuschuss, der mit dem umgewandelten Entgelt sinkt; ohne
      Entlastungstarif, denn der Zuschuss haengt an der Praemie.
    */
    privatVersichert: privatImErwerb(szenario),
    pkvPraemieMonat: privatImErwerb(szenario)
      ? pkvImJahr(szenario.haushalt.pkv, alterHeuteA(szenario), 0).praemieMonat
      : 0,
    /*
      Der GRV-Beitrag entscheidet ueber den freien Hoechstbetrag des
      § 10 Abs. 3 EStG — und damit darueber, wie viel von einer Basisrente
      absetzbar ist. Ohne diese Angabe unterstellte der TUEV jedem den
      fiktiven Arbeitnehmer- UND Arbeitgeberanteil.
    */
    selbststaendig: erwerb?.selbststaendig ?? false,
    grvBeitragJahr: erwerb?.grvBeitragJahr ?? 0,
  };
}

/**
 * Die Annahmen des Vertrags-TUEV aus einem Eintrag der Pruefliste — EINE
 * Ableitung fuer eigene Vertraege und Kinderpolicen.
 */
function annahmenAus(
  szenario: SzenarioParsed,
  t: SzenarioParsed['tuev'][number],
  v: Vertrag,
  beitragBis: Datum | null,
  /**
   * Der Stichtag „heute" — fuer eigene Vertraege. Die Kinderpolice rechnet
   * ohne: Sie hat ihren eigenen Plan (Beitraege bis 18, danach Ruhezeit).
   */
  stand?: { jahr: number; monat: number },
): TuevAnnahmen {
  return {
    beitragMonat: t.beitragMonat,
    dynamik: t.dynamik,
    ...(stand ? { stand } : {}),
    ...(stand && (t.anfangsbeitragMonat ?? 0) > 0 ? { anfangsbeitragMonat: t.anfangsbeitragMonat } : {}),
    agZuschussMonat: t.agZuschussMonat,
    kinder: t.kinder,
    beginnJahr: parseDatum(t.beginnDatum)?.jahr ?? t.beginnJahr,
    // Der Monat aus dem genauen Datum; ohne Datum (aeltere Szenarien) Januar.
    beginnMonat: parseDatum(t.beginnDatum)?.monat ?? 1,
    fruehereBeitraege: t.fruehereBeitraege.flatMap((st) => {
      const bis = parseDatum(st.bis);
      return bis
        ? [{ bisJahr: bis.jahr, bisMonat: bis.monat, beitragMonat: st.beitragMonat, agZuschussMonat: st.agZuschussMonat }]
        : [];
    }),
    ...(beitragBis ? { beitragBis: { jahr: beitragBis.jahr, monat: beitragBis.monat } } : {}),
    lebenserwartung: t.lebenserwartung,
    bavVorbelegung: v.typ.startsWith('bav') ? bavVorbelegung(szenario, v) : undefined,
  };
}

/** Die Auszahlseite des TUEV-Kontexts. */
type Auszahlseite = Pick<TuevKontext,
  'bruttoRenteMonat' | 'kvPvMonat' | 'steuerMonat' | 'nettoRenteMonat'
  | 'bruttoKapital' | 'steuerKapital' | 'kvPvKapital' | 'nettoKapital'>;

const KEINE_AUSZAHLUNG: Auszahlseite = {
  bruttoRenteMonat: 0, kvPvMonat: 0, steuerMonat: 0, nettoRenteMonat: 0,
  bruttoKapital: 0, steuerKapital: 0, kvPvKapital: 0, nettoKapital: 0,
};

/**
 * DIE KINDERPOLICE IM VERTRAGS-TUEV. Die Zeitachse kennt sie nicht (sie
 * zaehlt nicht zur eigenen Rente) — die Auszahlseite kommt deshalb aus
 * `kinderpoliceAuszahlung`: Rente und Kapital laut Angebot, versteuert beim
 * Kind. Zweistufig, weil der Ertrag einer Kapitalauszahlung an der
 * Beitragssumme haengt: erst die Einzahlseite, dann die Auszahlung.
 */
function kinderpolicePosition(
  szenario: SzenarioParsed,
  basis: ReturnType<typeof tuevBasis>,
  t: SzenarioParsed['tuev'][number],
  v: Vertrag,
  vp: VersichertePerson,
  jetzt: number,
): TuevPosition {
  const rentenbeginn = kinderRentenbeginn(vp);
  const eingetragen = parseDatum(t.beitragBis);
  const beitragBis = eingetragen ?? parseDatum(beitragBisVorschlag(vp.geburtsdatum));
  const annahmen = annahmenAus(szenario, t, v, beitragBis);
  const kontext = {
    ...stammKontext(szenario, basis, erwerbVon(basis, v.inhaber)),
    // Ohne lesbares Datum ein Platzhalter weit in der Zukunft — gezeigt wird dann nur die Einzahlseite.
    rentenbeginnJahr: rentenbeginn?.jahr ?? jetzt + 60,
    alterBeiRentenbeginn: 67,
  };
  const einzahlung = vertragsTuev(v, annahmen, { ...kontext, ...KEINE_AUSZAHLUNG }, szenario, basis.p);
  const aus = kinderpoliceAuszahlung({
    versichertePerson: vp,
    bruttoRenteMonat: v.brutto,
    bruttoKapital: v.kapitalAlternative ?? 0,
    beitragssumme: einzahlung.summeEinzahlung,
    vertragsbeginnJahr: annahmen.beginnJahr,
    altvertrag: v.altvertrag,
  });

  const kind: KinderpoliceAngaben = {
    vorname: vp.vorname,
    vollstaendig: aus !== null,
    rentenbeginn,
    alterBeiRentenbeginn: aus?.alterBeiRentenbeginn ?? 0,
    beitragBis,
    beitragBisVorgeschlagen: !eingetragen && beitragBis !== null,
    ruhezeitJahre: rentenbeginn && beitragBis
      ? Math.max(0, Math.round(((rentenbeginn.jahr * 12 + rentenbeginn.monat) - (beitragBis.jahr * 12 + beitragBis.monat) - 1) / 12))
      : 0,
    ertragsanteil: aus?.ertragsanteil ?? 0,
    steuersatz: aus?.steuersatz ?? vp.steuersatzImAlter,
    halbeinkuenfte: aus?.halbeinkuenfte ?? false,
    kaufkraftfaktor: rentenbeginn ? Math.pow(1 + szenario.annahmen.inflation, Math.max(0, rentenbeginn.jahr - jetzt)) : 1,
  };
  if (!aus) {
    return {
      vertrag: v, ergebnis: einzahlung, vergleich: null, istKapital: false,
      alterBeiRentenbeginn: 0, rentenbeginnJahr: rentenbeginn?.jahr ?? 0, wege: null, kind,
    };
  }

  const kontextKind = { ...kontext, alterBeiRentenbeginn: aus.alterBeiRentenbeginn };
  const renteSeite: Auszahlseite = {
    ...KEINE_AUSZAHLUNG,
    bruttoRenteMonat: aus.bruttoRenteMonat, steuerMonat: aus.steuerMonat, nettoRenteMonat: aus.nettoRenteMonat,
  };
  const kapitalSeite: Auszahlseite = {
    ...KEINE_AUSZAHLUNG,
    bruttoKapital: aus.bruttoKapital, steuerKapital: aus.steuerKapital, nettoKapital: aus.nettoKapital,
  };
  // Nur Rente oder Kapital — Entnahmeplaner und Verrentung gibt es fuer die Kinderpolice nicht.
  const istKapital = v.strategie === 'kapital' || (v.brutto <= 0 && aus.bruttoKapital > 0);
  const rechne = (vertrag: Vertrag, seite: Auszahlseite) =>
    vertragsTuev(vertrag, annahmen, { ...kontextKind, ...seite }, szenario, basis.p);
  const ergebnis = rechne(v, istKapital ? kapitalSeite : renteSeite);

  const beide = v.brutto > 0 && aus.bruttoKapital > 0;
  const wege: TuevPosition['wege'] = beide
    ? {
      rente: rechne({ ...v, strategie: 'rente' }, renteSeite),
      kapital: rechne({ ...v, strategie: 'kapital' }, kapitalSeite),
      breakEven: renteOderKapital(aus.nettoRenteMonat, aus.nettoKapital, aus.alterBeiRentenbeginn),
    }
    : null;

  return {
    vertrag: v, ergebnis, vergleich: wege?.breakEven ?? null, istKapital,
    alterBeiRentenbeginn: aus.alterBeiRentenbeginn, rentenbeginnJahr: aus.rentenbeginn.jahr, wege, kind,
  };
}

export function tuevPositionen(
  szenario: SzenarioParsed,
  zeile: Jahreszeile | null,
  /**
   * Einmalige Kapitalauszahlungen. Sie stehen BEWUSST nicht in der
   * Jahreszeile — eine Einmalzahlung ist keine laufende Rente. Der TUEV
   * braucht sie trotzdem, sonst zeigt er bei genau diesen Vertraegen null.
   */
  kapitalauszahlungen: ProjektionsErgebnis['kapitalauszahlungen'] = [],
  /** Der Stichtag: bis zu diesem Monat gelten Beitraege als bezahlt (`teilung` im Ergebnis) */
  heute: Date = new Date(),
): TuevPosition[] {
  const basis = tuevBasis(szenario);
  const jetzt = heute.getFullYear();
  const stand = { jahr: jetzt, monat: heute.getMonth() + 1 };

  /*
    JE VERTRAG HOECHSTENS EINE PRUEFUNG.

    Das Schema kennt keine Eindeutigkeit auf `vertragId` (siehe
    `tuevPositionSchema`), und die Oberflaeche verhindert Duplikate nur beim
    Hinzufuegen — eine importierte oder von aussen bearbeitete Datei kann
    denselben Vertrag mehrfach in der Pruefliste fuehren. Zwei Pruefungen
    desselben Vertrags sind aber keine zwei Pruefungen, sondern eine doppelt
    erfasste: Sie ergeben zeichengleiche Gutachtenseiten, und im
    Inhaltsverzeichnis mehrfach dieselbe Zeile.
  */
  const gesehen = new Set<string>();

  return szenario.tuev.flatMap((t) => {
    const v = szenario.vertraege.find((x) => x.id === t.vertragId);
    if (!v) return [];
    if (gesehen.has(v.id)) return [];
    gesehen.add(v.id);

    if (istKinderpolice(v)) return [kinderpolicePosition(szenario, basis, t, v, v.versichertePerson!, jetzt)];

    const posten = zeile?.posten.find((x) => x.id === v.id);
    // Nicht die Vertragsart entscheidet, sondern die gewaehlte Verwendung:
    // eine Kapitalauszahlung, die ueber 25 Jahre verrentet wird, liefert in
    // der Zeitachse eine MONATSRENTE. Wer hier nach der Art fragt, sucht
    // einen Einmalbetrag, den es nicht gibt, und zeigt 0 EUR an.
    const einmal = kapitalauszahlungen.find((x) => x.vertragId === v.id);
    const istKapital = einmal !== undefined;

    /*
      Die Auszahlseite kommt VOLLSTAENDIG aus der Projektion — Brutto und
      Abzuege, nicht nur das Netto. Nur so koennen Bildschirm, Gutachten und
      Zeitachse nicht auseinanderlaufen.

      DIE STEUER IST DER ANTEILIGE WERT, und das ist eine bewusste
      Entscheidung, keine Nachlaessigkeit. Es gab den Gegenversuch: Die
      Auszahlseite rechnete eine Zeit lang die MEHRBELASTUNG — Steuer des
      Haushalts mit diesem Vertrag minus Steuer ohne ihn. Bei 500 EUR
      Betriebsrente neben 1.575 EUR gesetzlicher Rente sind das 86,75 statt
      27,10 EUR im Monat, also 339 statt 399 EUR Nettorente.

      Beide Zahlen sind fuer sich richtig; sie beantworten nur verschiedene
      Fragen. Die Mehrbelastung sagt, was der Vertrag dem Haushalt
      ZUSAETZLICH bringt — nachpruefbar, aber sie haengt daran, in welcher
      Reihenfolge man die Einkuenfte betrachtet: Dieselbe Rente allein waere
      steuerfrei, als letzte gerechnet kostet sie den Grenzsatz. Bei mehreren
      Vertraegen traegt jeder den Grenzsatz, und die Einzelwerte addieren
      sich nicht mehr zur Haushaltssteuer.

      Gewaehlt ist deshalb die anteilige Zurechnung: EINE Zahl, die im
      Kassenbon, im Gutachten und hier dieselbe ist, und die sich ueber alle
      Vertraege zur tatsaechlichen Steuer aufaddiert. Der Kunde kann sie
      nachrechnen, ohne den Begriff „Grenzsteuersatz" zu kennen.

      DER PREIS, offen benannt: Die EINZAHLseite rechnet weiterhin marginal
      (`zusatzsteuer`, also Differenz — siehe Befund B3 im Kopf von
      `analyse/vertrags-tuev.ts`). Ersparnis zum Grenzsatz gegen Last zum
      Durchschnitt faellt zugunsten des Vertrags aus; die ausgewiesene
      Rendite ist damit eher die obere Kante. Wer das aendern will, aendert
      BEIDE Seiten — eine allein zu drehen macht es nur schiefer.
    */
    const nettoRenteMonat = !istKapital && posten ? posten.nettoJahr / 12 : 0;
    const bruttoRenteMonat = !istKapital && posten ? posten.bruttoJahr / 12 : 0;
    const kvPvMonat = !istKapital && posten ? posten.kvPvJahr / 12 : 0;
    const steuerMonat = !istKapital && posten ? posten.steuerJahr / 12 : 0;

    /*
      Bei der Einmalzahlung mindern zwei Posten den Betrag: die Steuer im
      Zuflussjahr und die Beitraege zur Kranken- und Pflegeversicherung. Beide
      werden beim Zufluss abgezogen und kommen fertig aus dem Rechenkern;
      `nettoKapital` ist bereits nach beidem. Getrennt weitergereicht werden
      sie nur, damit die Herleitung sichtbar bleibt.
    */
    const bruttoKapital = einmal?.bruttoKapital ?? 0;
    const steuerKapital = einmal?.steuer ?? 0;
    const kvPvKapital = einmal?.kvPvGesamt ?? 0;
    const nettoKapital = einmal?.nettoKapital ?? 0;

    const person = szenario.personen.find((x) => x.id === v.inhaber) ?? szenario.personen[0]!;
    const rentenbeginnJahr = jahrAus(person.rentenbeginn, jetzt + 20);
    const alterBeiRentenbeginn = rentenbeginnJahr - jahrAus(person.geburtsdatum, 1980);
    // Brutto, Erwerbsart und GRV-Beitrag DIESER Person — nicht die von A.
    const erwerb = erwerbVon(basis, v.inhaber);

    /**
     * Eine TUEV-Rechnung fuer diesen Vertrag mit EINER bestimmten Auszahlseite.
     *
     * Herausgezogen, weil sie jetzt bis zu dreimal gebraucht wird: fuer den
     * gewaehlten Weg und fuer die beiden Wege des Vergleichs. Der Kontext —
     * Gehalt, zvE, Krankenversicherung, GRV-Beitrag — ist jedes Mal derselbe;
     * nur die Auszahlseite wechselt.
     */
    const rechne = (vertrag: Vertrag, auszahlseite: {
      bruttoRenteMonat: number; kvPvMonat: number; steuerMonat: number; nettoRenteMonat: number;
      bruttoKapital: number; steuerKapital: number; kvPvKapital: number; nettoKapital: number;
    }) => vertragsTuev(
      vertrag,
      annahmenAus(szenario, t, v, parseDatum(t.beitragBis), stand),
      {
        ...stammKontext(szenario, basis, erwerb),
        rentenbeginnJahr,
        alterBeiRentenbeginn,
        ...auszahlseite,
      },
      szenario,
      basis.p,
    );

    const ergebnis = rechne(v, {
      bruttoRenteMonat, kvPvMonat, steuerMonat, nettoRenteMonat,
      bruttoKapital, steuerKapital, kvPvKapital, nettoKapital,
    });

    /*
      BEIDE WEGE, sobald beide Betraege dastehen. Der gewaehlte kommt aus der
      Projektion, der andere aus einer zweiten Rechnung mit umgestellter
      Strategie. Geschaetzt wird nichts: Fehlt einer der beiden Betraege,
      gibt es keinen Vergleich.
    */
    const beide = kenntKapitalwahl(v.typ) && v.brutto > 0 && (v.kapitalAlternative ?? 0) > 0;
    let wege: TuevPosition['wege'] = null;

    if (beide) {
      const gegen = andererWeg(szenario, v, istKapital ? 'rente' : 'kapital');
      const rentePosten = istKapital ? gegen.posten : posten;
      const kapitalEinmal = istKapital ? einmal : gegen.einmal;

      const renteSeite = {
        bruttoRenteMonat: (rentePosten?.bruttoJahr ?? 0) / 12,
        kvPvMonat: (rentePosten?.kvPvJahr ?? 0) / 12,
        steuerMonat: (rentePosten?.steuerJahr ?? 0) / 12,
        nettoRenteMonat: (rentePosten?.nettoJahr ?? 0) / 12,
        bruttoKapital: 0, steuerKapital: 0, kvPvKapital: 0, nettoKapital: 0,
      };
      const kapitalSeite = {
        bruttoRenteMonat: 0, kvPvMonat: 0, steuerMonat: 0, nettoRenteMonat: 0,
        bruttoKapital: kapitalEinmal?.bruttoKapital ?? 0,
        steuerKapital: kapitalEinmal?.steuer ?? 0,
        kvPvKapital: kapitalEinmal?.kvPvGesamt ?? 0,
        nettoKapital: kapitalEinmal?.nettoKapital ?? 0,
      };

      // Die Strategie wandert MIT: Sie entscheidet im TUEV ueber die Dauer
      // der Auszahlphase — lebenslang bei der Rente, endlich beim Kapital.
      wege = {
        rente: rechne({ ...v, strategie: 'rente' }, renteSeite),
        kapital: rechne({ ...v, strategie: 'kapital' }, kapitalSeite),
        breakEven: renteOderKapital(
          renteSeite.nettoRenteMonat, kapitalSeite.nettoKapital, alterBeiRentenbeginn,
        ),
      };
    }

    // Der Vergleich braucht eine ECHTE Kapitalalternative. Ohne sie verglichen
    // wir die Rente mit ihrer eigenen Auszahlungssumme — das ergibt immer
    // wieder die Lebenserwartung, also nichts.
    const vergleichsKapital = nettoKapital > 0 ? nettoKapital : t.vergleichKapitalNetto;
    const vergleich = wege?.breakEven ?? (
      t.vergleichen && vergleichsKapital > 0 && nettoRenteMonat > 0
        ? renteOderKapital(nettoRenteMonat, vergleichsKapital, alterBeiRentenbeginn)
        : null
    );

    /*
      BISHER UND KUENFTIG. Der Vertrag noch einmal durch die Projektion, als
      floesse ab heute kein Beitrag mehr: Rente und Kapital im Verhaeltnis der
      beitragsfreien zur vollen Leistung verkleinert. Daraus kommt das Netto
      der beitragsfreien Leistung — mit denselben Regeln wie das der vollen.
    */
    const art = beitragsfreiArt(v);
    const voll = art === 'rente' ? v.brutto : art === 'kapital' ? (v.kapitalAlternative ?? 0) : 0;
    let beitragsfrei: TuevBeitragsfrei | undefined;
    let wechsel: TuevWechsel | undefined;
    if (art && voll > 0 && (t.beitragsfrei ?? 0) > 0 && ergebnis.teilung) {
      const anteil = Math.min(1, t.beitragsfrei! / voll);
      const ruhend: Vertrag = {
        ...v,
        brutto: v.brutto * anteil,
        ...(v.kapitalAlternative !== undefined ? { kapitalAlternative: v.kapitalAlternative * anteil } : {}),
      };
      const frei = mitVertrag(szenario, ruhend);
      const netto = {
        nettoRenteMonat: istKapital ? 0 : (frei.posten?.nettoJahr ?? 0) / 12,
        nettoKapital: istKapital ? (frei.einmal?.nettoKapital ?? 0) : 0,
      };
      const teile = tuevTeilKennzahlen(ergebnis, netto);
      if (teile) {
        // Das erste volle Jahr nach heute; endet die Zahlung vorher, das laufende.
        const reihe = ergebnis.teilung.kuenftig.einzahlungenJeJahr;
        const index = jetzt - (parseDatum(t.beginnDatum)?.jahr ?? t.beginnJahr);
        const aufwandMonat = (reihe[index + 1] ?? 0) > 0
          ? reihe[index + 1]! / 12
          : ergebnis.echterAufwandMonat;
        beitragsfrei = { art, brutto: voll * anteil, ...netto, ...teile, aufwandMonat };

        /*
          DER NEUE VERTRAG kommt zu einem Szenario, in dem der alte ruht: Er
          zahlt nur noch die beitragsfreie Leistung und belegt keine
          Freigrenzen mehr. Gerechnet wird er wie ein Angebot — mit der
          Lebenserwartung dieses Eintrags, damit beide Wege gleich lang
          auszahlen.
        */
        const n = t.neuerVertrag;
        if (neuerVertragRechenbar(n)) {
          const klon: SzenarioParsed = {
            ...szenario,
            vertraege: szenario.vertraege.map((x) => (x.id === v.id ? { ...ruhend, monatsbeitrag: 0 } : x)),
            tuev: szenario.tuev.map((y) => (y.vertragId === v.id ? { ...y, beitragMonat: 0, agZuschussMonat: 0 } : y)),
            loesungen: {
              ...szenario.loesungen,
              lebenserwartung: t.lebenserwartung,
              angenommen: [],
              angebote: [{
                id: `neu-${t.id}`, loesung: n.loesung, name: n.name, inhaber: v.inhaber,
                beitragMonat: n.beitragMonat, agZuschussMonat: n.loesung === 'bav' ? n.agZuschussMonat : 0,
                dynamik: n.dynamik, renteMonat: n.renteMonat, kapital: 0, ausVorschlag: false,
              }],
            },
          };
          const neu = angebotPositionen(klon, heute)[0]?.rente ?? null;
          if (neu) {
            const abstand = neu.rendite - teile.kuenftig.rendite;
            wechsel = {
              angaben: n,
              neu,
              nettoRenteMonat: istKapital ? null : {
                weiterzahlen: ergebnis.nettoRenteMonat,
                neu: netto.nettoRenteMonat + neu.nettoRenteMonat,
              },
              besser: Math.abs(abstand) < 0.0005 ? 'gleich' : abstand > 0 ? 'neu' : 'weiterzahlen',
            };
          }
        }
      }
    }

    return [{
      vertrag: v, ergebnis, vergleich, istKapital, alterBeiRentenbeginn, rentenbeginnJahr, wege,
      ...(beitragsfrei ? { beitragsfrei } : {}),
      ...(wechsel ? { wechsel } : {}),
    }];
  });
}

/**
 * Die Einstellungen des Vorschlags fuer den Rechenkern: der
 * Arbeitgeberzuschuss — als Anteil oder, so gewaehlt, als fester Betrag.
 * Bildschirm und Gutachten rechnen damit gleich. Die Vorgabe (netto oder
 * brutto) stammt aus dem frueheren Vergleich; der Vorschlag rechnet immer
 * vom Netto-Aufwand aus.
 */
export function loesungsOptionen(l: SzenarioParsed['loesungen']): LoesungsOptionen {
  return {
    vorgabe: l.vorgabe,
    agZuschussQuote: l.agZuschussQuote,
    ...(l.agZuschussArt === 'festbetrag' ? { agZuschussFestMonat: l.agZuschussFestMonat } : {}),
  };
}

/**
 * Die Angaben, aus denen der Foerdercheck seinen Befund zieht.
 *
 * Er sitzt hier und nicht im Rechenkern, weil nur die Oberflaeche weiss, wo
 * die Beitraege stehen: Ein Vertrag traegt seine kuenftige Rente
 * (`brutto`), aber nur bei wenigen Arten auch einen laufenden Beitrag. Was
 * heute in eine bAV oder eine Basisrente fliesst, steht ausschliesslich in
 * den Positionen des Vertrags-TUEV.
 *
 * `ohneBeitrag` zaehlt die gefoerderten Vertraege, zu denen KEIN Beitrag
 * erfasst ist. Ohne diese Zahl behauptete der Check bei einem ungeprueften
 * Vertrag, der ganze Rahmen sei frei — und das waere schlicht falsch.
 */
export function foerderBasis(szenario: SzenarioParsed, zeile: Jahreszeile | null): {
  kontext: FoerderKontext;
  steuerOpt: { verheiratet: boolean; bundesland: string; kirchensteuerpflichtig: boolean };
  p: LegalParameters;
  ohneBeitrag: number;
} {
  const basis = tuevBasis(szenario);
  const gefoerdert = szenario.vertraege.filter(
    (v) => v.typ.startsWith('bav') || v.typ === 'basis',
  );

  /*
    Was heute schon in ein Altersvorsorgedepot fliesst — aus der SPARRATE des
    Vertrags, nicht aus dem TUEV-Beitrag: Beim Depot ist die Sparrate die
    Eingabe, und ein Depot ohne TUEV-Eintrag darf nicht als „zahlt nichts"
    durchgehen. Mehrere Depots werden addiert; die Foerderung kennt nur die
    Summe der Eigenbeitraege.
  */
  const avdEigenbeitragJahr = szenario.vertraege
    .filter((v) => v.typ === 'avd' && v.strategie !== 'ignorieren')
    .reduce((summe, v) => {
      const t = szenario.tuev.find((x) => x.vertragId === v.id);
      return summe + Math.max(v.sparrate ?? 0, t?.beitragMonat ?? 0) * 12;
    }, 0);

  let bavEigenanteilJahr = 0;
  let bavArbeitgeberJahr = 0;
  let basisBeitragJahr = 0;
  let ohneBeitrag = 0;
  for (const v of gefoerdert) {
    const t = szenario.tuev.find((x) => x.vertragId === v.id);
    if (!t || t.beitragMonat <= 0) { ohneBeitrag += 1; continue; }
    if (v.typ === 'basis') {
      basisBeitragJahr += t.beitragMonat * 12;
    } else if (bav63(v) && v.inhaber === (szenario.personen[0]?.id ?? v.inhaber)) {
      /*
        Nur Direktversicherung, Pensionskasse und Pensionsfonds, und nur die
        von Person A — der Befund gilt ihrem Rahmen. Arbeitgeberbeitraege in
        eine Unterstuetzungskasse belegen ihn nicht, eine Entgeltumwandlung
        dorthin hat einen eigenen.

        BEIDE Teile werden gebraucht, und zwar getrennt: Die Grenzen des
        § 3 Nr. 63 EStG und des § 1 Abs. 1 Nr. 9 SvEV gelten fuer die Summe
        aller Beitraege aus dem Dienstverhaeltnis — der Arbeitgeberanteil
        verbraucht den Rahmen also mit und geht dem eigenen vor. Fuer den
        Satz „Sie wandeln heute X um" zaehlt dagegen nur der Eigenanteil.
      */
      const ag = Math.min(Math.max(0, t.agZuschussMonat), t.beitragMonat);
      bavArbeitgeberJahr += ag * 12;
      bavEigenanteilJahr += (t.beitragMonat - ag) * 12;
    }
  }

  /*
    Wie viel des Bedarfs die gesetzliche Rente bzw. die Pension traegt. Die
    Posten der Ruhestandszeile tragen die Kennung `person-A` / `person-B` —
    alles andere sind Vertraege.
  */
  const grvNettoMonat = (zeile?.posten ?? [])
    .filter((x) => x.id.startsWith('person-'))
    .reduce((s, x) => s + x.nettoJahr, 0) / 12;
  const grvDeckung = zeile && zeile.zielNettoMonat > 0
    ? grvNettoMonat / zeile.zielNettoMonat
    : 0;

  return {
    p: basis.p,
    ohneBeitrag,
    steuerOpt: {
      verheiratet: szenario.haushalt.verheiratet,
      bundesland: szenario.haushalt.bundesland,
      kirchensteuerpflichtig: szenario.haushalt.kirchensteuer,
    },
    kontext: {
      // Die Befunde per Du, wie der ganze Rechner
      ansprache: 'du',
      jahresbrutto: basis.jahresbrutto,
      zveHeute: basis.zve,
      /*
        DER FOERDERCHECK BILANZIERT JE HAUSHALT. Die Bezugsgroessen von
        Person A bleiben deshalb als Vorgabe stehen — an ihnen haengen die
        Befunde zur Entgeltumwandlung, die es nur beim Angestellten gibt.
        Der Hoechstbetrag des § 10 Abs. 3 EStG wird dagegen bei
        Zusammenveranlagung von BEIDEN verbraucht; dafuer ist `jePerson` da.
      */
      beamter: basis.jePerson[0]?.beamter ?? false,
      selbststaendig: basis.jePerson[0]?.selbststaendig ?? false,
      grvBeitragJahr: basis.jePerson[0]?.grvBeitragJahr ?? 0,
      jePerson: basis.jePerson,
      privatVersichert: privatImErwerb(szenario),
      pkvPraemieMonat: privatImErwerb(szenario)
        ? pkvImJahr(szenario.haushalt.pkv, alterHeuteA(szenario), 0).praemieMonat
        : 0,
      bavEigenanteilJahr,
      bavArbeitgeberJahr,
      basisBeitragJahr,
      grvDeckung,
      /*
        In HEUTIGER Kaufkraft. Der Befund nennt die Luecke neben einem
        Beitrag, den jemand heute zahlen wuerde — stuende sie in Euro des
        Rentenjahres, verglichen sich zwei verschiedene Massstaebe.
      */
      lueckeMonat: zeile ? versorgungsluecke(zeile) / zeile.kaufkraftfaktor : 0,
      avdEigenbeitragJahr,
      /*
        Die Kinder aus den BASISDATEN. Wer sie oben eintraegt, soll die 300 EUR
        je Kind im Foerdercheck wiederfinden, ohne sie ein zweites Mal zu
        nennen — und mit den Jahrgaengen, damit die Zulage mit dem
        Kindergeldanspruch auslaeuft statt ewig zu laufen.
      */
      kinder: szenario.haushalt.kinder,
      alter: alterHeuteA(szenario),
      jahr: new Date().getFullYear(),
    },
  };
}

/**
 * Eine Stufe der Belastungsrechnung. `art` steuert nur die Farbe.
 */
export interface TreppenZeile {
  text: string;
  betrag: number;
  art: 'abzug' | 'summe';
  /**
   * Woher der Betrag kommt — fuer den Infopunkt am Bildschirm.
   *
   * MIT DEN ECHTEN ZAHLEN, nicht als Lehrbuchsatz: „Der Grenzsteuersatz
   * mindert den Beitrag" kann niemand nachrechnen, „150 EUR mindern Ihr zu
   * versteuerndes Einkommen von 35.216 EUR" schon. Die Werte stehen hier
   * ohnehin alle bereit, und der Text entsteht deshalb hier — nicht in der
   * Oberflaeche, wo er ein zweites Mal stuende: einmal am Bildschirm, einmal
   * im Gutachten.
   *
   * Optional, weil nicht jede Zeile eine Erklaerung braucht. Eine
   * Zwischensumme erklaert sich aus den Zeilen darueber.
   */
  erklaerung?: string;
}

/**
 * DIE BELASTUNG ALS TREPPE: von dem, was monatlich in den Vertrag fliesst,
 * hinunter zu dem, was aus der eigenen Tasche geht.
 *
 * Vorher begann die Karte beim Eigenbeitrag, und was insgesamt ankommt, stand
 * nur als Nebensatz in einem anderen Kasten. Wer 150 EUR einzahlt und 45 EUR
 * Zulage bekommt, sieht jetzt zuerst die 195 EUR, die der Vertrag bekommt.
 *
 * WORAN MAN SICH HIER VERTUT: Was ganz oben steht, haengt an der Vertragsart.
 *
 *   Zulagenvertraege (Altersvorsorgedepot, Riester) — `beitragMonat` ist der
 *   EIGENBEITRAG, die Zulagen kommen obendrauf. Zufluss = Beitrag + Zulagen.
 *
 *   bAV — `beitragMonat` ist bereits der GESAMTBEITRAG, aus dem der
 *   Arbeitgeberzuschuss herausgerechnet wird. Zufluss = Beitrag.
 *
 * KEINE DOPPELZAEHLUNG: Die Zulagen mindern den Aufwand nach wie vor nicht
 * (`avdSteuervorteil.eigenaufwandNetto` zieht sie bewusst nicht ab — sie
 * stehen als hoeheres Kapital auf der Habenseite). Die Treppe hebt die
 * oberste Zeile um sie an und zieht sie in der naechsten wieder ab; unten
 * steht unveraendert `echterAufwandMonat`.
 */
export function belastungsTreppe(
  /** Nur diese Felder — so rechnet auch die Mitarbeiterberatung ihre Belastung damit */
  r: Pick<TuevErgebnis, 'zulageMonat' | 'agZuschussMonat' | 'beitragMonat' | 'svErsparnisMonat' | 'steuerersparnisMonat' | 'echterAufwandMonat'>,
  /**
   * Was zum Erklaeren gebraucht wird, aber nicht im Ergebnis steht: das zu
   * versteuernde Einkommen, der Rechtsstand und die Erwerbsart des Inhabers.
   *
   * Optional, weil die Treppe ohne Erklaerungen vollstaendig ist — der
   * Ausdruck zeigt sie ohnehin nicht. Fehlt die Angabe, bleiben die Zeilen
   * einfach ohne `erklaerung`.
   */
  fuerErklaerung?: {
    zve: number;
    p: LegalParameters;
    beamter: boolean;
    selbststaendig: boolean;
    privatVersichert: boolean;
    /** Grenzsteuersatz im Splittingtarif — fehlt die Angabe, gilt der Grundtarif */
    splitting?: boolean;
    /** Mitarbeiterberatung: Die Ersparnis ist Lohnsteuer dieser Klasse, nicht Jahressteuer */
    steuerklasse?: Steuerklasse;
  },
  /**
   * Die Ansprache: im Rechner und im Gutachten per Du. Ohne Angabe per Sie —
   * so rechnet die Mitarbeiterberatung, deren Unterlagen unveraendert bleiben.
   */
  t: AnspracheWoerter = woerter(SIE),
  /**
   * Englisch nur fuer die Mitarbeiterberatung (`lib/sprache.tsx`): dieselben
   * Zeilen, dieselben Betraege in deutscher Schreibweise.
   */
  sprache: 'de' | 'en' = 'de',
): {
  zufluss: number;
  zeilen: TreppenZeile[];
  aufwand: number;
} {
  const en = sprache === 'en';
  const zulagen = Math.max(0, r.zulageMonat);
  const agZuschuss = Math.max(0, r.agZuschussMonat);
  const zufluss = r.beitragMonat + zulagen;
  const zeilen: TreppenZeile[] = [];

  if (zulagen > 0) {
    zeilen.push({
      text: en ? '− State allowances' : '− Zulagen vom Staat',
      betrag: zulagen,
      art: 'abzug',
      erklaerung: en
        ? `${euroText(zulagen * 12)} a year that the state credits to the contract — regardless of your tax rate. `
          + 'They increase the capital and do not reduce your own contribution; that is why they are part of the '
          + 'total above and are deducted again here.'
        : `${euroText(zulagen * 12)} im Jahr, die der Staat dem Vertrag gutschreibt — `
          + `unabhängig von ${t.dein('em')} Steuersatz. Sie erhöhen das Kapital und senken ${t.dein('en')} eigenen `
          + 'Beitrag nicht; deshalb stehen sie oben im Zufluss und gehen hier wieder ab.',
    });
  }
  if (agZuschuss > 0) {
    zeilen.push({
      text: en ? '− Employer contribution' : '− Arbeitgeberzuschuss',
      betrag: agZuschuss,
      art: 'abzug',
      erklaerung: en
        ? 'What your employer pays into the contract. With salary conversion, at least 15 % is mandatory '
          + '(§ 1a (1a) BetrAVG) because the employer saves social security contributions; many pay more.'
        : `Was ${t.dein()} Arbeitgeber zum Vertrag beisteuert. Bei Entgeltumwandlung sind `
          + 'mindestens 15 % Pflicht (§ 1a Abs. 1a BetrAVG), weil er Sozialabgaben spart; '
          + 'viele zahlen mehr.',
    });
  }

  /*
    Erst ab einem halben Euro: Bei privat Versicherten bleiben nach dem
    wegfallenden Arbeitgeberzuschuss manchmal Cent uebrig, und eine Zeile
    "SV-Ersparnis 0 EUR" sagt weniger als keine.
  */
  const sv = r.svErsparnisMonat >= 0.5 ? r.svErsparnisMonat : 0;
  const eigeneAbzuege: TreppenZeile[] = [];
  if (sv > 0) {
    eigeneAbzuege.push({
      text: en ? '− Social security saved' : '− SV-Ersparnis',
      betrag: sv,
      art: 'abzug',
      erklaerung: fuerErklaerung && svErklaerung(sv, fuerErklaerung, t, en),
    });
  }
  if (r.steuerersparnisMonat > 0) {
    eigeneAbzuege.push({
      text: en ? '− Tax saved' : '− Steuerersparnis',
      betrag: r.steuerersparnisMonat,
      art: 'abzug',
      // Das zu versteuernde Einkommen mindert der eigene Beitrag — nicht der Zuschuss des Arbeitgebers
      erklaerung: fuerErklaerung
        && steuerErklaerung(r.steuerersparnisMonat, r.beitragMonat - agZuschuss, fuerErklaerung, t, en),
    });
  }

  /*
    Die Zwischensumme lohnt nur, wenn ueber ihr etwas abgezogen wurde UND
    unter ihr noch etwas folgt. Sonst wiederholte sie bloss die Zeile darueber
    oder die Endsumme darunter.
  */
  if (zeilen.length > 0 && eigeneAbzuege.length > 0) {
    zeilen.push({
      // "Entgeltumwandlung" trifft es nur dort, wo ein Zuschuss fliesst: Den
      // gibt es nach § 1a Abs. 1a BetrAVG gerade deshalb, weil der
      // Beschaeftigte Entgelt umwandelt.
      text: en ? (agZuschuss > 0 ? '= Your salary conversion' : '= Your own contribution')
        : agZuschuss > 0 ? `= ${t.Dein('e')} Entgeltumwandlung` : `= ${t.Dein()} Eigenbeitrag`,
      betrag: zufluss - zulagen - agZuschuss,
      art: 'summe',
    });
  }
  zeilen.push(...eigeneAbzuege);

  return { zufluss, zeilen, aufwand: r.echterAufwandMonat };
}

/** Woher die SV-Ersparnis kommt — mit der Grenze, an der sie endet. */
function svErklaerung(
  svMonat: number,
  k: { p: LegalParameters; beamter: boolean; selbststaendig: boolean; privatVersichert: boolean },
  t: AnspracheWoerter,
  en = false,
): string {
  const frei = SV_FREI_QUOTE * k.p.bbgRvJahr / 12;
  if (en) {
    const part = k.privatVersichert
      ? 'pension and unemployment insurance — your private health insurance depends on the contract, not on your '
        + 'salary, and therefore saves nothing'
      : 'pension, unemployment, health and long-term care insurance';
    return `Converted salary is exempt from contributions up to ${euroText(frei)} a month — 4 % of the contribution `
      + 'assessment ceiling (§ 1 (1) no. 9 SvEV), for the employer\'s and the employee\'s share together; the '
      + `employer's share counts first. What you save is your EMPLOYEE share of ${part}: ${euroText(svMonat)} a month. `
      + 'Anything above the 4 % carries full social security contributions.';
  }
  const teil = k.privatVersichert
    ? `Renten- und Arbeitslosenversicherung — ${t.dein('e')} private Krankenversicherung richtet sich `
      + 'nach dem Vertrag, nicht nach dem Gehalt, und spart deshalb nichts'
    : 'Renten-, Arbeitslosen-, Kranken- und Pflegeversicherung';
  return `Umgewandeltes Entgelt ist bis ${euroText(frei)} im Monat beitragsfrei — 4 % der `
    + 'Beitragsbemessungsgrenze (§ 1 Abs. 1 Nr. 9 SvEV), für Arbeitgeber- und Arbeitnehmeranteil '
    + `zusammen; der Arbeitgeberanteil wird zuerst angerechnet. Gespart wird ${t.dein()} ARBEITNEHMERanteil `
    + `zur ${teil}: ${euroText(svMonat)} im Monat. Was über die 4 % hinausgeht, trägt volle `
    + 'Sozialabgaben.';
}

const ROEMISCH: Record<Steuerklasse, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };

/** Woher die Steuerersparnis kommt — am zvE und am Grenzsteuersatz. */
function steuerErklaerung(
  steuerMonat: number,
  beitragMonat: number,
  k: { zve: number; p: LegalParameters; splitting?: boolean; steuerklasse?: Steuerklasse },
  t: AnspracheWoerter,
  en = false,
): string {
  const grenz = k.steuerklasse
    ? grenzLohnsteuersatz(k.zve, k.steuerklasse, k.p)
    : grenzsteuersatz(k.zve, k.splitting ?? false, k.p);
  if (en) {
    const tax = k.steuerklasse ? `wage tax in tax class ${ROEMISCH[k.steuerklasse]}` : 'annual income tax';
    return `The contribution reduces your taxable income of ${euroText(k.zve)}. What is calculated is the DIFFERENCE `
      + `in your ${tax} with and without the contribution — not an average rate: the last euro of your income costs `
      + `about ${(grenz * 100).toLocaleString('de-DE', { maximumFractionDigits: 0 })} % tax, and that is exactly where `
      + `the contribution applies. Of ${euroText(beitragMonat)}, ${euroText(steuerMonat)} a month are thus not paid to `
      + 'the tax office.';
  }
  const steuer = k.steuerklasse ? `Lohnsteuer in Steuerklasse ${ROEMISCH[k.steuerklasse]}` : 'Jahressteuer';
  return `Der Beitrag mindert ${t.dein()} zu versteuerndes Einkommen von ${euroText(k.zve)}. Gerechnet `
    + `wird die DIFFERENZ ${t.dein('er')} ${steuer} mit und ohne Beitrag — nicht ein `
    + `Durchschnittssatz: Der letzte Euro ${t.dein('es')} Einkommens kostet rund `
    + `${(grenz * 100).toLocaleString('de-DE', { maximumFractionDigits: 0 })} % Steuer, und `
    + `genau dort setzt der Beitrag an. Von ${euroText(beitragMonat)} bleiben so `
    + `${euroText(steuerMonat)} im Monat beim Finanzamt liegen.`;
}

/**
 * Was die Zulagen JEDES Jahr ausmachen.
 *
 * Ohne den Berufseinsteigerbonus: Der faellt einmal an, und in einer Zeile
 * "jedes Jahr" verspraeche er eine Foerderung fuer die ganze Laufzeit, die es
 * nur im ersten Jahr gibt. Er steht deshalb ueberall als eigener Satz daneben.
 *
 * Hier und nicht zweimal in der Oberflaeche, damit Bildschirm und Ausdruck
 * nicht mit zwei verschiedenen Jahreszahlen dastehen.
 */
export function laufendeZulageJahr(r: TuevErgebnis): number {
  if (!r.zulageDetail) return r.zulageMonat * 12;
  return (r.zulageDetail.grundzulageMonat + r.zulageDetail.kinderzulageMonat) * 12;
}

/**
 * Eine Laufzeit in Monaten als „29 Jahre, 3 Monate". Seit der Beginn
 * monatsgenau ist, stimmte eine glatte Jahreszahl nicht mehr.
 */
/** „1 Jahr“, „49 Jahre“ */
export const jahreText = (n: number) => (n === 1 ? '1 Jahr' : `${n} Jahre`);

export function laufzeitText(monate: number, sprache: 'de' | 'en' = 'de'): string {
  const en = sprache === 'en';
  const j = Math.floor(monate / 12);
  const m = monate % 12;
  const jahre = en ? (j === 1 ? '1 year' : `${j} years`) : j === 1 ? '1 Jahr' : `${j} Jahre`;
  if (m === 0) return jahre;
  const mon = en ? (m === 1 ? '1 month' : `${m} months`) : m === 1 ? '1 Monat' : `${m} Monate`;
  return j === 0 ? mon : `${jahre}, ${mon}`;
}

/* ======================================================================
 * ANGEBOTE DES LOESUNGSVERGLEICHS
 * ==================================================================== */

type AngebotEintrag = SzenarioParsed['loesungen']['angebote'][number];
type LoesungsArt = AngebotEintrag['loesung'];

/**
 * Als welche Vertragsart ein Angebot gerechnet wird.
 *
 * ZWEI ARTEN JE ANGEBOT, weil die Auszahlseite aus der Projektion kommt und
 * die nur Vertraege mit einer Rente als Betrag kennt. Das Altersvorsorgedepot
 * rechnet dort aus Sparrate und Rendite — eine vom Anbieter genannte Rente
 * fuehrte sie nicht. Fuer die AUSZAHLUNG steht es deshalb als Riester-Rente:
 * dieselbe Besteuerung (§ 22 Nr. 5 EStG, voll nachgelagert) und dieselbe
 * Behandlung in der Krankenversicherung. Fuer die EINZAHLUNG bleibt es das
 * Altersvorsorgedepot mit seinen eigenen Zulagen.
 */
const AUSZAHL_TYP: Record<LoesungsArt, Vertrag['typ']> = {
  bav: 'bav', avd: 'riester', basis: 'basis', privat: 'prvRente',
};
const EINZAHL_TYP: Record<LoesungsArt, Vertrag['typ']> = {
  bav: 'bav', avd: 'avd', basis: 'basis', privat: 'prvRente',
};
const SCHICHT: Record<LoesungsArt, 1 | 2 | 3> = { bav: 2, avd: 2, basis: 1, privat: 3 };

/** Kurzname einer Loesung — fuer Angebote ohne Anbieter, im Kassenbon und im Gutachten. */
export const LOESUNG_KURZ: Record<LoesungsArt, string> = {
  avd: 'Altersvorsorgedepot', bav: 'Betriebsrente', basis: 'Basisrente', privat: 'Private Rente',
};

/** Der Beginn eines Angebots: der naechste Monatserste — beim Altersvorsorgedepot fruehestens dessen Start. */
function angebotBeginn(a: AngebotEintrag, avdAb: number, heute: Date) {
  const jetzt = heute.getFullYear();
  const naechsterMonat = heute.getMonth() + 2;
  const beginn = naechsterMonat > 12
    ? { jahr: jetzt + 1, monat: 1 }
    : { jahr: jetzt, monat: naechsterMonat };
  return a.loesung === 'avd' && beginn.jahr < avdAb ? { jahr: avdAb, monat: 1 } : beginn;
}

/**
 * Ein Angebot als Vertrag fuer die Projektion. EINE Stelle fuer den
 * Vergleich (`angebotPositionen`) und fuer das Ergebnis mit den angenommenen
 * Loesungen (`mitAngenommenen`): Inhaber, Art, Beginn, Rente und Kapital sind
 * in beiden dieselben.
 */
export function angebotAlsVertrag(a: AngebotEintrag, szenario: SzenarioParsed, avdAb: number, heute = new Date()) {
  const inhaber: Vertrag['inhaber'] = a.inhaber === 'B' && szenario.haushalt.verheiratet ? 'B' : 'A';
  const start = angebotBeginn(a, avdAb, heute);
  const mitKapital = angebotKenntKapital(a.loesung) && a.kapital > 0;
  const vertrag: Vertrag = {
    id: `angebot-${a.id}`, inhaber, schicht: SCHICHT[a.loesung], typ: AUSZAHL_TYP[a.loesung],
    // Ohne Anbieter stuende im Kassenbon sonst die Vertragsart als Kuerzel.
    name: a.name || LOESUNG_KURZ[a.loesung],
    brutto: a.renteMonat, strategie: 'rente', altvertrag: false,
    /*
      Fuer die Kapitalwahl einer privaten Rentenversicherung braucht die
      Steuer den Ertrag: Kapital minus eingezahlte Beitraege, und die
      12/62-Regel braucht den Vertragsbeginn.
    */
    kapitalAlternative: mitKapital ? a.kapital : undefined,
    beginnJahr: start.jahr,
    monatsbeitrag: a.beitragMonat,
  };
  return { vertrag, start, mitKapital };
}

/** Laesst sich das Angebot rechnen? Ein Beitrag (bei der bAV genuegt der Arbeitgeber) und Rente oder Kapital. */
export const angebotRechenbar = (a: AngebotEintrag) =>
  angebotGesamtMonat(a) > 0 && (a.renteMonat > 0 || (angebotKenntKapital(a.loesung) && a.kapital > 0));

export interface AngebotPosition {
  angebot: AngebotEintrag;
  /** Der Weg als laufende Rente — null ohne Beitrag oder ohne Rente */
  rente: TuevErgebnis | null;
  /** Der Weg als Kapitalabfindung — null ohne Kapital oder wo es keine gibt */
  kapital: TuevErgebnis | null;
  /** Ab welchem Alter die Rente das Kapital einholt — nur mit beiden Wegen */
  breakEven: RenteOderKapital | null;
  rentenbeginnJahr: number;
  /**
   * Welchen Teil der Luecke die Rente des Angebots schliesst: um wie viel das
   * Netto des HAUSHALTS im ersten Ruhestandsjahr steigt, geteilt durch die
   * Luecke im selben Jahr — hoechstens 1. Null ohne Rente oder ohne Luecke.
   *
   * Der Zuwachs des Haushalts, nicht das Netto des Angebots: Mit der
   * zusaetzlichen Rente steigt auch die Steuer auf die uebrigen Einkuenfte.
   */
  lueckeAnteil: { anteil: number; jahr: number } | null;
}

/** Was im Monat in den Vertrag fliesst: bei der bAV Umwandlung und Arbeitgeber, sonst der Beitrag. */
export const angebotGesamtMonat = (a: { loesung: LoesungsArt; beitragMonat: number; agZuschussMonat: number }) =>
  a.beitragMonat + (a.loesung === 'bav' ? a.agZuschussMonat : 0);

/**
 * OHNE EIGENEN AUFWAND — eine rein arbeitgeberfinanzierte Betriebsrente,
 * etwa fuer den Geschaeftsfuehrer. Netto-Hebel, Rendite und Amortisation
 * messen die Auszahlung am EIGENEN Aufwand; ohne ihn gibt es sie nicht.
 * Der Rechenkern liefert dann 0 (`kennzahlen`), und „0,00 ×“ laese sich als
 * „bringt nichts“ — das Gegenteil. Die Anzeige setzt einen Strich und sagt,
 * warum.
 */
export const ohneEigenaufwand = (r: Pick<TuevErgebnis, 'summeEinzahlung'>) => r.summeEinzahlung < 0.005;

/** Die Erklaerung dazu — am Bildschirm und im Gutachten derselbe Satz; im Rechner per Du. */
export const ohneEigenaufwandText = (t: AnspracheWoerter = woerter(SIE)) =>
  `Rein arbeitgeberfinanziert: Den Beitrag trägt allein der Arbeitgeber — ${t.du} `
  + `${t.w('zahlst', 'zahlt', 'zahlen')} nichts aus ${t.dein('em')} Netto, die Rente kommt hinzu. Netto-Hebel, Rendite und Amortisation messen am `
  + 'eigenen Aufwand und entfallen deshalb. In Direktversicherung, Pensionskasse und Pensionsfonds ist der '
  + 'Arbeitgeberbeitrag bis 8 % der Beitragsbemessungsgrenze steuerfrei und bis 4 % beitragsfrei; was darüber '
  + `liegt, ist für ${t.dich} steuer- bzw. beitragspflichtiger Lohn — das ist hier nicht gerechnet.`;

/** Kennt diese Loesung eine volle Kapitalauszahlung? bAV und private Rentenversicherung ja. */
export const angebotKenntKapital = (loesung: LoesungsArt) => kenntKapitalwahl(AUSZAHL_TYP[loesung]);

/**
 * Jedes Angebot fuer sich durch den Vertrags-TUEV.
 *
 * FUER SICH, nicht alle zusammen: Angebote sind Alternativen. In einem
 * gemeinsamen Szenario stiege mit jedem weiteren die Steuer auf alle — das
 * guenstigste saehe schlechter aus, nur weil ein anderes danebensteht. Jedes
 * Angebot kommt deshalb einzeln zu den bestehenden Vertraegen dazu, und die
 * Projektion rechnet seine Rente nach Steuer und Krankenversicherung im
 * ersten Ruhestandsjahr.
 *
 * BEIDE WEGE, wenn das Angebot eine Kapitalabfindung nennt: Die Rente kommt
 * aus der Projektion mit `strategie: 'rente'`, das Kapital aus einer zweiten
 * mit `strategie: 'kapital'` — dieselben Regeln wie bei einem erfassten
 * Vertrag (`wege` in `tuevPositionen`), keine eigene Steuerrechnung.
 */
export function angebotPositionen(szenario: SzenarioParsed, heute: Date = new Date()): AngebotPosition[] {
  const basis = tuevBasis(szenario);
  const jetzt = heute.getFullYear();
  const avdAb = basis.p.avd.abJahr;
  // Einmal OHNE Angebot — die Luecke und das Netto, an denen sich jedes Angebot misst.
  let ohne: ReturnType<typeof projiziere> | null = null;
  const ohneAngebot = () => (ohne ??= projiziere(szenario));

  return szenario.loesungen.angebote.map((a) => {
    const { vertrag: auszahlung, start, mitKapital } = angebotAlsVertrag(a, szenario, avdAb, heute);
    const { id, inhaber } = auszahlung;
    const person = szenario.personen.find((x) => x.id === inhaber) ?? szenario.personen[0]!;
    const rentenbeginnJahr = jahrAus(person.rentenbeginn, jetzt + 20);
    const mitRente = a.renteMonat > 0;
    const leer = { angebot: a, rente: null, kapital: null, breakEven: null, rentenbeginnJahr, lueckeAnteil: null };
    // Bei der bAV kann der Arbeitgeber den ganzen Beitrag tragen (etwa fuer den Geschaeftsfuehrer):
    // Gerechnet wird, sobald ueberhaupt etwas in den Vertrag fliesst.
    if (!angebotRechenbar(a)) return leer;

    const projektion = (strategie: Vertrag['strategie']) => {
      const v = { ...auszahlung, strategie };
      const klon: SzenarioParsed = { ...szenario, vertraege: [...szenario.vertraege, v] };
      return { klon, e: projiziere(klon) };
    };

    const alterBeiRentenbeginn = rentenbeginnJahr - jahrAus(person.geburtsdatum, 1980);
    const erwerb = erwerbVon(basis, inhaber);
    const istBav = a.loesung === 'bav';

    /** Eine TUEV-Rechnung fuer EINEN Auszahlungsweg — die Einzahlseite ist bei beiden dieselbe. */
    const rechne = (strategie: Vertrag['strategie'], klon: SzenarioParsed, auszahlseite: {
      bruttoRenteMonat: number; kvPvMonat: number; steuerMonat: number; nettoRenteMonat: number;
      bruttoKapital: number; steuerKapital: number; kvPvKapital: number; nettoKapital: number;
    }) => vertragsTuev(
      { ...auszahlung, typ: EINZAHL_TYP[a.loesung], strategie },
      {
        // Bei der bAV ist der TUEV-Beitrag der GESAMTbeitrag, der Arbeitgeberanteil steckt darin.
        beitragMonat: istBav ? a.beitragMonat + a.agZuschussMonat : a.beitragMonat,
        dynamik: a.dynamik,
        agZuschussMonat: istBav ? a.agZuschussMonat : 0,
        kinder: [],
        beginnJahr: start.jahr,
        beginnMonat: start.monat,
        lebenserwartung: szenario.loesungen.lebenserwartung,
        // Das Angebot steht in `klon` hinter allen bestehenden Vertraegen — die gehen vor.
        bavVorbelegung: istBav ? bavVorbelegung(klon, auszahlung) : undefined,
      },
      {
        ...stammKontext(szenario, basis, erwerb),
        rentenbeginnJahr,
        alterBeiRentenbeginn,
        ...auszahlseite,
      },
      klon,
      basis.p,
    );

    let rente: TuevErgebnis | null = null;
    let lueckeAnteil: AngebotPosition['lueckeAnteil'] = null;
    if (mitRente) {
      const { klon, e } = projektion('rente');
      const zeile = e.zeilen.find((z) => z.jahr === e.ruhestandsjahr);
      const posten = zeile?.posten.find((x) => x.id === id);
      const vorher = ohneAngebot().zeilen.find((z) => z.jahr === e.ruhestandsjahr);
      const luecke = vorher ? versorgungsluecke(vorher) : 0;
      if (zeile && vorher && luecke > 0) {
        lueckeAnteil = {
          anteil: Math.min(1, Math.max(0, (zeile.nettoMonat - vorher.nettoMonat) / luecke)),
          jahr: vorher.jahr,
        };
      }
      rente = rechne('rente', klon, {
        bruttoRenteMonat: (posten?.bruttoJahr ?? 0) / 12,
        kvPvMonat: (posten?.kvPvJahr ?? 0) / 12,
        steuerMonat: (posten?.steuerJahr ?? 0) / 12,
        nettoRenteMonat: (posten?.nettoJahr ?? 0) / 12,
        bruttoKapital: 0, steuerKapital: 0, kvPvKapital: 0, nettoKapital: 0,
      });
    }

    let kapital: TuevErgebnis | null = null;
    if (mitKapital) {
      const { klon, e } = projektion('kapital');
      const einmal = e.kapitalauszahlungen.find((x) => x.vertragId === id);
      kapital = rechne('kapital', klon, {
        bruttoRenteMonat: 0, kvPvMonat: 0, steuerMonat: 0, nettoRenteMonat: 0,
        bruttoKapital: einmal?.bruttoKapital ?? 0,
        steuerKapital: einmal?.steuer ?? 0,
        kvPvKapital: einmal?.kvPvGesamt ?? 0,
        nettoKapital: einmal?.nettoKapital ?? 0,
      });
    }

    const breakEven = rente && kapital && rente.nettoRenteMonat > 0 && kapital.nettoKapital > 0
      ? renteOderKapital(rente.nettoRenteMonat, kapital.nettoKapital, alterBeiRentenbeginn)
      : null;
    return { angebot: a, rente, kapital, breakEven, rentenbeginnJahr, lueckeAnteil };
  });
}

/* ======================================================================
 * DAS ERGEBNIS MIT DEN ANGENOMMENEN LOESUNGEN
 * ==================================================================== */

export interface MitAngenommenen {
  /** Das Szenario mit den angenommenen Angeboten als Vertraege */
  szenario: SzenarioParsed;
  /** Die Vertrags-IDs der dazugekommenen Loesungen — fuer die Marke „Neu“ */
  neu: ReadonlySet<string>;
  /** Je angenommenem, gerechnetem Angebot sein Vertrag — in der Reihenfolge der Angebote */
  loesungen: { angebot: AngebotEintrag; vertrag: Vertrag }[];
}

/**
 * Das Szenario MIT den angenommenen Loesungen.
 *
 * GEMEINSAM, nicht einzeln: Im Vergleich sind Angebote Alternativen
 * (`angebotPositionen`). Angenommen sind sie Entscheidungen — alle zusammen
 * kommen zu den bestehenden Vertraegen, und die Steuer im Alter faellt auf
 * die Summe. Vorbild ist `leistungsRechnung` der Mitarbeiterberatung.
 *
 * Nur, was sich rechnen laesst (`angebotRechenbar`). Mit Rente laeuft das
 * Angebot als Rente; nennt es nur ein Kapital, als Kapitalauszahlung.
 *
 * Immer im ganzen Haushalt: Erst dort ist klar, wem ein Angebot gehoert.
 * Die Einzelbetrachtung schneidet danach zu (`ansichtMitAngenommenen`).
 */
export function mitAngenommenen(szenario: SzenarioParsed, heute = new Date()): MitAngenommenen {
  const ids = new Set(szenario.loesungen.angenommen);
  const angebote = szenario.loesungen.angebote.filter((a) => ids.has(a.id) && angebotRechenbar(a));
  if (angebote.length === 0) return { szenario, neu: new Set(), loesungen: [] };

  const avdAb = tuevBasis(szenario).p.avd.abJahr;
  const loesungen = angebote.map((a) => {
    const { vertrag } = angebotAlsVertrag(a, szenario, avdAb, heute);
    return { angebot: a, vertrag: a.renteMonat > 0 ? vertrag : { ...vertrag, strategie: 'kapital' as const } };
  });
  return {
    szenario: { ...szenario, vertraege: [...szenario.vertraege, ...loesungen.map((x) => x.vertrag)] },
    neu: new Set(loesungen.map((x) => x.vertrag.id)),
    loesungen,
  };
}

/**
 * Was davon die Ansicht zeigt: im Haushalt alles, in der Einzelbetrachtung
 * nur die Loesungen der Person — mit `nurPerson` zugeschnitten wie das
 * Ergebnis. Null, wenn dort nichts angenommen ist.
 */
export function ansichtMitAngenommenen(m: MitAngenommenen, wer: Vertrag['inhaber'] | null): MitAngenommenen | null {
  if (m.loesungen.length === 0) return null;
  if (wer === null) return m;
  const loesungen = m.loesungen.filter((x) => x.vertrag.inhaber === wer);
  if (loesungen.length === 0) return null;
  return { szenario: nurPerson(m.szenario, wer), neu: new Set(loesungen.map((x) => x.vertrag.id)), loesungen };
}

/**
 * Was jede angenommene Loesung netto kostet — aus dem Vergleich, je Angebot
 * fuer sich gerechnet (`angebotPositionen`), im Szenario der Ansicht. Fuer
 * die Etappe „Abschluss“ und das Gutachten aus EINER Rechnung.
 */
export function angenommenePositionen(ansicht: SzenarioParsed, mit: MitAngenommenen | null): AngebotPosition[] {
  if (!mit) return [];
  const angebote = mit.loesungen.map((x) => x.angebot);
  return angebotPositionen({ ...ansicht, loesungen: { ...ansicht.loesungen, angebote } });
}
