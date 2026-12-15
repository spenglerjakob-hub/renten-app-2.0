import {
  angebotLesen, beratungLesen, type BeratungDaten, type BeratungStatus, type FirmenAngebot,
} from '@renten/schema';
import { supabase } from './supabase';
import { useZugang } from '../store/zugang';
import { zufallsname } from './check';
import { nachweisAus } from './unterschrift-link';
import { versorgungsordnungAus, type Versorgungsordnung } from './bav-versorgungsordnung';

/**
 * bAV-Mitarbeiterberatung im Konto: Firmen (`bav_firmen`), Beratungen
 * (`bav_beratungen`) und Firmenlogos (Bucket `bav-firmenlogos`), Migration
 * 20261021120000.
 *
 * Gesehen wird nur, was dem angemeldeten Berater gehoert — und Firmen, die
 * ein Kollege fuer sein Buero freigegeben hat, mit allen ihren Beratungen
 * (`bav-gemeinsam.ts`). Das regelt die Datenbank (Row Level Security).
 * Gelesenes JSON geht durch das Schema (`angebotLesen`, `beratungLesen`):
 * Was nicht passt, bekommt seine Vorgabe.
 *
 * Ein Logo liegt unter <Nutzer-ID>/<Firma>-<24 hex>.png|webp. Ein neues
 * bekommt einen neuen Namen — die Policies erlauben kein Ueberschreiben.
 *
 * Die Unterschrift am Bildschirm (Migration 20261023120000): Bei der ersten
 * Unterschrift werden die Unterlagen festgeschrieben (`bav_unterlagen`), die
 * Unterschriften stehen in `bav_unterschriften`. Geaendert wird dort nichts,
 * nur als Ganzes geloescht. Per Link (Migration 20261102120000) schreibt
 * schon das Erstellen des Links die Unterlagen fest; unterschreibt der
 * Mitarbeiter, traegt die Datenbank seine Unterschrift mit Nachweis ein.
 */
export const FIRMENLOGO_BUCKET = 'bav-firmenlogos';

export interface Firma {
  id: string;
  name: string;
  angebot: FirmenAngebot;
  /** Pfad im Bucket, oder null */
  logoPfad: string | null;
  /** Die geltende Versorgungsordnung (PDF im Bucket), oder null — `bav-versorgungsordnung.ts` */
  versorgungsordnung: Versorgungsordnung | null;
  geaendertAm: string;
  /** Wer die Firma angelegt hat: Er pflegt das Angebot und gibt sie frei. */
  besitzer: string;
  /** Gehoert die Firma dem angemeldeten Berater? Sonst hat ein Kollege sie freigegeben. */
  eigene: boolean;
  /** Das Buero, fuer das die Firma freigegeben ist — oder null */
  buero: string | null;
  /** Die Agentur, zu der die Firma gehoert (bAV-Verwaltung) — oder null */
  agentur: string | null;
  /**
   * Darf der angemeldete Berater Angebot, Name und Logo aendern? Wer sie
   * angelegt hat — und bei einer Firma einer Agentur die Verwaltung und die
   * Mitglieder dieser Agentur.
   */
  aenderbar: boolean;
}

export interface Beratung {
  id: string;
  firma: string;
  mitarbeiter: string;
  status: BeratungStatus;
  /** JJJJ-MM-TT, oder null */
  beratenAm: string | null;
  daten: BeratungDaten;
  geaendertAm: string;
  /** Wer sie angelegt hat — loeschen duerfen sie er und wer die Firma angelegt hat. */
  besitzer: string;
  /** Hat der angemeldete Berater sie angelegt? */
  eigene: boolean;
}

/** Stand der Beratungen einer Firma — fuer die Liste. */
export type Stand = Record<BeratungStatus, number>;

export type UnterschriftPerson = 'mitarbeiter' | 'berater';
export type UnterlagenArt = 'protokoll' | 'vereinbarung' | 'verzicht';
/** Am Bildschirm des Beraters oder per Link auf dem Geraet des Mitarbeiters */
export type UnterschriftKanal = 'bildschirm' | 'link';

/** Was die Datenbank zur Unterschrift per Link festhaelt — alle Zeitpunkte von ihr. */
export interface Nachweis {
  linkErstelltAm?: string;
  /** Name aus „Ihr Auftritt“, sonst die E-Mail des Beraters */
  linkErstelltVon?: string;
  /** Wann der Code zum ersten Mal stimmte */
  geoeffnetAm?: string;
  /** Beim Unterschreiben erneut bestaetigt */
  codeBestaetigtAm?: string;
  ip?: string;
  /** Die ganze Kette x-forwarded-for */
  weiterleitung?: string;
  browser?: string;
  /** Die Seite, auf der der Link erstellt wurde */
  adresse?: string;
  pruefsummen: Partial<Record<UnterlagenArt, string>>;
}

export interface Unterschrift {
  person: UnterschriftPerson;
  name: string;
  /** Der Linienzug als SVG-Pfad */
  zug: string;
  /** Welche Unterlagen sie abdeckt — von der Datenbank gesetzt */
  dokumente: UnterlagenArt[];
  /** Zeitpunkt der Datenbank */
  unterschriebenAm: string;
  kanal: UnterschriftKanal;
  /** Nur per Link */
  nachweis: Nachweis | null;
}

/** Die festgeschriebenen Unterlagen einer Beratung — ohne das HTML, das kommt erst zum Drucken. */
export interface Unterlagen {
  beratung: string;
  erstelltAm: string;
  /** SHA-256 je Dokument, von der Datenbank gerechnet */
  pruefsummen: Partial<Record<UnterlagenArt, string>>;
  unterschriften: Unterschrift[];
  /** Die Versorgungsordnung der Firma, wie sie beim Festschreiben beilag — oder null */
  versorgungsordnung: Versorgungsordnung | null;
}

// Firmen mit allen Spalten: So laeuft die App auch gegen eine Datenbank, die die Spalte `buero` (Migration
// 20261027160000) noch nicht hat — Test- und Live-Seite teilen sie, ausgeliefert wird getrennt.
const FIRMA_SPALTEN = '*';
const BERATUNG_SPALTEN = 'id, firma, mitarbeiter, status, beraten_am, daten, geaendert_am, besitzer';

interface FirmaZeile {
  id: string; name: string; angebot: unknown; logo: string | null; geaendert_am: string; besitzer: string; buero?: string | null;
  agentur?: string | null; versorgungsordnung?: unknown;
}
interface BeratungZeile {
  id: string; firma: string; mitarbeiter: string; status: string; beraten_am: string | null; daten: unknown; geaendert_am: string;
  besitzer: string;
}

/**
 * Wer eine Firma einer Agentur SIEHT, darf sie auch aendern: die Verwaltung
 * und die Mitglieder der Agentur (so die Regeln der Datenbank). Die eine
 * Ausnahme: Sie ist zusaetzlich fuers Buero freigegeben — dann sieht sie auch
 * ein Kollege, der nicht zur Agentur gehoert. Nur dafuer wird der Zugang
 * gefragt; im Regelfall haengt die Antwort nicht an ihm (und damit nicht an
 * einem Zwischenspeicher, der die Agentur noch nicht kennt).
 */
function agenturRecht(agentur: string | null, buero: string | null): boolean {
  if (agentur === null) return false;
  if (buero === null) return true;
  const z = useZugang.getState().zugang;
  return !!z && (z.verwalter || z.agentur === agentur);
}

/** `ich`: der angemeldete Berater — ohne Sitzung gehoert ihm nichts. */
const firmaAus = (z: FirmaZeile, ich: string | null): Firma => {
  const eigene = ich !== null && z.besitzer === ich;
  const buero = typeof z.buero === 'string' && z.buero !== '' ? z.buero : null;
  const agentur = typeof z.agentur === 'string' && z.agentur !== '' ? z.agentur : null;
  return {
    id: z.id, name: z.name, angebot: angebotLesen(z.angebot),
    logoPfad: typeof z.logo === 'string' && z.logo !== '' ? z.logo : null,
    versorgungsordnung: versorgungsordnungAus(z.versorgungsordnung),
    geaendertAm: z.geaendert_am,
    besitzer: z.besitzer, eigene, buero, agentur,
    aenderbar: eigene || (ich !== null && agenturRecht(agentur, buero)),
  };
};

const STATUS: readonly BeratungStatus[] = ['offen', 'teilnahme', 'verzicht'];
const statusAus = (s: string): BeratungStatus => (STATUS as readonly string[]).includes(s) ? s as BeratungStatus : 'offen';

const beratungAus = (z: BeratungZeile, ich: string | null): Beratung => ({
  id: z.id, firma: z.firma, mitarbeiter: z.mitarbeiter, status: statusAus(z.status),
  beratenAm: z.beraten_am, daten: beratungLesen(z.daten), geaendertAm: z.geaendert_am,
  besitzer: z.besitzer, eigene: ich !== null && z.besitzer === ich,
});

async function nutzerId(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Laufende Speicherungen von Beratungen. Wer danach Beratungen liest, wartet
 * auf sie — so zeigt die Liste nach „Zurueck“ den neuen Stand, auch wenn die
 * Beratung erst beim Verlassen gespeichert wurde.
 */
const laufend = new Set<Promise<boolean>>();
const laufendeAbwarten = () => Promise.allSettled([...laufend]);
/** Vor dem Festschreiben: Keine aeltere Speicherung darf den neuesten Stand noch ueberholen. */
export const speicherungenAbwarten = laufendeAbwarten;

/** Ein Name auf die Grenze der Datenbank gekappt — leer wird er abgewiesen. */
const name120 = (s: string) => s.trim().slice(0, 120);

// --- Firmen --------------------------------------------------------------

export async function firmenLaden(): Promise<Firma[] | 'fehler'> {
  if (!supabase) return 'fehler';
  const ich = await nutzerId();
  try {
    const { data, error } = await supabase.from('bav_firmen').select(FIRMA_SPALTEN).order('name');
    return error ? 'fehler' : (data as FirmaZeile[]).map((z) => firmaAus(z, ich));
  } catch {
    return 'fehler';
  }
}

/** null: gibt es nicht (oder nicht fuer dieses Konto). */
export async function firmaLaden(id: string): Promise<Firma | null | 'fehler'> {
  if (!supabase) return 'fehler';
  const ich = await nutzerId();
  try {
    const { data, error } = await supabase.from('bav_firmen').select(FIRMA_SPALTEN).eq('id', id).maybeSingle();
    if (error) return 'fehler';
    return data ? firmaAus(data as FirmaZeile, ich) : null;
  } catch {
    return 'fehler';
  }
}

/**
 * 'grenze': hoechstens 200 Firmen je Konto bzw. 500 je Agentur.
 *
 * `agentur`: die Agentur, in der die Verwaltung die Firma anlegt. Ein
 * Mitglied einer Agentur braucht sie nicht zu nennen — seine Firmen legt die
 * Datenbank in seine Agentur. Die Spalte wird nur mitgeschickt, wenn sie
 * gebraucht wird: so laeuft das Anlegen auch gegen eine Datenbank ohne sie.
 */
export async function firmaAnlegen(
  name: string, angebot: FirmenAngebot, agentur: string | null = null,
): Promise<Firma | 'fehler' | 'grenze'> {
  if (!supabase || name120(name) === '') return 'fehler';
  const ich = await nutzerId();
  try {
    const { data, error } = await supabase.from('bav_firmen')
      .insert({ name: name120(name), angebot, ...(agentur ? { agentur } : {}) })
      .select(FIRMA_SPALTEN).single();
    if (error) return error.code === '23514' && /(200|500) Firmen/.test(error.message) ? 'grenze' : 'fehler';
    return firmaAus(data as FirmaZeile, ich);
  } catch {
    return 'fehler';
  }
}

/** Eine Firma einer Agentur zuordnen oder herausnehmen (`null`) — nur die bAV-Verwaltung. */
export async function firmaAgenturSetzen(id: string, agentur: string | null): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.from('bav_firmen').update({ agentur }).eq('id', id).select('id, agentur');
    const zeile = (data ?? [])[0] as { agentur?: string | null } | undefined;
    // Wer nicht zur Verwaltung gehoert, trifft die Zeile, aber die Agentur bleibt: das ist kein Erfolg.
    return !error && zeile !== undefined && (zeile.agentur ?? null) === agentur;
  } catch {
    return false;
  }
}

/** false auch, wenn keine Zeile getroffen wurde — aendern darf, wem `aenderbar` es sagt. */
export async function firmaSpeichern(f: Pick<Firma, 'id' | 'name' | 'angebot' | 'logoPfad'>): Promise<boolean> {
  if (!supabase || name120(f.name) === '') return false;
  try {
    const { data, error } = await supabase.from('bav_firmen')
      .update({ name: name120(f.name), angebot: f.angebot, logo: f.logoPfad })
      .eq('id', f.id).select('id');
    return !error && (data ?? []).length > 0;
  } catch {
    return false;
  }
}

/** Firma, ihre Beratungen (Kaskade, auch die der Kollegen) und ihre Logos entfernen — nur wer sie angelegt hat. */
export async function firmaLoeschen(id: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.from('bav_firmen').delete().eq('id', id).select('id');
    if (error || (data ?? []).length === 0) return false;
  } catch {
    return false;
  }
  await firmenlogosAufraeumen(id, null);
  return true;
}

/** Wie viele Beratungen je Firma offen, mit Teilnahme oder mit Verzicht sind. */
export async function staendeLaden(): Promise<Record<string, Stand> | 'fehler'> {
  if (!supabase) return 'fehler';
  await laufendeAbwarten();
  try {
    const { data, error } = await supabase.from('bav_beratungen').select('firma, status');
    if (error) return 'fehler';
    const stand: Record<string, Stand> = {};
    for (const z of data as { firma: string; status: string }[]) {
      const s = (stand[z.firma] ??= { offen: 0, teilnahme: 0, verzicht: 0 });
      s[statusAus(z.status)] += 1;
    }
    return stand;
  } catch {
    return 'fehler';
  }
}

// --- Beratungen ----------------------------------------------------------

export async function beratungenLaden(firma: string): Promise<Beratung[] | 'fehler'> {
  if (!supabase) return 'fehler';
  await laufendeAbwarten();
  const ich = await nutzerId();
  try {
    const { data, error } = await supabase.from('bav_beratungen').select(BERATUNG_SPALTEN)
      .eq('firma', firma).order('erstellt_am');
    return error ? 'fehler' : (data as BeratungZeile[]).map((z) => beratungAus(z, ich));
  } catch {
    return 'fehler';
  }
}

export async function beratungLaden(id: string): Promise<Beratung | null | 'fehler'> {
  if (!supabase) return 'fehler';
  await laufendeAbwarten();
  const ich = await nutzerId();
  try {
    const { data, error } = await supabase.from('bav_beratungen').select(BERATUNG_SPALTEN).eq('id', id).maybeSingle();
    if (error) return 'fehler';
    return data ? beratungAus(data as BeratungZeile, ich) : null;
  } catch {
    return 'fehler';
  }
}

export async function beratungAnlegen(firma: string, daten: BeratungDaten): Promise<Beratung | 'fehler'> {
  if (!supabase) return 'fehler';
  const ich = await nutzerId();
  try {
    const { data, error } = await supabase.from('bav_beratungen')
      .insert({ firma, mitarbeiter: name120(daten.angaben.name), status: daten.entscheidung.status, daten })
      .select(BERATUNG_SPALTEN).single();
    return error ? 'fehler' : beratungAus(data as BeratungZeile, ich);
  } catch {
    return 'fehler';
  }
}

/**
 * Name und Status stehen zusaetzlich in eigenen Spalten — fuer Liste und
 * Uebersicht. Sie kommen immer aus den Daten, damit beides nie auseinanderlaeuft.
 */
export function beratungSpeichern(id: string, daten: BeratungDaten): Promise<boolean> {
  const db = supabase;
  if (!db) return Promise.resolve(false);
  const status = daten.entscheidung.status;
  const beratenAm = status === 'offen' ? null : isoAusDe(daten.entscheidung.datum) ?? new Date().toISOString().slice(0, 10);
  const speichern = (async () => {
    try {
      const { error } = await db.from('bav_beratungen')
        .update({ mitarbeiter: name120(daten.angaben.name), status, beraten_am: beratenAm, daten })
        .eq('id', id);
      return !error;
    } catch {
      return false;
    }
  })();
  laufend.add(speichern);
  void speichern.finally(() => laufend.delete(speichern));
  return speichern;
}

/** Nur wer sie angelegt hat, und wer die Firma angelegt hat — sonst trifft es keine Zeile: false. */
export async function beratungLoeschen(id: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase.from('bav_beratungen').delete().eq('id', id).select('id');
    return !error && (data ?? []).length > 0;
  } catch {
    return false;
  }
}

/** TT.MM.JJJJ → JJJJ-MM-TT, oder null. */
export function isoAusDe(de: string): string | null {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(de);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// --- Firmenlogos ---------------------------------------------------------

export type LogoFehler = 'zu-gross' | 'typ' | 'fehler';

/** Liefert den Pfad des neuen Logos. Die Firma muss schon gespeichert sein (Policy). */
export async function firmenlogoHochladen(firma: string, blob: Blob): Promise<string | LogoFehler> {
  const id = await nutzerId();
  if (!supabase || !id) return 'fehler';
  const endung = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : null;
  if (!endung) return 'typ';
  const pfad = `${id}/${firma}-${zufallsname()}.${endung}`;
  try {
    const { error } = await supabase.storage.from(FIRMENLOGO_BUCKET).upload(pfad, blob, {
      contentType: blob.type, upsert: false, cacheControl: '31536000',
    });
    if (!error) return pfad;
    const e = error as { status?: number; statusCode?: string; code?: string };
    const status = Number(e.statusCode) || e.status;
    if (status === 413 || e.code === 'EntityTooLarge') return 'zu-gross';
    if (status === 415 || e.code === 'InvalidMimeType') return 'typ';
    return 'fehler';
  } catch {
    return 'fehler';
  }
}

/** Das Logo zum Anzeigen und Drucken: als Object-URL, gelesen mit der eigenen Anmeldung. */
export async function firmenlogoLaden(pfad: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.storage.from(FIRMENLOGO_BUCKET).download(pfad);
    return error || !data ? null : URL.createObjectURL(data);
  } catch {
    return null;
  }
}

/** Die Logos einer Firma ausser `behalten` entfernen. Was hier nicht klappt, raeumt `konto-loeschen` ab. */
export async function firmenlogosAufraeumen(firma: string, behalten: string | null): Promise<void> {
  const id = await nutzerId();
  if (!supabase || !id) return;
  try {
    const { data } = await supabase.storage.from(FIRMENLOGO_BUCKET).list(id, { limit: 1000, search: firma });
    const weg = (data ?? [])
      .map((d) => `${id}/${d.name}`)
      .filter((p) => p.startsWith(`${id}/${firma}-`) && p !== behalten);
    if (weg.length > 0) await supabase.storage.from(FIRMENLOGO_BUCKET).remove(weg);
  } catch {
    /* naechstes Mal */
  }
}

// --- Unterschriften --------------------------------------------------------

const PERSONEN: readonly UnterschriftPerson[] = ['mitarbeiter', 'berater'];
const ARTEN: readonly UnterlagenArt[] = ['protokoll', 'vereinbarung', 'verzicht'];
const istPerson = (x: unknown): x is UnterschriftPerson => (PERSONEN as readonly unknown[]).includes(x);
const istArt = (x: unknown): x is UnterlagenArt => (ARTEN as readonly unknown[]).includes(x);

interface UnterschriftZeile {
  person: unknown; name: string; zug: string; dokumente: unknown; unterschrieben_am: string; kanal?: unknown; nachweis?: unknown;
}
interface UnterlagenZeile {
  beratung: string; erstellt_am: string; pruefsummen: unknown; versorgungsordnung?: unknown; bav_unterschriften: UnterschriftZeile[] | null;
}

const unterschriftAus = (z: UnterschriftZeile): Unterschrift | null => (istPerson(z.person) ? {
  person: z.person, name: z.name, zug: z.zug,
  dokumente: Array.isArray(z.dokumente) ? z.dokumente.filter(istArt) : [],
  unterschriebenAm: z.unterschrieben_am,
  kanal: z.kanal === 'link' ? 'link' : 'bildschirm',
  nachweis: z.kanal === 'link' ? nachweisAus(z.nachweis) : null,
} : null);

function unterlagenAus(z: UnterlagenZeile): Unterlagen {
  const p = z.pruefsummen && typeof z.pruefsummen === 'object' ? z.pruefsummen as Record<string, unknown> : {};
  const pruefsummen: Unterlagen['pruefsummen'] = {};
  for (const a of ARTEN) {
    const wert = p[a];
    if (typeof wert === 'string') pruefsummen[a] = wert;
  }
  const unterschriften = (z.bav_unterschriften ?? [])
    .map(unterschriftAus)
    .filter((u): u is Unterschrift => u !== null)
    .sort((a, b) => PERSONEN.indexOf(a.person) - PERSONEN.indexOf(b.person));
  return { beratung: z.beratung, erstelltAm: z.erstellt_am, pruefsummen, unterschriften, versorgungsordnung: versorgungsordnungAus(z.versorgungsordnung) };
}

// Unterschriften mit allen Spalten — wie bei den Firmen: So laeuft die App auch gegen eine Datenbank, die Kanal
// und Nachweis (Migration 20261102120000) noch nicht hat.
const UNTERLAGEN_SPALTEN = 'beratung, erstellt_am, pruefsummen, versorgungsordnung, bav_unterschriften(*)';

/** Der Stand der Unterschriften einer Beratung, ohne das HTML — null: nicht unterschrieben. */
export async function unterlagenLaden(beratung: string): Promise<Unterlagen | null | 'fehler'> {
  if (!supabase) return 'fehler';
  try {
    const { data, error } = await supabase.from('bav_unterlagen').select(UNTERLAGEN_SPALTEN).eq('beratung', beratung).maybeSingle();
    if (error) return 'fehler';
    return data ? unterlagenAus(data as unknown as UnterlagenZeile) : null;
  } catch {
    return 'fehler';
  }
}

/** Das festgeschriebene HTML eines Dokuments — erst zum Drucken geladen. */
export async function unterlageHtmlLaden(beratung: string, art: UnterlagenArt): Promise<string | null | 'fehler'> {
  if (!supabase) return 'fehler';
  try {
    const { data, error } = await supabase.from('bav_unterlagen').select(art).eq('beratung', beratung).maybeSingle();
    if (error) return 'fehler';
    const html = (data as Record<string, unknown> | null)?.[art];
    return typeof html === 'string' ? html : null;
  } catch {
    return 'fehler';
  }
}

/** Was bei der ersten Unterschrift festgeschrieben wird: das Protokoll und Vereinbarung oder Verzicht. */
export interface UnterlagenHtml { protokoll: string; vereinbarung?: string; verzicht?: string }

/**
 * Unterschreiben (RPC `bav_unterschreiben`). Gibt es noch keine
 * festgeschriebenen Unterlagen, schreibt die erste Unterschrift `unterlagen`
 * fest — in derselben Transaktion; spaeter bleibt `unterlagen` unbeachtet.
 * 'doppelt': Diese Person hat schon unterschrieben.
 */
export async function unterschreiben(
  beratung: string, person: UnterschriftPerson, name: string, zug: string, unterlagen: UnterlagenHtml | null,
): Promise<Unterschrift | 'doppelt' | 'fehler'> {
  if (!supabase) return 'fehler';
  try {
    const { data, error } = await supabase.rpc('bav_unterschreiben', {
      p_beratung: beratung, p_person: person, p_name: name120(name), p_zug: zug,
      p_protokoll: unterlagen?.protokoll ?? null,
      p_vereinbarung: unterlagen?.vereinbarung ?? null,
      p_verzicht: unterlagen?.verzicht ?? null,
    });
    if (error) return error.code === '23505' ? 'doppelt' : 'fehler';
    return (data && typeof data === 'object' ? unterschriftAus(data as UnterschriftZeile) : null) ?? 'fehler';
  } catch {
    return 'fehler';
  }
}

// --- Unterschrift per Link --------------------------------------------------

/** Ein offener Link — der Token steht nur im Link selbst, nicht in der Datenbank. */
export interface LinkStand {
  code: string;
  erstelltAm: string;
  gueltigBis: string;
  fehlversuche: number;
  /** Wann der Code zum ersten Mal stimmte */
  geoeffnetAm: string | null;
}

interface LinkZeile { code: string; erstellt_am: string; gueltig_bis: string; fehlversuche: number; geoeffnet_am: string | null }

/** Der offene Link einer Beratung — null: keiner. */
export async function linkLaden(beratung: string): Promise<LinkStand | null | 'fehler'> {
  if (!supabase) return 'fehler';
  try {
    const { data, error } = await supabase.from('bav_unterschrift_links')
      .select('code, erstellt_am, gueltig_bis, fehlversuche, geoeffnet_am').eq('beratung', beratung).maybeSingle();
    if (error) return 'fehler';
    if (!data) return null;
    const z = data as unknown as LinkZeile;
    return { code: z.code, erstelltAm: z.erstellt_am, gueltigBis: z.gueltig_bis, fehlversuche: z.fehlversuche, geoeffnetAm: z.geoeffnet_am };
  } catch {
    return 'fehler';
  }
}

/** Ein neuer Link: Token fuer die Adresse, Code fuer den Mitarbeiter. */
export interface NeuerLink { token: string; code: string; gueltigBis: string }

/**
 * Link erstellen (RPC `bav_link_erstellen`). Gibt es noch keine
 * festgeschriebenen Unterlagen, schreibt der Link `unterlagen` fest; ein
 * offener Link wird ersetzt. `seite`: die eigene Adresse fuer die E-Mail an
 * den Berater (`linkSeite`).
 */
export async function linkErstellen(
  beratung: string, seite: string | null, unterlagen: UnterlagenHtml | null,
): Promise<NeuerLink | 'ohne_name' | 'unterschrieben' | 'fehler'> {
  if (!supabase) return 'fehler';
  try {
    const { data, error } = await supabase.rpc('bav_link_erstellen', {
      p_beratung: beratung, p_adresse: seite,
      p_protokoll: unterlagen?.protokoll ?? null,
      p_vereinbarung: unterlagen?.vereinbarung ?? null,
      p_verzicht: unterlagen?.verzicht ?? null,
    });
    if (error || !data || typeof data !== 'object') return 'fehler';
    const v = data as Record<string, unknown>;
    if (v.status === 'ohne_name' || v.status === 'unterschrieben') return v.status;
    if (v.status !== 'ok' || typeof v.token !== 'string' || typeof v.code !== 'string' || typeof v.gueltig_bis !== 'string') return 'fehler';
    return { token: v.token, code: v.code, gueltigBis: v.gueltig_bis };
  } catch {
    return 'fehler';
  }
}

/** Den offenen Link zurueckziehen — danach oeffnet er nichts mehr. */
export async function linkZurueckziehen(beratung: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('bav_unterschrift_links').delete().eq('beratung', beratung);
    return !error;
  } catch {
    return false;
  }
}

/** Die Unterschriften aufheben: Die Unterlagen werden geloescht, ihre Unterschriften gehen mit (Kaskade). */
export async function unterschriftenAufheben(beratung: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('bav_unterlagen').delete().eq('beratung', beratung);
    return !error;
  } catch {
    return false;
  }
}

/** Welche Beratungen einer Firma unterschrieben sind, mit den Personen — fuer die Liste. */
export async function unterschriebeneLaden(firma: string): Promise<Record<string, UnterschriftPerson[]> | 'fehler'> {
  if (!supabase) return 'fehler';
  try {
    const { data, error } = await supabase.from('bav_unterlagen')
      .select('beratung, bav_beratungen!inner(firma), bav_unterschriften(person)')
      .eq('bav_beratungen.firma', firma);
    if (error) return 'fehler';
    const stand: Record<string, UnterschriftPerson[]> = {};
    for (const z of data as unknown as { beratung: string; bav_unterschriften: { person: unknown }[] | null }[]) {
      stand[z.beratung] = (z.bav_unterschriften ?? []).map((u) => u.person).filter(istPerson);
    }
    return stand;
  } catch {
    return 'fehler';
  }
}
