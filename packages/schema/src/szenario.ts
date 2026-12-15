import { z } from 'zod';

/**
 * Validierungsschema fuer ein Szenario.
 *
 * Dieselbe Definition gilt im Browser (Import/Export, localStorage) und im
 * Backend (Szenario-CRUD). Der Prototyp hatte kein Schema: `handleExport`
 * schrieb 45 Felder, `handleImport` stellte 13 davon wieder her und verwarf
 * den Rest stillschweigend (Befund A5).
 */

export const teilzeitphaseSchema = z.object({
  id: z.string(),
  bezeichnung: z.string().default('Teilzeit'),
  vonJahr: z.number().int().min(1900).max(2200),
  bisJahr: z.number().int().min(1900).max(2200),
  beschaeftigungsgrad: z.number().min(0).max(100),
});

/**
 * Datumspruefung. Die Form allein genuegt nicht: "99.99.9999" passt auf jedes
 * naive Muster, ist aber kein Datum. Geprueft wird deshalb der Kalender —
 * inklusive Schaltjahren.
 */
function istKalendarischGueltig(s: string): boolean {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  let j: number, m: number, t: number;
  if (iso) { j = +iso[1]!; m = +iso[2]!; t = +iso[3]!; }
  else if (de) { t = +de[1]!; m = +de[2]!; j = +de[3]!; }
  else return false;
  if (j < 1900 || j > 2200 || m < 1 || m > 12 || t < 1) return false;
  return t <= new Date(Date.UTC(j, m, 0)).getUTCDate();
}

const datumString = z
  .string()
  .refine(istKalendarischGueltig, 'Kein gültiges Datum (erwartet TT.MM.JJJJ oder JJJJ-MM-TT)');


/**
 * Beitragsentlastungstarif: ein Beitrag heute, eine feste Entlastung spaeter.
 *
 * `aktiv` statt eines optionalen Blocks, damit eingetragene Betraege beim
 * Abschalten erhalten bleiben — dieselbe Ueberlegung wie bei Person B, die
 * beim Umschalten auf "Single" ebenfalls nicht geloescht wird.
 */
export const betSchema = z.object({
  aktiv: z.boolean().default(false),
  beitragMonat: z.number().min(0).default(0),
  entlastungMonat: z.number().min(0).default(0),
  abAlter: z.number().int().min(50).max(90).default(67),
  /**
   * Anteil des Beitrags, der ab `abAlter` weiterlaeuft.
   *
   * Vorgabe ein Viertel — so ist der Tarif bei der AXA gebaut: Die Entlastung
   * ist lebenslang, der Beitrag sinkt, statt ganz zu entfallen. Wer einen ab
   * Rentenbeginn beitragsfreien Tarif rechnet, traegt 0 ein.
   *
   * Bis hierher rechnete der Kern mit null. Gespeicherte Dateien ohne dieses
   * Feld bekommen deshalb die Vorgabe und werden im Ruhestand etwas teurer —
   * das ist die Korrektur, nicht ein Nebeneffekt.
   */
  beitragImRuhestand: z.number().min(0).max(1).default(0.25),
  /**
   * Seit wann der Tarif laeuft. Ohne Angabe rechnet der Kern, als begaenne er
   * heute — gespeicherte Dateien bleiben damit unveraendert.
   */
  beginnJahr: z.number().int().min(1900).max(2200).optional(),
});

/**
 * Die private Krankenversicherung.
 *
 * Die beiden Steigerungssaetze sind ANNAHMEN und deshalb Eingaben: § 150
 * Abs. 3 VAG schreibt vor, dass die angesparten Mittel ab 65 Erhoehungen
 * daempfen — nicht, um wie viel. Der Wegfall des gesetzlichen Zuschlags mit
 * 61 ist dagegen Rechtsstand (§ 149 VAG) und keine Stellschraube; nur ob er
 * in der eingetragenen Praemie ueberhaupt steckt, muss der Nutzer wissen.
 */
export const pkvSchema = z.object({
  praemieMonat: z.number().min(0).default(0),
  steigerung: z.number().min(-0.1).max(0.2).default(0.03),
  steigerungAb65: z.number().min(-0.1).max(0.2).default(0.015),
  zuschlagEnthalten: z.boolean().default(true),
  bet: betSchema.default({}),
  /**
   * Steckt der Beitrag zum Entlastungstarif in `praemieMonat`?
   *
   * ALTLAST und zugleich Schutz vor doppelter Umschreibung. Bis 2026 stand
   * in `praemieMonat` die Praemie OHNE den Entlastungstarif; heute steht dort
   * der Gesamtbeitrag, so wie er auf der Rechnung des Versicherers erscheint.
   *
   * Die Umschreibung unten addiert den BET-Beitrag auf — sie darf das aber
   * nur EINMAL tun. `exportiere` gibt das geparste Objekt aus, eine Datei
   * durchlaeuft das Schema also beliebig oft. Ohne diese Marke waechst die
   * Praemie bei jedem Speichern und Laden um den Entlastungstarif.
   */
  praemieEnthaeltBet: z.boolean().default(false),
}).transform((v) => {
  if (v.praemieEnthaeltBet) return v;
  return {
    ...v,
    /*
      Ohne aktiven Entlastungstarif gibt es nichts zu addieren; die Marke
      wird trotzdem gesetzt, damit die Datei von nun an eindeutig ist.

      `praemieMonat > 0` ist kein Schoenheitsfehler: Ganz alte Dateien tragen
      die Praemie noch im Haushalt statt hier, und der Block ist dann leer.
      Ihn durch den BET-Beitrag von null auf einen Wert zu heben, brachte die
      Ersatzregel weiter unten um ihren Ansatzpunkt — die Praemie waere
      verschwunden.
    */
    praemieMonat: v.bet.aktiv && v.praemieMonat > 0
      ? v.praemieMonat + v.bet.beitragMonat
      : v.praemieMonat,
    praemieEnthaeltBet: true,
  };
});

export const personSchema = z.object({
  id: z.enum(['A', 'B']),
  /** Der ganze Name — ihn lesen Gutachten, Listen und die Live-Seite. */
  name: z.string().default(''),
  /**
   * Vor- und Nachname, getrennt erfasst. `name` wird bei jeder Eingabe
   * mitgeschrieben; passen beide nicht mehr zu ihm, gilt `name`
   * (apps/web lib/namen.ts). Leer in Dateien von vor der Trennung.
   */
  vorname: z.string().default(''),
  nachname: z.string().default(''),
  geburtsdatum: datumString,
  rentenbeginn: datumString,
  /**
   * true, sobald der Rentenbeginn von Hand gesetzt wurde. Dann laesst die
   * Automatik ihn in Ruhe — sonst ginge ein geplanter Vorruhestand verloren,
   * wenn nachtraeglich das Geburtsdatum korrigiert wird.
   * .default(false), damit frueher gespeicherte Dateien weiter laden.
   */
  rentenbeginnManuell: z.boolean().default(false),
  art: z.enum(['grv', 'pension']).default('grv'),
  grvBruttoHeute: z.number().min(0).default(0),
  /**
   * ANTEIL dieser Person am Zielnetto des Haushalts, in heutiger Kaufkraft.
   *
   * `.optional()` und nicht `.default(...)`: Ohne Angabe gilt die Haelfte des
   * Haushaltsziels. Ein Default muesste hier eine Zahl erfinden, die vom
   * Haushaltsziel nichts weiss — und die bliebe dann stehen, wenn der Nutzer
   * es spaeter aendert.
   */
  zielAnteilHeute: z.number().min(0).optional(),
  /**
   * ALTLAST, nur noch gelesen: Das Feld hiess so und meinte etwas anderes —
   * den Bedarf dieser Person ALLEIN. Die Umschreibung unten macht daraus den
   * Anteil, der ihn erzeugt.
   */
  zielNettoHeute: z.number().min(0).optional(),
  /*
    Krankenversicherung je Person — alle als AUSNAHME vom Haushalt.

    Durchweg `.optional()`: Fehlt die Angabe, gilt die des Haushalts. Damit
    laden gespeicherte Dateien unveraendert weiter, und es braucht keine
    Migration, die einen Wert auf beide Personen kopiert und danach zwei
    Quellen fuer dieselbe Wahrheit hinterliesse.
  */
  kvStatus: z.enum(['kvdr', 'freiwillig', 'pkv']).optional(),
  kvErwerb: z.enum(['gesetzlich', 'pkv']).optional(),
  zusatzbeitrag: z.number().min(0).max(0.1).optional(),
  krankenkasse: z.string().max(120).optional(),
  pkv: pkvSchema.optional(),
  besoldungsgruppe: z.string().default('A13'),
  besoldungsstufe: z.number().int().min(1).max(12).default(4),
  ruhegehaltssatz: z.number().min(0).max(71.75).default(71.75),
  dienstbeginn: datumString.default('2020-01-01'),
  teilzeitphasen: z.array(teilzeitphaseSchema).default([]),
}).transform(({ zielNettoHeute, ...p }) => ({
  ...p,
  /*
    Das frueher `zielNettoHeute` genannte Feld wird UNVERAENDERT uebernommen.

    Hier stand einmal ein Faktor drei Viertel — die Umkehrung der Hochrechnung,
    mit der die Einzelbetrachtung einen Anteil auf einen Einpersonenhaushalt
    brachte. Diese Hochrechnung gibt es nicht mehr (siehe `analyse/allein.ts`):
    Der Zielanteil einer Person IST ihr Bedarf in der Einzelbetrachtung. Damit
    bedeuten altes und neues Feld dasselbe — einen Monatsbedarf dieser Person —,
    und jede Umrechnung waere jetzt die Verfaelschung, die sie vorher
    verhindert hat.

    Idempotent ohne Marke: Nach dem Transform gibt es das Altfeld nicht mehr,
    weder im Wert noch im Typ, und `exportiere` schreibt das geparste Objekt.
  */
  zielAnteilHeute: p.zielAnteilHeute ?? zielNettoHeute,
}));

export const vertragSchema = z.object({
  id: z.string(),
  inhaber: z.enum(['A', 'B']).default('A'),
  schicht: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /*
    `bavKapital` und `prvKapital` sind KEINE Vertragsarten mehr, sondern ein
    Auszahlungsweg. Sie stehen hier nur noch, um gespeicherte Dateien lesen zu
    koennen; die Umschreibung unten macht daraus `bav` bzw. `prvRente` mit
    einer Kapitalauszahlung.
  */
  typ: z.enum(['basis', 'bav', 'bavUkasse', 'bavKapital', 'riester', 'avd', 'prvRente', 'prvKapital', 'immobilie', 'etf']),
  name: z.string().default(''),
  brutto: z.number().min(0).default(0),
  /**
   * Was der Anbieter STATT der laufenden Rente einmalig auszahlen wuerde.
   *
   * Beide Wege stehen damit an EINEM Vertrag, und `strategie` entscheidet,
   * welcher in die Gesamtuebersicht eingeht. Der andere wird trotzdem
   * gerechnet — sonst gaebe es nichts zu vergleichen.
   */
  kapitalAlternative: z.number().min(0).optional(),
  strategie: z.enum(['rente', 'planer', 'kapital', 'verrenten', 'ignorieren']).default('rente'),
  altvertrag: z.boolean().default(false),

  beginnJahr: z.number().int().min(1900).max(2200).optional(),
  /**
   * Vertragsende, wenn es vor dem Rentenbeginn liegt. Ohne Angabe zahlt der
   * Vertrag wie bisher zum Rentenbeginn aus.
   */
  ablaufJahr: z.number().int().min(1900).max(2200).optional(),
  /** Verzinsung des ausgezahlten Kapitals bis zum Rentenbeginn */
  wachstumBisRente: z.number().min(-0.2).max(0.2).optional(),
  monatsbeitrag: z.number().min(0).optional(),
  dynamik: z.number().min(-1).max(1).optional(),
  bewirtschaftungskostenProzent: z.number().min(0).max(100).optional(),

  kapitalHeute: z.number().min(0).optional(),
  sparrate: z.number().min(0).optional(),
  renditeAnsparphase: z.number().min(-1).max(1).optional(),
  renditeEntnahme: z.number().min(-1).max(1).optional(),
  ter: z.number().min(0).max(1).optional(),
  ausgabeaufschlag: z.number().min(0).max(1).optional(),
  depotgebuehrJahr: z.number().min(0).optional(),
  entnahmedauer: z.number().int().min(1).max(60).optional(),
  sonderzahlung: z.number().min(0).optional(),
  sonderzahlungJahr: z.number().int().min(1900).max(2200).optional(),
  teilfreistellung: z.number().min(0).max(1).optional(),
  einstandswert: z.number().min(0).optional(),
  /**
   * KINDERPOLICE: Der Kunde zahlt, versichert ist ein Kind oder Enkel.
   *
   * Nur bei der privaten Rentenversicherung. Die Rente beginnt dann mit dem
   * Vertragsende beim Kind — Jahrzehnte nach dem eigenen Ruhestand — und
   * zaehlt deshalb NIE zur Rente des Kunden (der Rechenkern laesst solche
   * Vertraege in der Zeitachse weg).
   *
   * Datumsfelder als freier Text und nicht als `datumString`: Waehrend der
   * Eingabe steht dort noch nichts Gueltiges, und ein Fall mit halb
   * eingetipptem Geburtsdatum muss trotzdem laden. Gerechnet wird erst, wenn
   * das Datum lesbar ist.
   */
  versichertePerson: z.object({
    vorname: z.string().max(80).default(''),
    /** TT.MM.JJJJ */
    geburtsdatum: z.string().max(10).default(''),
    /** Vertragsende laut Vertrag, TT.MM.JJJJ — leer: Monat nach dem 67. Geburtstag */
    rentenbeginn: z.string().max(10).default(''),
    /** Persoenlicher Steuersatz des Kindes im Alter — eine Annahme, vorbelegt 25 % */
    steuersatzImAlter: z.number().min(0).max(0.45).default(0.25),
  }).optional(),
}).transform((v) => {
  /*
    ALTLAST: Bis hierher waren „bAV (Kapitalauszahlung)" und „Private Rente
    (Kapitalwahl)" eigene Vertragsarten. Damit liess sich derselbe Vertrag
    nicht in beiden Auszahlungswegen erfassen — man musste sich beim Anlegen
    entscheiden und konnte nie vergleichen.

    Die Umschreibung geschieht beim Laden. Nach ihr gibt es die beiden Arten
    nicht mehr — auch nicht im Typ, damit der Rechenkern sie gar nicht erst
    behandeln muss.
  */
  const kapitalart = v.typ === 'bavKapital' || v.typ === 'prvKapital';
  const typ = (v.typ === 'bavKapital' ? 'bav' : v.typ === 'prvKapital' ? 'prvRente' : v.typ) as
    Exclude<typeof v.typ, 'bavKapital' | 'prvKapital'>;

  if (!kapitalart) return { ...v, typ };
  return {
    ...v,
    typ,
    // Der Betrag stand im Rentenfeld, war aber immer ein Einmalbetrag.
    kapitalAlternative: v.kapitalAlternative ?? v.brutto,
    brutto: 0,
    /*
      „rente" hiess bei diesen Arten „das Kapital ueber feste Jahre
      verrenten" — ein anderer Vorgang als eine laufende Anbieterrente. Er
      heisst jetzt so, wie er heisst, und rechnet unveraendert weiter.
    */
    strategie: v.strategie === 'rente' ? ('verrenten' as const) : v.strategie,
  };
});

/**
 * Die Kinderzulage des Altersvorsorgedepots endet spaetestens mit 25.
 *
 * Doppelt zum Rechenkern gefuehrt, weil @renten/schema bewusst NICHT von
 * @renten/engine abhaengt. Die Zahl steht hier ausschliesslich fuer die
 * Umschreibung alter Dateien; gerechnet wird allein mit dem Parameter aus
 * params/jahre.ts.
 */
const KINDERZULAGE_BIS_ALTER_AUSBILDUNG = 25;

/** Ein Kind mit Geburtsjahr und, falls zutreffend, Ende der Ausbildung. */
export const kindSchema = z.object({
  geburtsjahr: z.number().int().min(1900).max(2200),
  /** Bis einschliesslich diesem Jahr in Ausbildung/Studium; fehlt = keine */
  ausbildungBisJahr: z.number().int().min(1900).max(2200).optional(),
});

export const haushaltSchema = z.object({
  verheiratet: z.boolean().default(false),
  bundesland: z.string().default('Baden-Württemberg'),
  kirchensteuer: z.boolean().default(false),
  hatKinder: z.boolean().default(false),
  kinderUnter25: z.number().int().min(0).max(15).default(0),
  /**
   * Die Kinder. Getrennt von kinderUnter25 gefuehrt: die ZAHL steuert
   * Pflegeversicherung und Besoldung, die JAHRGAENGE entscheiden, wie lange
   * die Kinderzulage laeuft.
   */
  kinder: z.array(kindSchema).max(15).default([]),

  /**
   * ALTLASTEN. Werden nur noch GELESEN und unten nach `kinder` umgeschrieben.
   *
   * Bis 2026 standen die Kinder als blosse Liste von Geburtsjahren im
   * Szenario, dazu EIN globaler Ausbildungsschalter fuer alle zusammen. Ein
   * Versionsfeld gibt es nicht, gespeicherte Dateien (localStorage wie
   * Supabase) tragen diese Form aber weiter. Geschrieben werden die beiden
   * Felder nie wieder: `exportiere` gibt das GEPARSTE Objekt aus.
   */
  kinderGeburtsjahre: z.array(z.number().int().min(1900).max(2200)).optional(),
  kinderInAusbildung: z.boolean().optional(),

  /** Krankenversicherung IM RUHESTAND */
  kvStatus: z.enum(['kvdr', 'freiwillig', 'pkv']).default('kvdr'),
  /**
   * Individueller Zusatzbeitrag der Krankenkasse, als Dezimalzahl.
   *
   * `optional`: Fehlt er — in jeder bisher gespeicherten Datei —, rechnet der
   * Kern mit dem durchschnittlichen Zusatzbeitrag des Rechtsstands weiter.
   * Obergrenze 10 %: darueber liegt keine Kasse, und ein Tippfehler wie „31"
   * statt „3,1" soll nicht durchgehen.
   */
  zusatzbeitrag: z.number().min(0).max(0.1).optional(),
  /**
   * Name der gewaehlten Krankenkasse — reine BESCHRIFTUNG.
   *
   * Gerechnet wird ausschliesslich mit `zusatzbeitrag`. Die Kasse zu
   * speichern und ihren Satz beim Oeffnen neu nachzuschlagen haette ein
   * ausgedrucktes Gutachten rueckwirkend geaendert, sobald die Kasse im
   * Januar erhoeht. Der Name steht deshalb nur daneben, damit im Ausdruck
   * nicht bloss ein Prozentwert ohne Herkunft steht.
   */
  krankenkasse: z.string().max(120).optional(),
  /**
   * Krankenversicherung in der ERWERBSPHASE.
   *
   * Getrennt vom Ruhestandsstatus, weil beides auseinanderfallen kann und bei
   * Selbststaendigen regelmaessig auseinanderfaellt: Wer als Selbststaendiger
   * freiwillig gesetzlich versichert ist, kommt im Ruhestand in die KVdR,
   * sofern er die Vorversicherungszeit erfuellt — und dort gilt eine voellig
   * andere Rechnung als bei freiwilliger Mitgliedschaft im Alter.
   *
   * `optional` und unten aufgeloest: gespeicherte Dateien kennen das Feld
   * nicht, und ihr bisheriges Verhalten muss Zahl fuer Zahl erhalten bleiben.
   */
  kvErwerb: z.enum(['gesetzlich', 'pkv']).optional(),
  /**
   * ALTLAST. Wird nur noch GELESEN und unten nach `pkv.praemieMonat`
   * umgeschrieben — dasselbe Vorgehen wie bei `kinderGeburtsjahre`.
   * Gespeicherte Dateien tragen die Praemie noch an dieser Stelle.
   */
  pkvPraemieMonat: z.number().min(0).optional(),
  pkv: pkvSchema.default({}),
  zielNettoHeute: z.number().min(0).default(2000),
}).transform(({ kinderGeburtsjahre, kinderInAusbildung, pkvPraemieMonat, ...h }) => ({
  ...h,
  /*
    Fehlt die Angabe zur Erwerbsphase, wird sie aus dem Ruhestandsstatus
    abgeleitet — genau die Kopplung, die bis hierher fest verdrahtet war.
    Gespeicherte Dateien rechnen damit unveraendert weiter; neu ist nur, dass
    man sie jetzt aufloesen KANN.
  */
  kvErwerb: h.kvErwerb ?? (h.kvStatus === 'pkv' ? 'pkv' as const : 'gesetzlich' as const),
  // Die Praemie stand bis 2026 unmittelbar im Haushalt. Steht im neuen Block
  // noch nichts, wandert der alte Wert dorthin — sonst faende ein
  // gespeichertes PKV-Szenario seine Praemie nicht wieder.
  pkv: h.pkv.praemieMonat > 0 || !pkvPraemieMonat
    ? h.pkv
    : { ...h.pkv, praemieMonat: pkvPraemieMonat },
  // Der alte Schalter bedeutete "ALLE Kinder bis 25". Genau das wird je Kind
  // eingetragen, damit die Rechnung Zahl fuer Zahl dieselbe bleibt wie vor
  // der Aenderung — eine stille Kuerzung beim Laden waere schlimmer als die
  // zu grosszuegige Altregel. Korrigieren kann der Nutzer danach je Kind.
  kinder: h.kinder.length > 0
    ? h.kinder
    : (kinderGeburtsjahre ?? []).map((geburtsjahr) => ({
        geburtsjahr,
        ausbildungBisJahr: kinderInAusbildung
          ? geburtsjahr + KINDERZULAGE_BIS_ALTER_AUSBILDUNG
          : undefined,
      })),
}));

export const annahmenSchema = z.object({
  inflation: z.number().min(-0.1).max(0.2).default(0.02),
  /*
    Rentenanpassung 1,5 % pro Jahr (bis November 2026: 1 %) — zwischen den
    Hochrechnungen der Renteninformation mit 1 % und 2 %. Die Fortschreibung
    des Steuertarifs folgt ihr wie beim Umstellen im Rechner
    (`annahmenKoppeln`), deshalb steht sie auf demselben Wert.
  */
  rentendynamik: z.number().min(-0.1).max(0.2).default(0.015),
  tarifIndex: z.number().min(0).max(0.2).default(0.015),
  gehaltsdynamik: z.number().min(-0.1).max(0.2).default(0.02),
});

export const einkommenHeuteSchema = z.object({
  modus: z.enum(['brutto', 'netto', 'besoldung', 'selbststaendig']).default('netto'),
  betrag: z.number().min(0).default(2500),
  auszahlungen: z.number().min(12).max(14).default(12),
  besoldungsgruppe: z.string().default('A13'),
  besoldungsstufe: z.number().int().min(1).max(12).default(4),
  besoldungsland: z.string().default('Baden-Württemberg'),

  /**
   * Zahlt der Selbststaendige in die gesetzliche Rentenversicherung ein?
   *
   * EIN Schalter plus EIN Beitragsfeld statt einer Auswahl aus drei
   * Zustaenden: Pflichtversicherte (Handwerker, Kuenstlersozialkasse) lassen
   * die Vorbelegung mit dem vollen Satz stehen, freiwillig Versicherte
   * tragen ihren tatsaechlich gewaehlten Beitrag ein. Die Unterscheidung
   * "pflicht oder freiwillig" koennen viele Nutzer selbst nicht sicher
   * treffen — der Beitrag steht dagegen auf ihrem Kontoauszug.
   */
  grvPflicht: z.boolean().default(false),
  /** Monatlicher eigener Beitrag zur gesetzlichen Rentenversicherung */
  grvBeitragMonat: z.number().min(0).default(0),
});

export const planerSchema = z.object({
  startkapital: z.number().min(0).default(0),
  dauerJahre: z.number().int().min(1).max(60).default(25),
  rendite: z.number().min(-1).max(1).default(0.02),
  dynamik: z.number().min(-1).max(1).default(0),
  insNettoEinrechnen: z.boolean().default(false),
});

/**
 * Ein zur Pruefung ausgewaehlter Vertrag im Vertrags-TUEV.
 *
 * Das Feld ist NEU. Es traegt deshalb `.default([])` im Szenario — sonst
 * liessen sich frueher gespeicherte Szenarien und Exportdateien nicht mehr
 * einlesen.
 */
export const tuevPositionSchema = z.object({
  id: z.string().min(1).max(64),
  /** Verweis auf den geprueften Vertrag */
  vertragId: z.string().min(1).max(64),
  beitragMonat: z.number().min(0).max(100_000).default(100),
  dynamik: z.number().min(-1).max(1).default(0),
  agZuschussMonat: z.number().min(0).max(100_000).default(0),
  kinder: z.array(z.object({
    id: z.string().min(1).max(64),
    geburtsjahr: z.number().int().min(1900).max(2200),
  })).max(10).default([]),
  beginnJahr: z.number().int().min(1900).max(2200).default(new Date().getFullYear()),
  /**
   * Genaues Beginndatum (TT.MM.JJJJ). Gerechnet wird ab dessen MONAT —
   * Beitraege fliessen monatlich, der Tag aendert nichts.
   *
   * Optional, damit frueher gespeicherte Szenarien weiter laden: Fehlt es,
   * gilt der 01.01. von `beginnJahr`. `beginnJahr` wird bei jeder Aenderung
   * mitgefuehrt und bleibt damit die Jahreszahl fuer alles, was nur sie braucht.
   */
  beginnDatum: z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/).optional(),
  /**
   * Fruehere Beitragsstufen, aeltere zuerst — etwa vor einem
   * Arbeitgeberwechsel. `bis` ist der LETZTE Monat, in dem dieser Beitrag
   * floss; danach gilt die naechste Stufe bzw. der laufende Beitrag oben.
   * Beitrag wie oben als GESAMTbeitrag, der AG-Anteil darin.
   */
  fruehereBeitraege: z.array(z.object({
    bis: z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/),
    beitragMonat: z.number().min(0).max(100_000),
    agZuschussMonat: z.number().min(0).max(100_000).default(0),
  })).max(5).default([]),
  /**
   * Bis wann Beitraege fliessen (TT.MM.JJJJ, der Monat zaehlt mit) — danach
   * ruht der Vertrag bis zur Auszahlung. Vorbelegt bei der Kinderpolice mit
   * dem 18. Geburtstag. Fehlt es, wird bis zum Rentenbeginn gezahlt — wie
   * bisher.
   */
  beitragBis: z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/).optional(),
  /**
   * DYNAMISCHER VERTRAG: der Beitrag zu Vertragsbeginn, wenn er seither
   * gestiegen ist. `beitragMonat` ist dann der HEUTIGE Beitrag; die Jahre
   * dazwischen steigen gleichmaessig, und `dynamik` gilt erst fuer die
   * Zukunft. Ohne die Angabe gilt `beitragMonat` ab Beginn und `dynamik` von
   * dort an — wie vor der Einfuehrung des Felds; gespeicherte Faelle rechnen
   * unveraendert.
   */
  anfangsbeitragMonat: z.number().min(0).max(100_000).optional(),
  /**
   * Was der Vertrag leistet, wenn ab heute kein Beitrag mehr fliesst: die
   * „beitragsfreie Rente" der Standmitteilung, brutto im Monat. Steht am
   * Vertrag keine Rente, sondern nur eine Kapitalauszahlung, ist es das
   * beitragsfreie Kapital. Damit bewertet der TUEV das schon Gezahlte und die
   * kuenftigen Beitraege getrennt.
   */
  beitragsfrei: z.number().min(0).max(100_000_000).optional(),
  /**
   * BEITRAGSFREI STELLEN UND NEU ABSCHLIESSEN: der Vertrag, in den der
   * Beitrag stattdessen fliessen soll — gerechnet wie ein Angebot im
   * Loesungsvergleich, aber gegen die Weiterzahlung DIESES Vertrags
   * gestellt. Braucht `beitragsfrei`: Ohne zu wissen, was vom alten Vertrag
   * bleibt, gibt es nichts zu vergleichen.
   */
  neuerVertrag: z.object({
    loesung: z.enum(['bav', 'avd', 'basis', 'privat']),
    /** Anbieter und Tarif, frei */
    name: z.string().max(120).default(''),
    beitragMonat: z.number().min(0).max(100_000).default(0),
    /** Nur bAV: Zuschuss des Arbeitgebers im Monat, zusaetzlich zum Beitrag */
    agZuschussMonat: z.number().min(0).max(100_000).default(0),
    dynamik: z.number().min(-1).max(1).default(0),
    /** Rente laut Angebot zum Rentenbeginn, brutto im Monat */
    renteMonat: z.number().min(0).max(1_000_000).default(0),
  }).optional(),
  lebenserwartung: z.number().int().min(60).max(120).default(85),
  /** Zusaetzlich Rente gegen Kapital gegenueberstellen */
  vergleichen: z.boolean().default(false),
  /**
   * Die NETTO-Kapitalauszahlung, die der Anbieter alternativ zur Rente
   * leisten wuerde. Ohne diese Angabe ist der Vergleich sinnlos: man
   * vergliche die Rente mit ihrer eigenen Auszahlungssumme.
   */
  vergleichKapitalNetto: z.number().min(0).max(100_000_000).default(0),
});

/**
 * Ein Angebot im Loesungsvergleich: ein Vertrag, den es noch nicht gibt.
 *
 * Getrennt von `vertraege`, weil ein Angebot nicht in die Gesamtuebersicht
 * gehoert — es ist eine Moeglichkeit, keine Vorsorge. Gerechnet wird es wie
 * ein Vertrag im Vertrags-TUEV: der Beitrag gegen die Rente, die der Anbieter
 * nennt, beides netto.
 */
export const angebotSchema = z.object({
  id: z.string().min(1).max(64),
  loesung: z.enum(['bav', 'avd', 'basis', 'privat']),
  /** Anbieter und Tarif, frei */
  name: z.string().max(120).default(''),
  inhaber: z.enum(['A', 'B']).default('A'),
  /**
   * Der eigene Beitrag im Monat: bei der bAV die Bruttoumwandlung, beim
   * Altersvorsorgedepot der Eigenbeitrag (die Zulagen kommen dazu).
   */
  beitragMonat: z.number().min(0).max(100_000).default(0),
  /** Nur bAV: Zuschuss des Arbeitgebers im Monat */
  agZuschussMonat: z.number().min(0).max(100_000).default(0),
  dynamik: z.number().min(-1).max(1).default(0),
  /** Garantierte bzw. erwartete Monatsrente zum Rentenbeginn, brutto */
  renteMonat: z.number().min(0).max(1_000_000).default(0),
  /**
   * Kapitalabfindung laut Angebot, brutto, einmalig zum Rentenbeginn — statt
   * der Rente. Nur bei bAV und privater Rentenversicherung; Basisrente und
   * Altersvorsorgedepot kennen keine volle Kapitalauszahlung.
   */
  kapital: z.number().min(0).max(100_000_000).default(0),
  /**
   * Unveraendert aus dem Vorschlag uebernommen. Ein solches Angebot weicht,
   * wenn ein neuer Vorschlag uebernommen wird — auch mit Anbieter, den der
   * Vorschlag von Hand mitgebracht hat. Jede Aenderung am Angebot nimmt die
   * Marke weg: Dann gehoert es dem Berater.
   */
  ausVorschlag: z.boolean().default(false),
});

/**
 * Was dem Kunden bei der Vorsorge wichtig ist — die vier Fragen vor dem
 * Vorschlag (`loesungsmix` im Rechenkern). Jede Antwort fehlt, bis sie
 * gegeben ist: Ein Vorschlag aus vorbelegten Antworten waere keiner, der
 * zum Kunden passt. Ein unbrauchbarer Wert faellt weg, statt den ganzen
 * Plan unlesbar zu machen.
 */
export const mixWuenscheSchema = z.object({
  /** Vor der Rente an das Geld kommen: nein, einen Teil, moeglichst alles */
  verfuegbar: z.enum(['nein', 'teil', 'ja']).optional().catch(undefined),
  /** Im Alter: lebenslange Rente, offen, Kapital */
  auszahlung: z.enum(['rente', 'offen', 'kapital']).optional().catch(undefined),
  /** Zulagen und Steuervorteile mitnehmen */
  foerderung: z.enum(['ja', 'nein']).optional().catch(undefined),
  /** Den Arbeitgeber einbinden (Betriebsrente) */
  arbeitgeber: z.enum(['ja', 'nein']).optional().catch(undefined),
});

/**
 * DER VORSCHLAG VON HAND: Der Berater traegt selbst ein, welche Loesung wie
 * viel bekommt — statt der Verteilung, die aus den Antworten entsteht
 * (`loesungsmixEigen` im Rechenkern). Je Loesung hoechstens eine Zeile.
 *
 * `aktiv` entscheidet, was gilt: Mit `false` zaehlen wieder die Antworten.
 * Der Betrag ist der Netto-Aufwand oder — `brutto` — der Beitrag (bAV: die
 * Umwandlung, Depot: der Eigenbeitrag), je nachdem, welches Feld zuletzt
 * ausgefuellt wurde.
 */
export const eigenerVorschlagSchema = z.object({
  aktiv: z.boolean().default(false),
  teile: z.array(z.object({
    loesung: z.enum(['bav', 'avd', 'basis', 'privat']),
    betragMonat: z.number().min(0).max(100_000).default(0),
    vorgabe: z.enum(['netto', 'brutto']).default('netto'),
    /** Anbieter und Tarif, frei — geht mit dem Vorschlag in das Angebot */
    name: z.string().max(120).default(''),
  })).max(4).default([]),
});

/**
 * Die Loesungen: der Beitrag, die Wuensche des Kunden, aus denen der
 * Vorschlag entsteht, und die erfassten Angebote. `.default({})`, damit
 * frueher gespeicherte Dateien weiter laden.
 */
export const loesungenSchema = z.object({
  /**
   * Was vorgegeben ist: der Netto-Aufwand („was wird aus 100 € netto?")
   * oder der Beitrag („was kosten 100 € Beitrag netto?").
   */
  vorgabe: z.enum(['netto', 'brutto']).default('netto'),
  /** Was der Kunde im Monat netto aufwenden will */
  nettoMonat: z.number().min(0).max(100_000).default(100),
  /** Der Beitrag im Monat bei Brutto-Vorgabe — je Lösung derselbe */
  bruttoMonat: z.number().min(0).max(100_000).default(100),
  /** Arbeitgeberzuschuss zur Entgeltumwandlung: als Anteil der Umwandlung oder als fester Betrag */
  agZuschussArt: z.enum(['prozent', 'festbetrag']).default('prozent'),
  /** Arbeitgeberzuschuss als Anteil — mindestens der Pflichtzuschuss */
  agZuschussQuote: z.number().min(0).max(1).default(0.15),
  /** Arbeitgeberzuschuss als fester Betrag im Monat — mindestens gilt der Pflichtzuschuss */
  agZuschussFestMonat: z.number().min(0).max(10_000).default(0),
  lebenserwartung: z.number().int().min(60).max(120).default(85),
  /** Was dem Kunden wichtig ist — `.default({})`: frueher gespeicherte Plaene haben noch keine Antworten */
  wuensche: mixWuenscheSchema.default({}),
  /**
   * Die von Hand eingetragene Verteilung. `.default({})`: frueher gespeicherte
   * Plaene haben keine; ein unbrauchbarer Wert faellt weg, statt den ganzen
   * Plan unlesbar zu machen — dann gilt wieder der Vorschlag aus den Antworten.
   */
  eigen: eigenerVorschlagSchema.default({}).catch({ aktiv: false, teile: [] }),
  angebote: z.array(angebotSchema).max(12).default([]),
  /**
   * Die angenommenen Angebote, als IDs aus `angebote`. Mit „Lösungen
   * annehmen“ werden aus Alternativen Entscheidungen: Die Etappe „Abschluss“
   * rechnet sie GEMEINSAM ins Ergebnis. Eine ID ohne Angebot zaehlt nicht.
   *
   * Antragsangaben wie Bezugsrecht oder Bankverbindung gehoeren NICHT ins
   * Szenario — es liegt im Browser und geht in jeden Export. Sie werden
   * nirgends gespeichert (`antrag.ts`). Frueher stand hier `antrag`, die ID
   * eines gespeicherten Antrags; in alten Plaenen faellt sie beim Laden weg.
   */
  angenommen: z.array(z.string().min(1).max(64)).max(12).default([]),
});

export const szenarioSchema = z.object({
  schemaVersion: z.literal(1),
  haushalt: haushaltSchema,
  annahmen: annahmenSchema,
  einkommenHeute: einkommenHeuteSchema,
  personen: z.array(personSchema).min(1).max(2),
  vertraege: z.array(vertragSchema).max(50).default([]),
  /**
   * true: je Partner ein eigenes Einkommen (einkommenHeute fuer A,
   * einkommenPartner fuer B). false: ein Haushaltsbetrag, der fuer die
   * Sozialabgaben haelftig auf beide verteilt wird.
   * .default(false), damit frueher gespeicherte Dateien weiter laden.
   */
  einkommenGetrennt: z.boolean().default(false),
  einkommenPartner: einkommenHeuteSchema.default({}),

  planer: planerSchema,
  tuev: z.array(tuevPositionSchema).max(20).default([]),
  loesungen: loesungenSchema.default({}),

  /**
   * Was am Fall noch OFFEN ist: vorbelegte Angaben, die niemand geprueft hat
   * ('personen.A.geburtsdatum', 'haushalt.zielNettoHeute'), und Schritte,
   * die noch fehlen ('vertraege', 'auswertung').
   *
   * Absichtlich OHNE Vorgabe: Fehlt das Feld, stammt der Fall aus einer
   * frueheren Fassung — dann weiss niemand, was davon Beispiel war, und die
   * Anwendung leitet es aus dem Vergleich mit den Standardwerten ab. Eine
   * leere Liste dagegen heisst: alles geprueft.
   */
  offen: z.array(z.string().max(80)).max(80).optional(),
});

export type SzenarioInput = z.input<typeof szenarioSchema>;
export type SzenarioParsed = z.output<typeof szenarioSchema>;
